import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
  within,
} from "@testing-library/react";

const watches: Array<{
  table: string;
  id: string;
  next: (data: Record<string, unknown> | null) => void;
  status?: (s: string) => void;
}> = [];

vi.mock("~/lib/firebase/client", () => ({ getFirebaseDb: () => ({}) }));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (
    _db: unknown,
    table: string,
    id: string,
    handlers: {
      next: (data: Record<string, unknown> | null) => void;
      status?: (s: string) => void;
    },
  ) => {
    watches.push({ table, id, next: handlers.next, status: handlers.status });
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

vi.mock("~/app/overlay/sponsor-actions", () => ({
  getMatchSponsors: vi.fn(async () => ({
    source: null,
    sourceId: null,
    sponsors: [],
  })),
}));
// The streaming panels (server actions of their own; tested on their own).
vi.mock("~/app/overlay/snapshot-actions", () => ({
  getOverlaySnapshots: vi.fn(async () => ({
    data: {
      pointsTable: {
        title: "Group A",
        rows: [{ team: "Harbour Hawks", played: 3, won: 2, lost: 1, points: 4 }],
      },
    },
    error: null,
  })),
}));
vi.mock("~/lib/overlay/tables", () => ({ readTables: vi.fn(async () => ({})) }));
vi.mock("~/components/streaming/channel-picker", () => ({
  ChannelPicker: ({ matchId }: { matchId: string }) => (
    <div data-testid="channel-picker">{matchId}</div>
  ),
}));
vi.mock("~/components/streaming/remote-control-panel", () => ({
  RemoteControlPanel: ({ matchId }: { matchId: string }) => (
    <div data-testid="remote-panel">{matchId}</div>
  ),
}));

import { getMatchSponsors } from "~/app/overlay/sponsor-actions";
import { OVERLAY_THEMES } from "~/components/overlay/overlay-themes";
import type { ProducerCommand } from "~/components/overlay/types";
import { COLOUR_PAIRS, THE_LOOKS } from "~/lib/overlay/choices";
import { DESK } from "~/lib/overlay/desk";
import { applyOverlayPatch, DEFAULT_AUTO_RULES, overlayPatchOf, type AutoRules } from "~/lib/overlay-state";
import { ControlClient } from "./control-client";
import { DEMO_MATCH_STATE, DEMO_MATCH_DETAILS, DEMO_RESULT_MATCH, DEMO_RESULT_STATE } from "../demo-data";

class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

let n = 0;
let REAL_ID = "";
const fetchMock = vi.fn();

const watchOf = (table: string) => watches.find((w) => w.table === table)!;
const lastCommand = () => screen.getByRole("status", { name: "Last command" });
const sentPayload = () =>
  JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string).payload;
/** The server stores a command, and the page hears of it. */
const store = (payload: ProducerCommand) =>
  watchOf("overlay_state").next({
    ...applyOverlayPatch(null, overlayPatchOf(payload, Date.now())!, payload.id ?? null, Date.now()),
  });
const onAirRows = () =>
  within(screen.getByRole("heading", { name: "On air" }).closest("section")!)
    .getAllByRole("listitem")
    .map((li) => {
      const [what] = li.children;
      const note = what!.querySelector(".block")?.textContent;
      return note ? what!.textContent!.replace(note, `, ${note}`) : what!.textContent;
    });

function renderDemo() {
  return render(
    <ControlClient
      matchId="test"
      initialState={DEMO_MATCH_STATE}
      initialMatch={DEMO_MATCH_DETAILS}
    />,
  );
}

function renderReal(state = DEMO_MATCH_STATE) {
  return render(
    <ControlClient
      matchId={REAL_ID}
      initialState={{ ...state, match_id: REAL_ID }}
      initialMatch={DEMO_MATCH_DETAILS}
    />,
  );
}

beforeEach(() => {
  n += 1;
  // A new id per test: the live_state listener outlives an unmount briefly.
  REAL_ID = `11111111-2222-4333-8444-${String(n).padStart(12, "0")}`;
  watches.length = 0;
  window.ResizeObserver =
    MockResizeObserver as unknown as typeof ResizeObserver;
  fetchMock.mockReset();
  vi.mocked(getMatchSponsors).mockClear();
  fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ControlClient", () => {
  it("names the match and the score, and links to setting up the stream", () => {
    renderReal();
    expect(
      screen.getByRole("heading", { name: "Control room" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `${DEMO_MATCH_STATE.team1_name} v ${DEMO_MATCH_STATE.team2_name}`,
        ),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `${DEMO_MATCH_STATE.total_runs}/${DEMO_MATCH_STATE.total_wickets}`,
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Stream setup" })).toHaveAttribute(
      "href",
      `/matches/${REAL_ID}/stream`,
    );
    expect(screen.getByRole("link", { name: /Open overlay/ })).toHaveAttribute(
      "href",
      `/overlay/${REAL_ID}`,
    );
  });

  it("never cuts the score: in a narrow window the codes stand in for the names", () => {
    renderReal();
    const score = screen.getByText(new RegExp(`${DEMO_MATCH_STATE.total_runs}/${DEMO_MATCH_STATE.total_wickets}`));
    expect(score.closest(".truncate")).toBeNull();
    expect(score).toHaveClass("shrink-0");
    const { team1_name, team1_short_name, team2_name, team2_short_name } = DEMO_MATCH_STATE;
    expect(screen.getByText(`${team1_short_name} v ${team2_short_name}`)).toHaveClass("sm:hidden");
    // Read out, it is the names always.
    expect(screen.getByText(`${team1_name} v ${team2_name}`)).toHaveClass("max-sm:sr-only");
  });

  it("follows live_state and overlay_state, one listener each, no polling", () => {
    const intervalSpy = vi.spyOn(globalThis, "setInterval");
    renderReal();
    expect(watches.map((w) => w.table).sort()).toEqual([
      "live_state",
      "overlay_state",
    ]);
    expect(
      intervalSpy.mock.calls.some(
        ([, ms]) => typeof ms === "number" && ms < 8000,
      ),
    ).toBe(false);
    act(() =>
      watchOf("live_state").next({
        ...DEMO_MATCH_STATE,
        match_id: REAL_ID,
        total_runs: 201,
        version: 9,
      }),
    );
    expect(screen.getByText(/201\/5/)).toBeInTheDocument();
  });

  it("says a command is on air only once the overlay state names it", async () => {
    renderReal();
    act(() => watchOf("overlay_state").status?.("connected"));
    fireEvent.click(screen.getByRole("button", { name: /^Batter on strike(?!,)/ }));
    expect(lastCommand()).toHaveTextContent("Sending: Batter on strike");

    const payload = sentPayload();
    expect(payload).toMatchObject({
      type: "SET_BROADCAST_VIEW",
      broadcastView: "16",
      durationMs: 8000,
    });
    expect(typeof payload.id).toBe("string");
    await waitFor(() =>
      expect(lastCommand()).toHaveTextContent(
        "Sent: Batter on strike. Waiting for the overlay to confirm.",
      ),
    );

    act(() => store(payload));
    expect(lastCommand()).toHaveTextContent("On air: Batter on strike");
    // What is up can be taken off, from its row or with its key.
    expect(onAirRows()).toEqual(["Line: Batter on strike, Goes in 8 s", "Score bar: bottom"]);
    expect(
      screen.getByRole("button", { name: /^Batter on strike(?!,)/, pressed: true }),
    ).toHaveTextContent("On the picture: take it off");
    fireEvent.click(screen.getByRole("button", { name: "Take it off" }));
    expect(sentPayload()).toMatchObject({
      type: "SET_BROADCAST_VIEW",
      broadcastView: null,
    });
  });

  it("frees the key when a timed card has gone by itself", () => {
    vi.useFakeTimers();
    try {
      renderReal();
      const key = () => screen.getByRole("button", { name: /^Worm/ });
      fireEvent.click(key());
      act(() => store(sentPayload()));
      expect(key()).toHaveAttribute("aria-pressed", "true");
      expect(onAirRows()[0]).toBe("Card: Worm, Goes in 20 s");
      act(() => vi.advanceTimersByTime(12_000));
      expect(onAirRows()[0]).toBe("Card: Worm, Goes in 8 s");
      act(() => vi.advanceTimersByTime(8_000));
      expect(key()).toHaveAttribute("aria-pressed", "false");
      expect(onAirRows().join()).not.toContain("Goes in");
    } finally {
      vi.useRealTimers();
    }
  });

  it("has what comes by itself in the picture as the stream has it, also what the match says later", async () => {
    vi.useFakeTimers();
    try {
      const over = new Date().toISOString();
      const row = (version: number) => ({
        ...DEMO_RESULT_STATE,
        match_id: REAL_ID,
        version,
        match_rev: String(version),
        last_change: { uid: "scorer", name: null, at: over },
        updated_at: new Date().toISOString(),
      });
      const { player_of_the_match: best, ...match } = DEMO_RESULT_MATCH;
      fetchMock.mockImplementation(async () => Response.json({ live: null, match: { ...match, player_of_the_match: best } }));
      render(<ControlClient matchId={REAL_ID} initialState={DEMO_MATCH_STATE} initialMatch={match} />);
      act(() => watchOf("overlay_state").next(null));
      act(() => watchOf("live_state").next(row(9)));
      const key = () => screen.getByRole("button", { name: /^Player of the match/ });
      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(onAirRows()[0]).toBe("Card: Result, By itself, for some seconds");
      expect(key()).toBeDisabled();

      // Named a minute later, and the page is still open.
      await act(async () => vi.advanceTimersByTimeAsync(50_000));
      act(() => watchOf("live_state").next(row(10)));
      await act(async () => vi.advanceTimersByTimeAsync(6_000));
      expect(key()).toBeEnabled();
      expect(onAirRows()[0]).toBe("Card: Player of the match, By itself, for some seconds");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does nothing else than was meant when a card goes by itself just as it is to be taken off", () => {
    vi.useFakeTimers();
    try {
      renderReal();
      const now = Date.now();
      act(() =>
        watchOf("overlay_state").next({
          version: 1,
          at: now,
          scene: { view: "23", until: now + 20_000, sponsors: [] },
          strap: { id: "s", type: "custom", title: "Tea is served", durationMs: -1, at: now },
        }),
      );
      const key = () => screen.getByRole("button", { name: /^Partnership/ });
      const row = () => screen.getAllByRole("button", { name: "Take it off" })[0]!;
      expect(onAirRows()).toEqual(["Card: Partnership, Goes in 20 s", 'Line: Your own words, "Tea is served"', "Score bar: bottom"]);
      act(() => vi.advanceTimersByTime(19_900));
      fireEvent.pointerDown(key());
      act(() => vi.advanceTimersByTime(200));
      expect(key()).toHaveAttribute("aria-pressed", "false");
      // It would go up again, and their own words be gone.
      fireEvent.click(key());
      fireEvent.keyDown(window, { key: "p" });
      fireEvent.click(row());
      expect(fetchMock).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(400));
      fireEvent.click(row());
      expect(sentPayload()).toMatchObject({ type: "HIDE_STRAP" });
      fireEvent.keyDown(window, { key: "p" });
      expect(sentPayload()).toMatchObject({ broadcastView: "23", durationMs: 20_000 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves what is put up until it is taken off, if that is asked for, and a line as long as is chosen", () => {
    renderReal();
    fireEvent.change(screen.getByLabelText("A line by the score, for"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: /^Runs needed/ }));
    expect(sentPayload()).toMatchObject({ type: "SHOW_STRAP", strap: { type: "target", durationMs: 15_000 }, alone: true });
    fireEvent.click(screen.getByLabelText("Leave it there until I take it off"));
    fireEvent.click(screen.getByRole("button", { name: /^Runs needed/ }));
    expect(sentPayload().strap.durationMs).toBe(-1);
    fireEvent.click(screen.getByRole("button", { name: /^Worm/ }));
    expect(sentPayload()).not.toHaveProperty("durationMs");
    act(() => store(sentPayload()));
    expect(onAirRows()[0]).toBe("Card: Worm, Stays until you take it off");
  });

  it("says why a command did not go out, and can try again", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 403 }));
    renderReal();
    fireEvent.click(screen.getByRole("button", { name: /^Six/ }));
    await waitFor(() =>
      expect(lastCommand()).toHaveTextContent(
        "Not sent: Six. Only this match's scorers, organisers and streamers can change its overlay.",
      ),
    );
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    fireEvent.click(
      within(lastCommand()).getByRole("button", { name: "Try again" }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentPayload()).toMatchObject({
      type: "TRIGGER_STING",
      stingType: "six",
    });
  });

  it("offers each card only when it has something true to show", () => {
    renderDemo();
    const result = screen.getByRole("button", { name: /^Result/ });
    expect(result).toBeDisabled();
    expect(result).toHaveTextContent("There is no result yet");
    expect(screen.getByRole("button", { name: /^Scorecard/ })).toBeEnabled();
  });

  it("says with a drawing how large each is, and in a second line only whom it is about or why it is grey", () => {
    renderDemo();
    const key = (name: RegExp) => screen.getByRole("button", { name });
    const lines = (name: RegExp) => [...key(name).children].map((line) => line.textContent);
    // The drawing's words are for a screen reader and under the mouse.
    expect(lines(/^Worm/)).toHaveLength(1);
    expect(key(/^Worm/)).toHaveAccessibleName("Worm. Over the whole picture.");
    expect(within(key(/^Worm/)).getByTitle("Over the whole picture")).toBeInTheDocument();
    expect(within(key(/^Runs needed/)).getByTitle("A line by the score")).toBeInTheDocument();
    expect(within(key(/^Six/)).getByTitle("Plays once")).toBeInTheDocument();
    expect(lines(/^Bowler(?!,)/)[1]).toBe(DEMO_MATCH_STATE.current_bowler_name);
    expect(lines(/^Result/)[1]).toBe("There is no result yet");
    // To be read on the page once, where it is said how long each stays.
    expect(screen.getAllByText(/Over the whole picture/).filter((e) => !e.closest("button")).map((e) => e.textContent)).toEqual(["Over the whole picture, for 20 seconds"]);
  });

  it("has every group of keys under its heading, those used most first", () => {
    renderDemo();
    const keys = within(screen.getByRole("heading", { name: "Put on the picture" }).closest("section")!);
    expect(keys.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(DESK.map((g) => g.title));
    expect(keys.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Career", "This tournament"]);
  });

  it("offers fixed links and Stream Deck for a real match only", () => {
    const cards = () => ["The ground's link", "Stream Deck"].map((name) => screen.queryByRole("heading", { name })?.closest("section") ?? null);
    const { unmount } = renderReal();
    const [link, deck] = cards();
    expect(within(link!).getByTestId("channel-picker")).toHaveTextContent(REAL_ID);
    expect(within(deck!).getByTestId("remote-panel")).toHaveTextContent(REAL_ID);
    expect(link).not.toBe(deck);
    unmount();
    renderDemo();
    expect(cards()).toEqual([null, null]);
  });

  it("copies the club's sponsors in when the stream starts", async () => {
    vi.mocked(getMatchSponsors).mockResolvedValueOnce({
      source: "club",
      sourceId: "c1",
      sponsors: [
        {
          id: "s1",
          name: "Smith Builders",
          logo_url: "https://cdn.example.com/s1.png",
          slots: ["corner"],
        },
      ] as never,
    });
    renderReal();
    // The stored state has never had sponsors.
    act(() => watchOf("overlay_state").next(null));
    fireEvent.click(screen.getByRole("button", { name: /^Six/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const seed = JSON.parse(fetchMock.mock.calls[1]![1].body as string).payload;
    expect(seed).toMatchObject({
      type: "SET_SPONSORS",
      sponsors: [{ id: "s1", name: "Smith Builders" }],
    });
    // No id: the producer's own command keeps its confirmation.
    expect(seed.id).toBeUndefined();

    // Only once.
    fireEvent.click(screen.getByRole("button", { name: /^Four/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(getMatchSponsors).toHaveBeenCalledTimes(1);
  });

  it("runs the demo match on this page, preview included", () => {
    renderDemo();
    fireEvent.click(screen.getByRole("button", { name: /^Scorecard/ }));
    expect(lastCommand()).toHaveTextContent("On air: Scorecard");
    expect(
      screen.getByRole("button", { name: /^Scorecard/, pressed: true }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Add a four" }));
    expect(
      screen.getByText(
        new RegExp(
          `${(DEMO_MATCH_STATE.total_runs ?? 0) + 4}/${DEMO_MATCH_STATE.total_wickets}`,
        ),
      ),
    ).toBeInTheDocument();
  });

  it("takes an event card off the preview after its seconds, and with Clear", () => {
    // A box with a width, so the preview draws the stage.
    class SizedResizeObserver {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        this.cb(
          [{ contentRect: { width: 960 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    }
    window.ResizeObserver =
      SizedResizeObserver as unknown as typeof ResizeObserver;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      renderDemo();
      const sting = () => document.querySelector("[data-element='sting']");
      fireEvent.click(screen.getByRole("button", { name: /^Six/ }));
      act(() => vi.advanceTimersByTime(0));
      expect(sting()).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(60_000));
      act(() => vi.advanceTimersByTime(0));
      expect(sting()).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^Four/ }));
      act(() => vi.advanceTimersByTime(0));
      expect(sting()).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Clear graphics/ }));
      act(() => vi.advanceTimersByTime(1000));
      expect(sting()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the sponsors' logos when the producer edits the list, which follows what is on air", () => {
    renderReal();
    const box = () =>
      screen.getByLabelText(/Sponsors taking turns/) as HTMLTextAreaElement;
    act(() => watchOf("overlay_state").next(null));
    expect(box().value).toBe("");
    // The club's sponsors are copied in after the stream starts.
    const logo = "https://cdn.example.com/smith.png";
    act(() =>
      watchOf("overlay_state").next({
        version: 1,
        scene: {
          sponsors: [
            { id: "c1", name: "Smith Builders", logoUrl: logo, tagline: "Since 1990" },
            { id: "c2", name: "Riverside Dairy" },
          ],
        },
      }),
    );
    expect(box().value).toBe("Smith Builders\nRiverside Dairy");

    fireEvent.change(box(), {
      target: { value: "Smith Builders\nRiverside Dairy\nNew Sponsor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save sponsors" }));
    expect(sentPayload()).toMatchObject({
      type: "SET_SPONSORS",
      sponsors: [
        { id: "c1", name: "Smith Builders", logoUrl: logo, tagline: "Since 1990" },
        { id: "c2", name: "Riverside Dairy" },
        { name: "New Sponsor" },
      ],
    });
    const ids = sentPayload().sponsors.map((s: { id: string }) => s.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("changes how the stream looks, from the shared lists", async () => {
    renderReal();
    const sends = (what: object) => waitFor(() => expect(sentPayload()).toMatchObject(what));
    const look = within(
      screen.getByRole("heading", { name: "How it looks" }).closest("section")!,
    );
    for (const { id, label } of OVERLAY_THEMES) {
      fireEvent.click(look.getByRole("button", { name: new RegExp(`^${label}`) }));
      await sends({ type: "SET_THEME", theme: id });
    }
    fireEvent.click(look.getByRole("button", { name: COLOUR_PAIRS[1]!.name }));
    await sends({ type: "SET_COLOURS", colours: COLOUR_PAIRS[1]!.colours });
    fireEvent.click(look.getByRole("button", { name: THE_LOOKS }));
    await sends({ type: "SET_COLOURS", colours: null });
    fireEvent.click(screen.getByRole("button", { name: "Corner" }));
    await sends({ type: "SET_LAYOUT", layout: "compact" });
  });

  it("switches all that comes by itself, or one thing of it, and says how long", async () => {
    renderReal();
    const between = screen.getByRole("checkbox", { name: /^Between overs/ });
    fireEvent.click(between);
    // That one alone: somebody else may set another at the same moment.
    expect(sentPayload()).toMatchObject({ only: true, auto: { between_overs: { on: false, seconds: DEFAULT_AUTO_RULES.between_overs!.seconds } } });
    expect(Object.keys(sentPayload().auto)).toHaveLength(1);
    // Off at once, and still when the next tap comes before the answer to this one.
    expect(between).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Between overs: how long"), { target: { value: "15" } });
    await waitFor(() => expect(sentPayload().auto.between_overs).toEqual({ on: false, seconds: 15 }));
    fireEvent.click(screen.getByRole("button", { name: "None, I run them" }));
    await waitFor(() => expect(Object.values(sentPayload().auto as AutoRules).some((r) => r.on)).toBe(false));
  });

  it("puts up words of one's own, and keeps them when they did not get there", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 403 }));
    renderReal();
    const says = screen.getByLabelText("What it says");
    fireEvent.change(says, { target: { value: "Tea is served" } });
    fireEvent.click(screen.getByRole("button", { name: "Show it" }));
    expect(sentPayload()).toMatchObject({ type: "SHOW_STRAP", strap: { type: "custom", title: "Tea is served", durationMs: 8000 }, alone: true });
    await waitFor(() => expect(lastCommand()).toHaveTextContent("Not sent"));
    expect(says).toHaveValue("Tea is served");
    fireEvent.change(screen.getByLabelText("Shown as"), { target: { value: "double" } });
    fireEvent.change(screen.getByLabelText("The text under it"), { target: { value: "Behind the pavilion" } });
    fireEvent.click(screen.getByRole("button", { name: "Show it" }));
    expect(sentPayload()).toMatchObject({ strap: { type: "message", form: "double", title: "Tea is served", subtitle: "Behind the pavilion" } });
    await waitFor(() => expect(says).toHaveValue(""));
  });

  it("has keyboard shortcuts that leave the browser's own alone", () => {
    renderReal();
    fireEvent.keyDown(window, { key: "w" });
    expect(sentPayload()).toMatchObject({ stingType: "wicket" });
    fireEvent.keyDown(window, { key: "w", metaKey: true });
    fireEvent.keyDown(window, { key: " " });
    // Typed, it is a letter.
    fireEvent.keyDown(screen.getByLabelText("What it says"), { key: "w" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(sentPayload()).toMatchObject({ type: "PANIC_CLEAR" });
    // A box that was just ticked takes no letters.
    const box = screen.getByLabelText("Leave it there until I take it off");
    fireEvent.keyDown(box, { key: "6" });
    expect(sentPayload()).toMatchObject({ stingType: "six" });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(sentPayload()).toMatchObject({ type: "PANIC_CLEAR" });
    // Nor does the volume, which is sent only when it was moved.
    const volume = screen.getByLabelText("Volume");
    fireEvent.keyDown(volume, { key: "4" });
    fireEvent.keyUp(volume, { key: "4" });
    expect(sentPayload()).toMatchObject({ stingType: "four" });
    fireEvent.change(volume, { target: { value: "40" } });
    fireEvent.keyUp(volume, { key: "ArrowLeft" });
    expect(sentPayload()).toMatchObject({ audioVolume: 0.4 });
  });

  it("does with a shortcut what a click on its key does", () => {
    vi.useFakeTimers();
    try {
      renderReal({ ...DEMO_MATCH_STATE, powerplay: null });
      // Nothing to show: grey, and its shortcut sends nothing.
      fireEvent.keyDown(window, { key: "y" });
      expect(fetchMock).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: "p" });
      expect(sentPayload()).toMatchObject({ broadcastView: "23", durationMs: 20_000 });
      act(() => store(sentPayload()));
      act(() => vi.advanceTimersByTime(400));
      fireEvent.keyDown(window, { key: "p" });
      expect(sentPayload()).toMatchObject({ broadcastView: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops live updates for a finished match until the producer resumes them", () => {
    renderReal({ ...DEMO_MATCH_STATE, status: "completed" });
    expect(watches.map((w) => w.table)).toEqual(["overlay_state"]);
    fireEvent.click(
      screen.getByRole("button", { name: /Resume live updates/i }),
    );
    expect(watches.map((w) => w.table)).toContain("live_state");
  });
});
