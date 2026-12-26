import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const watches: Array<{
  table: string;
  id: string;
  next: (data: Record<string, unknown> | null) => void;
  options: { pauseWhenHiddenMs?: number | null } | undefined;
}> = [];

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    id: string,
    handlers: { next: (data: Record<string, unknown> | null) => void },
    options: { pauseWhenHiddenMs?: number | null } | undefined,
  ) => {
    watches.push({ table, id, next: handlers.next, options });
    return () => {};
  },
}));
vi.mock("~/components/overlay/sound-effects", () => ({
  playFourFanfare: vi.fn(),
  playSixExplosion: vi.fn(),
  playWicketTone: vi.fn(),
  playMilestoneFanfare: vi.fn(),
  playFreeHitAlert: vi.fn(),
}));

import type { OverlayElementId } from "~/components/overlay/packages/types";
import { playSixExplosion } from "~/components/overlay/sound-effects";
import { buildLiveScorecard } from "~/lib/firebase/live-scorecard";
import { withPlainLook } from "~/test/plain-look";
import { OverlayClient } from "./overlay-client";
import {
  DEMO_MATCH_DETAILS,
  DEMO_MATCH_STATE,
  DEMO_RESULT_MATCH,
} from "./demo-data";

/** What is on the picture, and nothing else (`plain-look.tsx`). */
const element = (id: OverlayElementId) =>
  document.querySelector<HTMLElement>(`[data-element="${id}"]`);
const DEMO_RUNS = DEMO_MATCH_STATE.total_runs!;
const scoreOf = (runs: number) => `${runs}/${DEMO_MATCH_STATE.total_wickets}`;
/** Time passes, and what has to leave then has left. */
const wait = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  act(() => vi.advanceTimersByTime(0));
};

// A new id per test: the live_state listener outlives an unmount briefly.
let n = 0;
let REAL_ID = "";
const NOW = 1_800_000_000_000;

const watchOf = (table: string) => watches.find((w) => w.table === table)!;

function renderOverlay(
  props: Partial<React.ComponentProps<typeof OverlayClient>> = {},
) {
  return render(
    <OverlayClient
      matchId={REAL_ID}
      initial={{ ...DEMO_MATCH_STATE, match_id: REAL_ID }}
      match={DEMO_MATCH_DETAILS}
      serverNow={NOW}
      {...props}
    />,
  );
}

withPlainLook();
beforeEach(() => {
  n += 1;
  REAL_ID = `33333333-2222-4333-8444-${String(n).padStart(12, "0")}`;
  watches.length = 0;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("OverlayClient", () => {
  it("follows two documents, never paused, and polls nothing", () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    renderOverlay();
    expect(watches.map((w) => [w.table, w.id]).sort()).toEqual([
      ["live_state", REAL_ID],
      ["overlay_state", REAL_ID],
    ]);
    for (const w of watches)
      expect(w.options?.pauseWhenHiddenMs ?? null).toBeNull();
    expect(intervalSpy).not.toHaveBeenCalled();
  });

  it("draws once the producer state is in, with nothing to click on air", () => {
    renderOverlay();
    // Not before: no flash of the wrong look.
    expect(element("scoreBug")).toBeNull();
    act(() => watchOf("overlay_state").next(null));
    expect(element("scoreBug")).toHaveTextContent(scoreOf(DEMO_RUNS));
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText(/connected|offline/i)).toBeNull();

    act(() =>
      watchOf("live_state").next({
        ...DEMO_MATCH_STATE,
        match_id: REAL_ID,
        total_runs: 231,
        version: 3,
      }),
    );
    expect(element("scoreBug")).toHaveTextContent(scoreOf(231));
  });

  it("shows nothing of a match that is deleted while it is streamed", () => {
    renderOverlay();
    act(() => watchOf("overlay_state").next(null));
    act(() => watchOf("live_state").next({ ...DEMO_MATCH_STATE, match_id: REAL_ID, total_runs: 190, version: 3 }));
    expect(element("scoreBug")).toHaveTextContent(scoreOf(190));
    act(() => watchOf("live_state").next(null));
    wait(1000);
    expect(document.querySelector("[data-element]")).toBeNull();
  });

  it("is as large as its window, as in a phone's streaming app", () => {
    vi.stubGlobal("innerWidth", 960);
    vi.stubGlobal("innerHeight", 540);
    try {
      renderOverlay();
      act(() => watchOf("overlay_state").next(null));
      const canvas = element("scoreBug")!.closest<HTMLElement>("[data-auction-canvas]")!;
      expect(canvas.style.transform).toContain("scale(0.5)");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("draws from the link alone if the producer state is slow", () => {
    renderOverlay();
    wait(3000);
    expect(element("scoreBug")).toHaveTextContent(scoreOf(DEMO_RUNS));
  });

  it("shows what the control room put on air, including after a reload", () => {
    renderOverlay();
    const strap = {
      id: "s1",
      type: "custom",
      title: "Play resumes at 3:30",
      durationMs: 8000,
      at: NOW - 2000,
    };
    const put = { version: 4, at: NOW - 2000, scene: {}, strap, cue: null };
    act(() => watchOf("overlay_state").next(put));
    wait(0);
    expect(element("message")).toHaveTextContent("Play resumes at 3:30");
    // Its 8 seconds were up 6 seconds after loading.
    wait(5900);
    expect(element("message")).not.toBeNull();
    wait(200);
    expect(element("message")).toBeNull();

    act(() => watchOf("overlay_state").next({ ...put, version: 5, scene: { card: "toss" }, strap: null }));
    wait(0);
    expect(element("toss")).toBeInTheDocument();
    expect(element("scoreBug")).toBeNull();
  });

  it("replays an event card on load only when it is a few seconds old", () => {
    renderOverlay();
    act(() =>
      watchOf("overlay_state").next({
        version: 2,
        at: NOW - 60_000,
        scene: {},
        cue: { id: "old", kind: "six", at: NOW - 60_000 },
      }),
    );
    wait(0);
    expect(element("scoreBug")).toBeInTheDocument();
    expect(element("sting")).toBeNull();

    act(() =>
      watchOf("overlay_state").next({
        version: 3,
        at: NOW,
        scene: {},
        cue: { id: "new", kind: "six", at: NOW },
      }),
    );
    expect(element("sting")).toHaveTextContent("Six");
    // Sound is off unless the control room turns it on.
    expect(playSixExplosion).not.toHaveBeenCalled();
  });

  it("shows automatic cards for new deliveries unless turned off", () => {
    renderOverlay();
    act(() => watchOf("overlay_state").next(null));
    // The server says what each delivery did (live_state.events).
    const ball = (seq: number, runs: number) =>
      act(() =>
        watchOf("live_state").next({
          ...DEMO_MATCH_STATE,
          match_id: REAL_ID,
          last_ball_seq: seq,
          last_ball_runs: runs,
          total_runs: (DEMO_MATCH_STATE.total_runs ?? 0) + seq,
          events: [
            {
              type: "four",
              player_id: DEMO_MATCH_STATE.striker_id,
              name: DEMO_MATCH_STATE.striker_name,
              value: null,
              runs: null,
              balls: null,
              wickets: null,
              number: null,
            },
          ],
          version: seq,
        }),
      );
    ball(113, 4);
    wait(1000);
    expect(element("sting")).toHaveTextContent("Four");

    act(() =>
      watchOf("overlay_state").next({
        version: 1,
        scene: {},
        auto: { four: { on: false, seconds: 4 } },
      }),
    );
    wait(5000);
    ball(114, 4);
    wait(1000);
    expect(element("sting")).toBeNull();
  });

  it("holds score changes for ?delay= seconds", () => {
    renderOverlay({ delaySeconds: 10 });
    act(() => watchOf("overlay_state").next(null));
    act(() =>
      watchOf("live_state").next({
        ...DEMO_MATCH_STATE,
        match_id: REAL_ID,
        total_runs: 175,
      }),
    );
    wait(9_900);
    expect(element("scoreBug")).toHaveTextContent(scoreOf(DEMO_RUNS));
    wait(100);
    expect(element("scoreBug")).toHaveTextContent(scoreOf(175));
  });

  it("holds scorecard changes for ?delay= seconds too", () => {
    renderOverlay({ delaySeconds: 10 });
    // The producer puts the first innings' batting card up.
    act(() =>
      watchOf("overlay_state").next({ version: 1, scene: { view: "2" } }),
    );
    const first = DEMO_MATCH_DETAILS.innings!.find(
      (i) => i.innings_number === 1,
    )!;
    const card = (runs: number, version: number) =>
      buildLiveScorecard({
        matchId: DEMO_MATCH_DETAILS.id,
        innings: [{ ...first, total_runs: runs, batting: [], bowling: [] }] as never,
        nameOf: () => null,
        version,
        now: "2026-11-10T00:00:00.000Z",
      });
    const scorecard = () => watchOf("live_scorecard");
    act(() => scorecard().next(card(150, 1) as never));
    const score = (runs: number) => `${runs}/${first.total_wickets}`;
    expect(element("scorecard")).toHaveTextContent(score(150));

    // A correction to the scorecard waits as long as the score does.
    act(() => scorecard().next(card(154, 2) as never));
    wait(9_900);
    expect(element("scorecard")).toHaveTextContent(score(150));
    wait(100);
    expect(element("scorecard")).toHaveTextContent(score(154));
  });

  it("says when the link names no match, instead of a blank source", () => {
    renderOverlay({ initial: null, notFound: true });
    act(() => watchOf("overlay_state").next(null));
    expect(
      screen.getByText(/does not match an OpenScorer match/),
    ).toBeInTheDocument();
  });

  it("reads the match again when it or a squad changes, never per ball", async () => {
    const potm = () => element("playerOfTheMatch");
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
      Response.json({ live: null, match: DEMO_RESULT_MATCH, serverNow: NOW }),
    );
    // The tournament's tables are another matter (`use-tables.test.tsx`).
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/tables") ? Response.json({ snapshots: {} }) : fetchMock(url),
    );
    try {
      renderOverlay();
      // The producer has the player of the match on air.
      act(() =>
        watchOf("overlay_state").next({ version: 1, scene: { view: "29" } }),
      );
      const live = (version: number, extra: Record<string, unknown>) =>
        act(() =>
          watchOf("live_state").next({
            ...DEMO_MATCH_STATE,
            match_id: REAL_ID,
            version,
            ...extra,
          }),
        );
      const ball = { overs_changed: ["i2_14"], innings_changed: ["i2"] };
      live(1, { match_rev: "a", ...ball });
      live(2, { match_rev: "a", ...ball, total_runs: 150 });
      act(() => vi.advanceTimersByTime(2000));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(potm()).toBeNull();

      // The scorer picks the player of the match: the match doc changes.
      live(3, { match_rev: "b", overs_changed: [], innings_changed: null });
      await act(async () => vi.advanceTimersByTime(2000));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]![0])).toBe(
        `/api/overlay/match/${REAL_ID}`,
      );
      expect(potm()).toBeInTheDocument();

      // A squad change (a bump that wrote nothing of the scorecard).
      live(4, { match_rev: "b", overs_changed: [], innings_changed: [] });
      await act(async () => vi.advanceTimersByTime(2000));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens no listener for the demo match", () => {
    render(<OverlayClient matchId="test" initial={DEMO_MATCH_STATE} />);
    expect(watches).toHaveLength(0);
    expect(element("scoreBug")).toHaveTextContent(scoreOf(DEMO_RUNS));
  });

  it("answers two keys: Escape takes off what goes by itself, G shows the guides", () => {
    renderOverlay();
    const line = {
      version: 1,
      at: NOW,
      scene: {},
      strap: { id: "s1", type: "custom", title: "Tea", durationMs: 8000, at: NOW },
    };
    act(() => watchOf("overlay_state").next(line));
    wait(0);
    expect(element("message")).toBeInTheDocument();
    const cue = { id: "c1", kind: "six", at: NOW };
    act(() => watchOf("overlay_state").next({ ...line, version: 2, cue }));
    wait(0);
    expect(element("sting")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    wait(0);
    expect(element("sting")).toBeNull();
    // Nor does the line come up that was waiting under it.
    expect(element("message")).toBeNull();
    expect(element("scoreBug")).toBeInTheDocument();

    const guides = () => screen.queryByRole("img", { name: /Safe-zone/ });
    fireEvent.keyDown(window, { key: "g" });
    expect(guides()).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "g" });
    expect(guides()).toBeNull();
  });
});
