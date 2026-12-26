import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asSent } from "~/lib/overlay/as-sent";
import { applyOverlayPatch, autoRulesIn, overlayPatchOf, sceneOf, type OverlayStateDoc } from "~/lib/overlay-state";
import { changeRule } from "~/lib/overlay/choices";

const there = vi.hoisted(() => ({ doc: null as unknown }));
vi.mock("./use-overlay-state", () => ({ useOverlayStateDoc: () => ({ doc: there.doc, loaded: true, status: "connected" }) }));
vi.mock("~/app/overlay/sponsor-actions", () => ({ getMatchSponsors: async () => ({ sponsors: [] }) }));

import { useOverlayProducer, type OverlayCommand } from "./use-overlay-producer";

/** What was sent, and each one's answer: nobody gets one before it is given. */
let sent: { command: OverlayCommand; answer: (status: number) => Promise<void> }[];

beforeEach(() => {
  there.doc = null;
  sent = [];
  vi.stubGlobal("fetch", (_url: string, { body }: { body: string }) => new Promise<Response>((resolve) => {
    const command = JSON.parse(body).payload as OverlayCommand;
    sent.push({
      command,
      answer: (status) => act(async () => {
        if (status === 200) there.doc = applyOverlayPatch(there.doc as OverlayStateDoc | null, overlayPatchOf(command, 1)!, "x", 1);
        resolve(new Response("{}", { status }));
        await new Promise((done) => setTimeout(done));
      }),
    });
  }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function open() {
  const page = renderHook(() => {
    const producer = useOverlayProducer("m1");
    return { ...producer, now: asSent(producer.doc, producer.last, { waiting: producer.waiting }) };
  });
  const scene = () => sceneOf({}, page.result.current.now?.scene);
  const choose = (command: OverlayCommand) => act(async () => void page.result.current.choose(command, command.type));
  return { ...page, scene, choose };
}

it("is on air once the stream names it, though its answer gets lost, and what waits goes on", async () => {
  const { result, rerender, choose } = open();
  await choose({ type: "SET_LAYOUT", layout: "top" });
  await choose({ type: "TOGGLE_BUG", visible: false });
  there.doc = applyOverlayPatch(null, overlayPatchOf(sent[0]!.command, 1)!, result.current.last!.id, 1);
  rerender();
  expect(result.current.last).toMatchObject({ label: "SET_LAYOUT", status: "on_air" });
  await sent[0]!.answer(504);
  expect(sent.map((s) => s.command.type)).toEqual(["SET_LAYOUT", "TOGGLE_BUG"]);
  expect(result.current.last).toMatchObject({ label: "TOGGLE_BUG", status: "sending" });
});

it("is on air after all when it gets there later than anybody waited for", async () => {
  const { result, rerender, choose } = open();
  await choose({ type: "SET_LAYOUT", layout: "top" });
  await sent[0]!.answer(504);
  expect(result.current.last).toMatchObject({ status: "failed" });
  there.doc = applyOverlayPatch(null, overlayPatchOf(sent[0]!.command, 1)!, result.current.last!.id, 1);
  rerender();
  expect(result.current.last).toMatchObject({ status: "on_air" });
});

describe("choices made one after the other on a weak line", () => {
  it("all show at once, and are sent in their order", async () => {
    const { scene, choose } = open();
    await choose({ type: "SET_LAYOUT", layout: "top" });
    await choose({ type: "TOGGLE_BUG", visible: false });
    expect(sent.map((s) => s.command.type)).toEqual(["SET_LAYOUT"]);
    expect(scene()).toMatchObject({ layout: "top", showBug: false });
    await sent[0]!.answer(200);
    expect(sent.map((s) => s.command.type)).toEqual(["SET_LAYOUT", "TOGGLE_BUG"]);
    expect(scene()).toMatchObject({ layout: "top", showBug: false });
    await sent[1]!.answer(200);
    expect(sceneOf({}, (there.doc as OverlayStateDoc).scene)).toMatchObject({ layout: "top", showBug: false });
  });

  it("are not all sent where the last one counts", async () => {
    const { scene, choose } = open();
    for (const layout of ["top", "compact", "bottom", "top"] as const) await choose({ type: "SET_LAYOUT", layout });
    expect(scene().layout).toBe("top");
    await sent[0]!.answer(200);
    await sent[1]!.answer(200);
    expect(sent.map((s) => s.command.layout)).toEqual(["top", "top"]);
  });

  it("are one where each sets a part of the same thing", async () => {
    const { scene, choose } = open();
    await choose({ type: "SET_LAYOUT", layout: "top" });
    await choose({ type: "TOGGLE_AUDIO", audioEnabled: true });
    await choose({ type: "TOGGLE_AUDIO", audioVolume: 0.3 });
    expect(scene()).toMatchObject({ sound: true, volume: 0.3 });
    await sent[0]!.answer(200);
    await sent[1]!.answer(200);
    expect(sent).toHaveLength(2);
    expect(scene()).toMatchObject({ sound: true, volume: 0.3 });
  });

  it("lose none of a list that is stored whole", async () => {
    const { result, choose } = open();
    const [first, second, third] = ["sting_four", "sting_six", "sting_wicket"] as const;
    for (const id of [first, second, third]) await choose(changeRule(result.current.now, id, { on: false }));
    await sent[0]!.answer(200);
    await sent[1]!.answer(200);
    expect(sent).toHaveLength(2);
    const rules = autoRulesIn(there.doc as OverlayStateDoc);
    expect([first, second, third].map((id) => rules[id]!.on)).toEqual([false, false, false]);
  });

  it("go back together when one does not get there", async () => {
    const { result, scene, choose } = open();
    await choose({ type: "SET_LAYOUT", layout: "top" });
    await choose({ type: "TOGGLE_BUG", visible: false });
    await sent[0]!.answer(500);
    expect(result.current.last).toMatchObject({ status: "failed", label: "SET_LAYOUT" });
    expect(scene()).toMatchObject({ layout: "bottom", showBug: true });
    expect(sent).toHaveLength(1);
    // And the next one goes as ever.
    await choose({ type: "SET_LAYOUT", layout: "compact" });
    expect(sent).toHaveLength(2);
  });

  it("wait for a key that was pressed before", async () => {
    const { result, choose } = open();
    act(() => void result.current.send({ type: "SET_HOLD", hold: "card" }, "Hold"));
    await choose({ type: "SET_LAYOUT", layout: "top" });
    expect(sent.map((s) => s.command.type)).toEqual(["SET_HOLD"]);
    await sent[0]!.answer(200);
    expect(sent.map((s) => s.command.type)).toEqual(["SET_HOLD", "SET_LAYOUT"]);
  });

  it("get there although the page was left", async () => {
    const { choose, unmount } = open();
    await choose({ type: "SET_LAYOUT", layout: "top" });
    await choose({ type: "TOGGLE_BUG", visible: false });
    unmount();
    await sent[0]!.answer(200);
    await sent[1]!.answer(200);
    expect(sceneOf({}, (there.doc as OverlayStateDoc).scene)).toMatchObject({ layout: "top", showBug: false });
  });
});
