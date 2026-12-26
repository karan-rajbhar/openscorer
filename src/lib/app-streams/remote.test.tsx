// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { DEMO_MATCH_DETAILS, DEMO_MATCH_STATE } from "~/app/overlay/[matchId]/demo-data";
import type { SendResult } from "~/components/overlay/send-command";
import type { ProducerCommand } from "~/components/overlay/types";
import { AIM_MS } from "~/lib/auction/aim";
import { applyOverlayPatch, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";
import { feels, parts } from "../app-auction/__fixtures__/parts";

// As in `run-page.test.tsx` of the auction: a document for the page, but no browser's imports.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { useSyncExternalStore } = await import("react");

/** All that the page hears of: what the stream shows, the signal, the server's clock, and who may run the graphics. */
const heard = { doc: null as OverlayStateDoc | null, loaded: true, status: "connected", live: DEMO_MATCH_STATE, rev: "a", down: false, ahead: 0, scorer: false as boolean | undefined, streamer: true as boolean | undefined, error: null as Error | null };
const start = { ...heard };
let watchers: (() => void)[] = [];
let version = 0;
const watch = (changed: () => void) => { watchers.push(changed); return () => { watchers = watchers.filter((w) => w !== changed); }; };
/** Who asked again whether they may, and what comes of it. */
let asks: Partial<typeof heard> | null = null;
let asked = 0;

const APP = "../../../mobile";
const toasts: string[] = [];
const Say = ({ title, note, what, children }: { title?: string; note?: string; what?: string; children?: string }) => <p>{title ?? what} {note} {children}</p>;
const Plain = parts.Press as ComponentType<Record<string, unknown>>;
/** A finger that stays on it is the other button of a mouse here, and what is read out stands around it. */
const Press = ({ onLongPress, accessibilityLabel, ...of }: { onLongPress?: () => void; accessibilityLabel?: string; children?: ReactNode }) => <span aria-label={accessibilityLabel} onContextMenu={onLongPress}><Plain {...of} /></span>;
const SwitchRow = ({ testID, title, on, onToggle }: { testID: string; title: string; on: boolean; onToggle: () => void }) => <button type="button" data-testid={testID} aria-pressed={on} onClick={onToggle}>{title}</button>;
const more: Record<string, unknown> = {
  toast: { error: (words: string) => void toasts.push(words) }, Empty: Say, CouldNotLoad: Say, Bone: () => <i data-testid="bone" />, Press, SwitchRow, Chip: ({ label }: { label: string }) => <b>{label}</b>,
  useTables: () => ({ data: undefined }), useSending: () => ({ there: { current: true } }),
};
const plain = new Proxy(parts, { get: (of, name) => more[name as string] ?? (of as Record<string | symbol, unknown>)[name] });
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["bridge/haptics", "bridge/toast", "auction/bar-parts", "data/streams", "data/use-sending", "ui/button", "ui/chip", "ui/field", "ui/go", "ui/list", "ui/press", "ui/screen", "ui/sheet", "ui/states", "ui/text", "ui/theme"].map((name) => `@/${name}`),
  "~/lib/auth", "~/lib/hooks/useKeepConnectionWarm",
]) vi.doMock(file, () => plain);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/ui/load-state", () => vi.importActual(`${APP}/src/ui/load-state`));
vi.doMock("@/matches/line", () => ({ watchLine: watch, lineDown: () => heard.down }));
vi.doMock("@/auction/server-clock", () => ({ watchServerClock: watch, serverAhead: () => heard.ahead }));
vi.doMock("~/lib/hooks/useMatchQueries", () => {
  const refetch = () => { asked += 1; if (asks) tell(asks); return Promise.resolve(); };
  const query = (data: boolean | undefined) => ({ data, status: data === undefined ? "pending" : "success", error: heard.error, errorUpdateCount: heard.error ? 1 : 0, fetchStatus: "idle", refetch });
  return {
    useMatchAdminQuery: () => { useSyncExternalStore(watch, () => version); return query(heard.scorer); },
    useCanProduceOverlayQuery: () => query(heard.streamer),
  };
});
/** After how long out of sight it asks afresh what the stream shows (`no-older-score.test.tsx` tries that). */
let pocket: number | null = null;
vi.doMock("~/components/overlay/use-overlay-state", () => ({
  useOverlayStateDoc: (_match: string, _on: boolean, pauseWhenHiddenMs: number | null) => { pocket = pauseWhenHiddenMs; useSyncExternalStore(watch, () => version); return { doc: heard.doc, loaded: heard.loaded, status: heard.status }; },
}));
/** What left the phone, in order, and how each is answered. */
const out: { command: ProducerCommand; answer: (result: SendResult) => void }[] = [];
vi.doMock("~/components/overlay/send-command", () => ({
  sendOverlayCommand: (_match: string, command: ProducerCommand) => new Promise<SendResult>((answer) => out.push({ command, answer })),
}));
vi.doMock("~/app/overlay/sponsor-actions", () => ({ getMatchSponsors: () => Promise.resolve({ sponsors: [] }) }));

function tell(news: Partial<typeof heard>) {
  Object.assign(heard, news);
  version += 1;
  watchers.forEach((changed) => changed());
}
const hear = (news: Partial<typeof heard>) => act(async () => tell(news));
/** By the server's clock, not the phone's. */
const serverNow = () => Date.now() + heard.ahead;
/** The server has it: whoever follows the stream hears so. */
const store = (command: ProducerCommand) => hear({ doc: applyOverlayPatch(heard.doc, overlayPatchOf(command, serverNow())!, command.id ?? null, serverNow()) });
const last = () => out.at(-1)!;
/** The latest tap gets there: stored, heard of, answered. */
async function arrives() {
  const { command, answer } = last();
  await store(command);
  await act(async () => answer({ ok: true }));
}
const fails = (message = "No connection. Check the internet, then try again.") => act(async () => last().answer({ ok: false, message }));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

// Not for the type checker: what the page is made of is the app's, and has its own types there.
const { Remote } = (await import("../../../mobile/src/streams/remote" as string)) as { Remote: ComponentType<{ match: unknown; live: unknown }> };
const { Held } = (await import("../../../mobile/src/streams/held" as string)) as { Held: ComponentType<{ matchId: string }> };

function remote() {
  const Page = () => {
    useSyncExternalStore(watch, () => version);
    return <Remote match={DEMO_MATCH_DETAILS} live={{ state: heard.live, loaded: true, matchRev: heard.rev }} />;
  };
  const page = render(<Page />);
  const key = (id: string) => page.getByTestId(id);
  return {
    page,
    /** On the picture now, as it says at the top. */
    now: () => key("on-picture").textContent,
    says: () => key("remote-says").textContent,
    key: (id: string) => ({ look: key(id).dataset.off ? "off" : "on", text: key(id).textContent }),
    readOut: (id: string) => key(id).closest("[aria-label]")!.getAttribute("aria-label"),
    tap: (id: string) => act(async () => { fireEvent.pointerDown(key(id)); fireEvent.click(key(id)); }),
    /** The finger stays on it. */
    hold: (id: string) => act(async () => { fireEvent.pointerDown(key(id)); fireEvent.contextMenu(key(id)); }),
    /** How long it is still there. */
    left: () => page.queryByTestId("goes-in")?.textContent ?? null,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-25T09:00:00Z"));
  Object.assign(heard, start);
  watchers = [];
  asks = null;
  asked = 0;
  for (const list of [out, toasts, feels]) list.length = 0;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("the remote for a stream's graphics", () => {
  it("shows a tap at once, and what is on the picture once the server has it", async () => {
    const { now, says, key, tap } = remote();
    expect([now(), key("take-off").look]).toEqual(["The score", "off"]);
    await tap("remote-scorecard");
    expect(key("remote-scorecard").text).toBe("ScorecardSending");
    expect([now(), says()]).toEqual(["The score", "Sending: Scorecard"]);
    // Until it is there nothing else goes out: the two could arrive the other way round.
    await tap("remote-scorecard");
    await tap("remote-bowler");
    expect(out.map((o) => o.command.type)).toEqual(["SHOW_CARD"]);
    expect(feels.at(-1)).toBe("refused");
    await arrives();
    expect([now(), says()]).toEqual(["Scorecard", "Goes by itself"]);
    expect(key("remote-scorecard").text).toBe("ScorecardTap to take it off");
    await pass(AIM_MS);
    await tap("take-off");
    expect(key("take-off").text).toBe("Take it offSending");
    await arrives();
    expect(out.map((o) => o.command.type)).toEqual(["SHOW_CARD", "HIDE_CARD"]);
    expect(now()).toBe("The score");
  });

  it("has it on the picture as soon as the server says so, before the news of it is here", async () => {
    const { now, tap } = remote();
    await tap("remote-bowler");
    await act(async () => last().answer({ ok: true }));
    expect(now()).toBe("Bowler");
  });

  it("has all the others two taps away, and what is on the picture in sight there too", async () => {
    const { page, now, key, tap } = remote();
    expect(page.queryByTestId("desk-fall_of_wickets")).toBeNull();
    await tap("group-scorecards");
    expect(key("sheet-take-off")).toEqual({ look: "off", text: "Take it offThe score" });
    await tap("desk-fall_of_wickets");
    await arrives();
    expect(now()).toBe("Fall of wickets");
    expect(key("sheet-take-off")).toEqual({ look: "on", text: "Take it offFall of wickets, 20 s" });
    expect(key("desk-fall_of_wickets").text).toBe("Fall of wicketsTap to take it off");
    // Its group says so when the sheet is closed.
    expect(key("group-scorecards").text).toContain("On");
    expect(key("group-charts").text).not.toMatch(/On$/);
    await pass(AIM_MS);
    await tap("sheet-take-off");
    await arrives();
    expect(out.map((o) => o.command.type)).toEqual(["SET_BROADCAST_VIEW", "SET_BROADCAST_VIEW"]);
    expect(now()).toBe("The score");
  });

  it("says once what the drawings on the keys mean, and to who hears the screen on each", async () => {
    const { page, key, readOut, tap } = remote();
    expect(key("kinds").text).toBe("Over the whole pictureA line by the scorePlays once");
    await tap("group-match");
    expect(page.container.textContent!.split("Over the whole picture")).toHaveLength(2);
    expect([key("remote-scorecard").text, readOut("remote-scorecard")]).toEqual(["Scorecard", "Scorecard, Over the whole picture"]);
    expect(readOut("remote-bowler")).toBe(`Bowler, A line by the score, ${DEMO_MATCH_STATE.current_bowler_name}`);
    expect(readOut("desk-result")).toBe("Result, Over the whole picture, There is no result yet");
    // What is no graphic has none.
    expect(readOut("remote-clear-graphics")).toBe("Clear the graphics, The score bar stays");
  });

  it("keeps a sheet's keys apart from those that say the same", async () => {
    const { now, says, tap } = remote();
    await tap("group-players");
    await tap("desk-career_bowler");
    expect(says()).toBe("Sending: Bowler, career");
    await arrives();
    expect(now()).toBe("Bowler, career");
  });

  it("counts the seconds a card is still there, and frees its key as it goes", async () => {
    const { now, says, left, key, tap } = remote();
    await tap("remote-scorecard");
    expect(left()).toBeNull();
    await arrives();
    expect([left(), says()]).toEqual(["20 s", "Goes by itself"]);
    await pass(1_000);
    expect(left()).toBe("19 s");
    await pass(18_000);
    expect([now(), left()]).toEqual(["Scorecard", "1 s"]);
    await pass(1_000);
    expect([now(), left()]).toEqual(["The score", null]);
    expect(key("remote-scorecard").text).toBe("Scorecard");
    expect(out).toHaveLength(1);
  });

  it("leaves one there that a finger stayed on, or all of them with the switch", async () => {
    const { now, says, left, tap, hold } = remote();
    await hold("remote-scorecard");
    await arrives();
    await pass(600_000);
    expect([now(), says(), left()]).toEqual(["Scorecard", "Stays until you take it off", null]);
    // Taken off with a tap, as any other.
    await tap("remote-scorecard");
    await arrives();
    expect(now()).toBe("The score");
    await tap("stay");
    await tap("remote-bowler");
    await arrives();
    await pass(600_000);
    expect([now(), says()]).toEqual(["Bowler", "Stays until you take it off"]);
    // Grey ones are not held either.
    await tap("group-match");
    await hold("desk-result");
    expect(out).toHaveLength(3);
  });

  it("shows a line over a card that somebody had left there", async () => {
    const { now, tap } = remote();
    await store({ type: "SHOW_CARD", card: "toss", id: "theirs", timestamp: 0 });
    await tap("remote-bowler");
    await arrives();
    expect(now()).toBe("Bowler");
    await pass(8_000);
    expect(now()).toBe("The score");
  });

  it("runs a text along the bottom, and stops it", async () => {
    const { page, key, tap } = remote();
    await tap("group-words");
    expect(page.queryByTestId("stop-text")).toBeNull();
    fireEvent.input(page.getByTestId("running-text"), { target: { value: "  Tea stall behind the pavilion " } });
    await tap("run-text");
    await arrives();
    expect(out[0]!.command).toMatchObject({ type: "TOGGLE_TICKER", visible: true, tickerText: "Tea stall behind the pavilion" });
    // The same again is nothing to send.
    expect((page.getByTestId("run-text") as HTMLButtonElement).disabled).toBe(true);
    await tap("stop-text");
    await arrives();
    expect(out[1]!.command).toMatchObject({ type: "TOGGLE_TICKER", visible: false });
    // Still there to run it again.
    expect((page.getByTestId("running-text") as HTMLInputElement).value).toBe("Tea stall behind the pavilion");
    expect(key("run-text").text).toBe("Run it on the stream");
  });

  it("says that it did not get there, and never sends it later", async () => {
    const { now, key, tap } = remote();
    await tap("group-match");
    await tap("desk-result");
    expect(out).toHaveLength(0);
    await tap("desk-toss");
    await fails();
    expect(toasts).toEqual(["No connection. Check the internet, then try again."]);
    expect([now(), key("desk-toss").text]).toEqual(["The score", "Toss"]);
    await hear({ down: true });
    await pass(120_000);
    await hear({ down: false });
    await pass(120_000);
    expect(out).toHaveLength(1);
  });

  it("does not say so of one that is on the picture, though its answer got lost", async () => {
    const { now, tap } = remote();
    await tap("remote-scorecard");
    await store(last().command);
    await fails();
    expect(now()).toBe("Scorecard");
    // Nor once somebody else has put up something after it.
    await store({ type: "SHOW_CARD", card: "toss", id: "theirs", timestamp: 0 });
    expect(now()).toBe("Toss");
    expect(toasts).toEqual([]);
  });

  it("says that there is no signal, and has its keys back by itself", async () => {
    const { says, key, tap } = remote();
    await hear({ down: true });
    expect(says()).toBe("No signal. The keys come back by themselves");
    await tap("group-match");
    feels.length = 0;
    for (const id of ["remote-scorecard", "desk-toss", "remote-hold-score", "remote-clear-graphics"]) {
      expect(key(id).look, id).toBe("off");
      await tap(id);
    }
    expect(out).toHaveLength(0);
    expect(feels).toEqual(["refused", "refused", "refused", "refused"]);
    // The page behind the sheet says it, and so does the sheet.
    expect(key("sheet-take-off")).toEqual({ look: "off", text: "Take it offNo signal. The keys come back by themselves" });
    await hear({ down: false });
    await tap("remote-scorecard");
    expect(out).toHaveLength(1);
  });

  it("does not call it now what was there before the phone went into a pocket", async () => {
    const { now, says, left, key, tap } = remote();
    await store({ type: "SHOW_CARD", card: "toss", durationMs: 20_000, timestamp: 0 });
    // Back in the hand: the server is being asked.
    await hear({ status: "paused" });
    expect([says(), left(), key("take-off").look, key("remote-bowler").look]).toEqual(["Reconnecting", null, "off", "off"]);
    await tap("take-off");
    expect(out).toHaveLength(0);
    await store({ type: "SHOW_CARD", card: "scorecard", timestamp: 0 });
    await hear({ status: "connected" });
    expect([now(), says(), key("take-off").look]).toEqual(["Scorecard", "Stays until you take it off", "on"]);
  });

  it.each([["three minutes slow", 180_000], ["three minutes fast", -180_000]])("lets a line go by the server's clock, with a phone that is %s", async (_, ahead) => {
    await hear({ ahead });
    const { now, key, tap } = remote();
    // Somebody else's, a second ago.
    await store({ type: "SHOW_STRAP", strap: { id: "theirs", type: "bowler", title: "", durationMs: 8_000 }, timestamp: 0 });
    expect(now()).toBe("Bowler");
    await pass(7_900);
    expect([now(), key("remote-bowler").text]).toEqual(["Bowler", "BowlerTap to take it off"]);
    await pass(200);
    expect([now(), key("remote-bowler").text]).toEqual(["The score", `Bowler${DEMO_MATCH_STATE.current_bowler_name}`]);
    // The next one has its own eight seconds.
    await pass(60_000);
    await tap("remote-batsman");
    await arrives();
    await pass(7_900);
    expect(now()).toBe("Batter on strike");
    await pass(200);
    expect(now()).toBe("The score");
  });

  it("says for as long as it lasts that the score is held, whoever holds it", async () => {
    const { now, key, tap } = remote();
    await store({ type: "SET_HOLD", hold: "card", timestamp: 0 });
    await pass(3_600_000);
    expect([now(), key("take-off").text]).toEqual(["The stream holds the score", "Let it go on"]);
    await tap("take-off");
    await arrives();
    expect([now(), key("remote-hold-score").text]).toEqual(["The score", "Hold the scoreWhile a mistake is put right"]);
  });

  it("takes two quick taps for one, where the key has changed in between", async () => {
    const { now, tap } = remote();
    await tap("remote-scorecard");
    await arrives();
    await pass(AIM_MS - 50);
    await tap("remote-scorecard");
    await tap("take-off");
    expect(out).toHaveLength(1);
    expect(now()).toBe("Scorecard");
  });

  it("tells whoever was taken off, at the next tap", async () => {
    const { now, says, key, tap } = remote();
    asks = { streamer: false };
    await tap("remote-scorecard");
    await fails("Only this match's scorers, organisers and streamers can change its overlay.");
    expect(asked).toBe(1);
    expect([now(), says()]).toEqual(["The score", "You no longer run the graphics of this match"]);
    for (const id of ["take-off", "remote-scorecard", "remote-hold-score", "remote-clear-graphics"]) expect(key(id).look, id).toBe("off");
    await tap("remote-scorecard");
    expect(out).toHaveLength(1);
  });

  it("tells them sooner, once the match has changed: with the next ball", async () => {
    const { says, key } = remote();
    asks = { scorer: true };
    await hear({ rev: "b" });
    expect([asked, key("remote-scorecard").look]).toEqual([1, "on"]);
    asks = { scorer: false, streamer: false };
    await hear({ rev: "c" });
    expect([asked, says(), key("remote-scorecard").look]).toEqual([2, "You no longer run the graphics of this match", "off"]);
  });

  it("is only for who may, and says so to the others", async () => {
    await hear({ streamer: false });
    const { page } = remote();
    expect(page.container.textContent).toContain("You do not run the graphics of this match");
    expect(page.queryByTestId("take-off")).toBeNull();
    // Not known yet, and not to be known.
    await hear({ streamer: undefined });
    expect(page.queryAllByTestId("bone").length).toBeGreaterThan(0);
    await hear({ error: new Error("no") });
    expect(page.container.textContent).toContain("who runs the graphics");
  });

  it("has no keys before it knows what is on the picture", async () => {
    await hear({ loaded: false });
    const { page } = remote();
    expect(page.queryByTestId("take-off")).toBeNull();
    expect(page.queryAllByTestId("bone").length).toBeGreaterThan(0);
    await hear({ status: "connecting" });
    expect(page.container.textContent).toContain("No signal");
    await hear({ loaded: true, status: "connected" });
    expect(page.getByTestId("take-off")).toBeTruthy();
    expect(pocket).toBe(60_000);
  });
});

describe("on the scorer's page", () => {
  it("nothing is said of a stream that goes on", () => {
    expect(render(<Held matchId="m1" />).container.textContent).toBe("");
  });

  it("a held one is, until somebody lets it go on", async () => {
    const page = render(<Held matchId="m1" />);
    await store({ type: "SET_HOLD", hold: "card", timestamp: 0 });
    expect(page.container.textContent).toContain("The stream holds the score");
    await act(async () => { fireEvent.click(page.getByTestId("let-go")); });
    expect(out.map((o) => o.command)).toMatchObject([{ type: "SET_HOLD", hold: null }]);
    // Still held, as long as the server has not let it go.
    expect(page.container.textContent).toContain("The stream holds the score");
    expect((page.getByTestId("let-go") as HTMLButtonElement).disabled).toBe(true);
    await arrives();
    expect(page.container.textContent).toBe("");
  });
});
