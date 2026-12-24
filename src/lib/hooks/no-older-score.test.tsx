/**
 * The database library keeps each document as it was when somebody last
 * listened to it, and gives that first to whoever listens next. While a match
 * is open only its scorecard is followed, so the `live_state` it keeps is as
 * old as the opening. A score that was shown never goes back to it.
 */

import type { ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildLiveScorecard } from "~/lib/firebase/live-scorecard";
import type { Match } from "~/lib/match-types";
import { makeInnings, makeMatch } from "~/test/factories";

type Doc = Record<string, unknown>;
const server = new Map<string, Doc>();
const kept = new Map<string, Doc | undefined>();
const following = new Map<string, Set<() => void>>();
/** How long the server takes to answer who begins to listen. */
let lag = 100;
const snapOf = (doc: Doc | undefined, fromCache = false) => ({ exists: () => Boolean(doc), data: () => doc, metadata: { fromCache } });

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, table: string, id: string) => `${table}/${id}`,
  getDocFromServer: async (path: string) => snapOf(server.get(path)),
  onSnapshot: (path: string, _options: unknown, next: (snap: unknown) => void) => {
    const hear = () => {
      kept.set(path, server.get(path));
      next(snapOf(server.get(path)));
    };
    const all = following.get(path) ?? new Set();
    following.set(path, all);
    const first = setTimeout(() => kept.get(path) && next(snapOf(kept.get(path), true)));
    const answer = setTimeout(() => { all.add(hear); hear(); }, lag);
    return () => { clearTimeout(first); clearTimeout(answer); all.delete(hear); };
  },
}));
vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}), createClient: () => ({}) }));
const getMatch = vi.fn();
vi.mock("~/app/matches/queries", () => ({ getMatch: (...a: unknown[]) => getMatch(...a) }));

import { useStageMatch } from "~/components/overlay/overlay-data";
import { useOverlayStateDoc } from "~/components/overlay/use-overlay-state";
import { useLiveListMatch, useMatchDetailQuery } from "./useMatchQueries";
import { useLiveState } from "./useLiveState";

let n = 0;
let id = "";
/** One innings at `runs`, its opener with one less. */
const inningsAt = (runs: number, more: object = {}) =>
  makeInnings({ id: `${id}-1`, match_id: id, total_runs: runs, total_balls: runs, batting_performances: [{ user_id: "u1", runs_scored: runs - 1 }] as never, ...more });
const matchAt = (runs: number) => makeMatch({ id, innings: [inningsAt(runs)] });

function put(table: string, doc: Doc | null) {
  if (doc) server.set(`${table}/${id}`, doc);
  else server.delete(`${table}/${id}`);
  for (const hear of following.get(`${table}/${id}`) ?? []) hear();
}
/** A write of the scorer's: both documents, the one with a copy of the other. The first innings came to `first`. `over`: with that ball the innings is. */
function score(version: number, runs: number, innings = 1, { over = false, status = "live", first = 155 } = {}) {
  const live = { match_id: id, status, innings_number: innings, current_innings: innings, total_runs: runs, total_wickets: 1, total_balls: runs, innings_completed: over, version, match_rev: "r", overs_changed: [], updated_at: "x" };
  const rows = Array.from({ length: innings }, (_, i) => {
    const at = i + 1 < innings ? first : runs;
    return { ...inningsAt(at), id: `${id}-${i + 1}`, innings_number: i + 1, is_completed: over || i + 1 < innings, batting: [{ user_id: "u1", batting_position: 1, runs_scored: at - 1 }] };
  });
  put("live_state", { ...live, refs: { names: {} } });
  put("live_scorecard", { ...buildLiveScorecard({ matchId: id, innings: rows as never, nameOf: () => "Dev Rao", version, now: "x" }), live });
}
const wait = async (ms: number) => { for (let left = ms; left > 0; left -= 50) await act(() => vi.advanceTimersByTimeAsync(Math.min(50, left))); };

/** Each different thing that was on screen, in turn. */
let shown: string[] = [];
const show = (text: string) => void (shown.at(-1) !== text && shown.push(text));
const runsOf = (m?: Match | null) => m?.innings?.map((i) => i.total_runs).join(" & ") || "-";

/** The list, and the match over it as in the app: `tab` is the open match's. */
function screen(first: { at: "list" | "match" | "elsewhere"; tab?: string }) {
  const listed = matchAt(20);
  const queries = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
  const { rerender, result } = renderHook(
    ({ at, tab = "summary" }: typeof first) => {
      const card = useLiveListMatch(listed, at === "list");
      const { data } = useMatchDetailQuery(at === "match" ? id : null, { refetchOnChange: tab === "summary", liveScorecard: tab === "summary" });
      const live = useLiveState(at === "elsewhere" ? null : id);
      const down = live.loaded && live.status !== "connected";
      const [top] = data?.innings?.[0]?.batting_performances ?? [];
      if (at !== "elsewhere") show(`${down ? "Reconnecting" : "Live"} ${at === "list" ? runsOf(card) : `${runsOf(data)}${tab === "summary" ? `, opener ${top?.runs_scored}` : ""}`}`);
      return live;
    },
    { wrapper, initialProps: first },
  );
  /** What is seen from now on. */
  const go = async (to: typeof first, ms = 10_000) => {
    shown = [];
    rerender(to);
    await wait(ms);
    return shown;
  };
  return { go, live: () => result.current, queries };
}
/** Seen in the list at 23, opened, and followed up to 152. */
async function followed() {
  score(40, 23);
  getMatch.mockResolvedValue({ data: matchAt(23), error: null });
  const at = screen({ at: "list" });
  await wait(1_000);
  await at.go({ at: "match" }, 3_000);
  for (const [version, runs] of [[41, 60], [42, 100], [43, 152]] as const) { score(version, runs); await wait(500); }
  expect(shown.at(-1)).toBe("Live 152, opener 151");
  return at;
}

beforeEach(() => {
  id = `22222222-3333-4333-8444-${String(++n).padStart(12, "0")}`;
  lag = 100;
  shown = [];
  getMatch.mockReset();
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

const LINES: [string, number, string[]][] = [
  ["a good line", 100, ["Live"]],
  ["a weak one", 5_000, ["Live", "Reconnecting", "Live"]],
  ["none", 100_000_000, ["Live", "Reconnecting"]],
];

describe("a live score", () => {
  it.each(LINES)("in the list, once its page is closed, on %s", async (_, ms, words) => {
    const { go } = await followed();
    lag = ms;
    expect(await go({ at: "list" })).toEqual(words.map((w) => `${w} 152`));
  });

  it.each(LINES)("on a tab without figures, on %s", async (_, ms, words) => {
    const { go } = await followed();
    lag = ms;
    expect(await go({ at: "match", tab: "info" })).toEqual(words.map((w) => `${w} 152`));
  });

  it("on its page opened again, whose tables are the last ones it had until the new ones come", async () => {
    const { go } = await followed();
    await go({ at: "list" });
    score(44, 170);
    await wait(500);
    getMatch.mockReturnValue(new Promise(() => {}));
    lag = 5_000;
    expect(await go({ at: "match" })).toEqual(["Live 170, opener 22", "Live 170, opener 151", "Reconnecting 170, opener 151", "Live 170, opener 169"]);
  });

  it("on its page after another tab, in whose time the next innings began", async () => {
    const { go } = await followed();
    await go({ at: "match", tab: "info" });
    getMatch.mockResolvedValue({ data: { ...matchAt(155), innings: [inningsAt(155, { is_completed: true }), inningsAt(4, { id: `${id}-2`, innings_number: 2 })] }, error: null });
    score(44, 4, 2);
    await wait(3_000);
    score(45, 20, 2);
    await wait(500);
    expect(shown.at(-1)).toBe("Live 155 & 20");
    lag = 5_000;
    expect(await go({ at: "match" })).toEqual(["Live 155 & 20, opener 154", "Reconnecting 155 & 20, opener 154", "Live 155 & 20, opener 154"]);
  });

  it("on its page opened again, when the innings ended meanwhile: with the last tables it had, not the first", async () => {
    const { go } = await followed();
    await go({ at: "list" });
    score(44, 155, 1, { over: true });
    await wait(500);
    getMatch.mockReturnValue(new Promise(() => {}));
    lag = 5_000;
    expect(await go({ at: "match" })).toEqual(["Live 155, opener 22", "Live 155, opener 151", "Reconnecting 155, opener 151", "Live 155, opener 154"]);
  });

  it("on its page opened again, when an innings before was put right meanwhile: not as this page last had it", async () => {
    const chase = (first: number, runs: number) => ({ data: { ...matchAt(first), innings: [inningsAt(first, { is_completed: true }), inningsAt(runs, { id: `${id}-2`, innings_number: 2 })] }, error: null });
    score(50, 4, 2);
    getMatch.mockResolvedValue(chase(155, 4));
    const { go, queries } = screen({ at: "match" });
    await wait(3_000);
    await go({ at: "elsewhere" });
    await go({ at: "list" }, 1_000);
    score(52, 10, 2, { first: 157 });
    await wait(1_000);
    await go({ at: "elsewhere" });
    // A while later: the match is read again, the listener answers after that.
    queries.clear();
    getMatch.mockResolvedValue(chase(157, 10));
    lag = 5_000;
    expect(await go({ at: "match" })).toEqual(["Live -, opener undefined", "Live 157 & 10, opener 156", "Reconnecting 157 & 10, opener 156", "Live 157 & 10, opener 156"]);
  });

  it("at the end of the match, with the last figures: also while it cannot be read again", async () => {
    await followed();
    shown = [];
    getMatch.mockRejectedValue(new TypeError("Failed to fetch"));
    score(44, 170, 1, { over: true, status: "completed" });
    await wait(60_000);
    expect(shown).toEqual(["Live 170, opener 169"]);
    // Read again by itself: the result is only there.
    const over = { ...matchAt(170), status: "completed", result_description: "Won by 9 wickets", innings: [inningsAt(170, { is_completed: true })] };
    getMatch.mockResolvedValue({ data: over, error: null });
    const before = getMatch.mock.calls.length;
    await wait(10 * 60_000);
    expect(getMatch.mock.calls.length).toBe(before + 1);
    expect(shown).toEqual(["Live 170, opener 169"]);
  });

  it("in a list that was a while to come", async () => {
    score(40, 23);
    getMatch.mockResolvedValue({ data: matchAt(23), error: null });
    const { go } = screen({ at: "match" });
    await wait(1_000);
    score(41, 152);
    await wait(500);
    await go({ at: "elsewhere" });
    lag = 5_000;
    expect(await go({ at: "list" })).toEqual(["Live -", "Live 152", "Reconnecting 152", "Live 152"]);
  });

  it("goes down at once with an undo", async () => {
    const { go } = await followed();
    score(44, 148);
    await wait(50);
    expect(shown.at(-1)).toBe("Live 148, opener 147");
    // Taken back while the list waits for its first answer, and while nothing listens.
    lag = 1_000;
    void setTimeout(() => score(45, 144), 2_500);
    expect(await go({ at: "list" })).toEqual(["Live 148", "Live 144"]);
    await go({ at: "elsewhere" });
    score(46, 140);
    expect(await go({ at: "list" })).toEqual(["Live 144", "Live 140"]);
  });

  it("is gone with its match", async () => {
    const { go, live } = await followed();
    await go({ at: "list" }, 1_000);
    put("live_state", null);
    put("live_scorecard", null);
    await wait(5_000);
    expect(live()).toMatchObject({ loaded: true, state: null, version: null });
    await go({ at: "elsewhere" });
    await go({ at: "list" });
    expect(live()).toMatchObject({ state: null, version: null });
  });

  it("is asked for once more when the listener of a list gone back to stays silent", async () => {
    const { go } = await followed();
    lag = 100_000_000;
    await go({ at: "list" });
    lag = 100;
    server.set(`live_state/${id}`, { ...server.get(`live_state/${id}`), version: 60, total_runs: 199 });
    await wait(3 * 60_000);
    expect(shown.at(-1)).toBe("Live 199");
  });
});

describe("on the overlay", () => {
  it("a match that comes back on air keeps the score its page came with", async () => {
    score(40, 23);
    const { result, rerender } = renderHook(({ on }) => useLiveState(on ? id : null, { pauseWhenHidden: false }).state?.total_runs, { initialProps: { on: true } });
    await wait(500);
    expect(result.current).toBe(23);
    rerender({ on: false });
    await wait(5_000);
    score(90, 152);
    rerender({ on: true });
    await wait(50);
    expect(result.current).toBeUndefined();
    await wait(100);
    expect(result.current).toBe(152);
  });

  it("a scorecard shown again is the newest, also where the video runs behind", async () => {
    score(40, 23);
    const page = matchAt(20);
    const { rerender } = renderHook(({ card }) => {
      const match = useStageMatch(id, page, { view: null, card }, 20_000);
      if (card) show(runsOf(match));
    }, { initialProps: { card: "scorecard" as string | null } });
    await wait(500);
    expect(shown).toEqual(["20", "23"]);
    rerender({ card: null });
    await wait(60_000);
    score(90, 152);
    shown = [];
    rerender({ card: "scorecard" });
    await wait(500);
    expect(shown).toEqual(["20", "152"]);
  });

  it("the producer's card of the last time does not come back with the match", async () => {
    put("overlay_state", { match_id: id, version: 1, at: 1, scene: { card: "toss" } });
    const onAir = () => renderHook(() => {
      const { doc, loaded } = useOverlayStateDoc(id, true);
      show(loaded ? String(doc?.scene.card) : "waits");
    });
    const { unmount } = onAir();
    await wait(500);
    expect(shown).toEqual(["waits", "toss"]);
    unmount();
    await wait(5_000);
    put("overlay_state", { match_id: id, version: 2, at: 2, scene: { card: "result" } });
    shown = [];
    onAir();
    await wait(500);
    expect(shown).toEqual(["waits", "result"]);
  });

  it("nor does it stay on a phone that was in a pocket, and lost its connection there", async () => {
    put("overlay_state", { match_id: id, version: 1, at: 1, scene: { card: "toss" } });
    renderHook(() => show(String(useOverlayStateDoc(id, true, 60_000).doc?.scene.card)));
    await wait(500);
    const page = vi.spyOn(document, "visibilityState", "get");
    const turn = (is: "hidden" | "visible") => act(() => { page.mockReturnValue(is); document.dispatchEvent(new Event("visibilitychange")); });
    turn("hidden");
    // Nobody is told: what comes now does not get through.
    following.get(`overlay_state/${id}`)!.clear();
    put("overlay_state", { match_id: id, version: 2, at: 2, scene: { card: "none" } });
    await wait(300_000);
    expect(shown.at(-1)).toBe("toss");
    turn("visible");
    await wait(500);
    expect(shown.at(-1)).toBe("none");
  });
});
