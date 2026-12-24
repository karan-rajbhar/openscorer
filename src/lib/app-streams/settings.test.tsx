// @vitest-environment node
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { CommandRecord } from "~/components/overlay/use-overlay-producer";
import { applyOverlayPatch, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";
import { parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx` of the auction: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../mobile";
const toasts: string[] = [];
const led: string[] = [];
const toast = { success: (words: string) => void toasts.push(words), error: (words: string) => void toasts.push(words) };
const more: Record<string, unknown> = { toast, go: (to: string) => void led.push(to) };
const plain = new Proxy(parts, { get: (of, name) => more[name as string] ?? (of as Record<string | symbol, unknown>)[name] });
for (const file of [
  ...["react-native", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["auction/server-clock", "bridge/toast", "ui/button", "ui/go", "ui/list", "ui/states", "ui/tabs", "ui/text", "ui/theme"].map((name) => `@/${name}`),
  `${APP}/src/streams/streamers`,
]) vi.doMock(file, () => plain);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/data/streams", () => ({ useMatchSponsors: () => ({ data: null }), useGroundLinks: () => ({ data: null }) }));
/** What the picture shows, and the latest command: both as the server and the phone have them. */
let doc: OverlayStateDoc | null;
let last: CommandRecord | null;
let answers: boolean;
let changed = () => {};
vi.doMock("~/components/overlay/use-overlay-producer", async () => {
  const { useSyncExternalStore } = await vi.importActual<typeof import("react")>("react");
  let version = 0;
  const watch = (tell: () => void) => { changed = () => { version += 1; tell(); }; return () => undefined; };
  return {
    useOverlayProducer: () => {
      useSyncExternalStore(watch, () => version);
      return {
        doc, last, loaded: true, status: "connected",
        send: (command: CommandRecord["command"], label: string) => {
          const now = Date.now();
          if (answers) doc = applyOverlayPatch(doc, overlayPatchOf(command, now)!, "x", now);
          last = { id: `c${now}-${label}`, label, status: answers ? "on_air" : "failed", command };
          changed();
          return Promise.resolve(answers);
        },
      };
    },
  };
});

// Not for the type checker: what the page is made of is the app's, and has its own types there.
const { StreamSettings } = (await import("../../../mobile/src/streams/settings" as string)) as { StreamSettings: ComponentType<Record<string, unknown>> };
const { useDesk } = (await import("../../../mobile/src/streams/use-desk" as string)) as { useDesk: (matchId: string) => unknown };

const opened: string[] = [];
const Page = () => <StreamSettings matchId="m1" desk={useDesk("m1")} scores onOpen={(what: string) => opened.push(what)} />;
const tap = (key: HTMLElement) => act(async () => { fireEvent.click(key); });

beforeEach(() => { doc = null; last = null; answers = true; toasts.length = 0; opened.length = 0; led.length = 0; });
afterEach(cleanup);

describe("how a match's stream looks, on the phone", () => {
  it("opens before anything was ever sent", () => {
    const page = render(<Page />);
    expect(page.getByTestId("send-test")).toBeTruthy();
    expect(page.container.textContent).toContain("so that you know before the first ball");
  });

  it("leads to the remote, for somebody who does not score", async () => {
    const page = render(<Page />);
    await tap(page.getByTestId("stream-graphics"));
    expect(led).toEqual(["/matches/m1/graphics"]);
  });

  it("asks whether the test got there, and takes it off once it was seen", async () => {
    const page = render(<Page />);
    await tap(page.getByTestId("send-test"));
    expect(doc?.strap).toMatchObject({ badge: "Test" });
    await tap(page.getByTestId("test-seen"));
    expect(doc?.strap).toBeNull();
    expect(toasts).toEqual(["Your stream shows the score"]);
    expect(page.queryByTestId("test-seen")).toBeNull();
  });

  it("leaves what somebody else has put there since", async () => {
    const page = render(<Page />);
    await tap(page.getByTestId("send-test"));
    const now = Date.now();
    await act(async () => {
      doc = applyOverlayPatch(doc, overlayPatchOf({ type: "SHOW_STRAP", strap: { id: "theirs", type: "drinks", title: "", durationMs: -1 } }, now)!, "y", now);
      changed();
    });
    await tap(page.getByTestId("test-seen"));
    expect(doc?.strap).toMatchObject({ id: "theirs" });
  });

  it("helps whoever does not see it, and says when it was not sent at all", async () => {
    const page = render(<Page />);
    await tap(page.getByTestId("send-test"));
    await tap(page.getByTestId("test-not-seen"));
    expect(opened).toEqual(["trouble"]);
    answers = false;
    await tap(page.getByTestId("send-test"));
    expect(page.container.textContent).toContain("Not sent. Try again.");
    expect(page.queryByTestId("test-seen")).toBeNull();
  });
});
