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
import { ControlClient } from "./control-client";
import { DEMO_MATCH_STATE, DEMO_MATCH_DETAILS } from "../demo-data";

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
    fireEvent.click(screen.getByRole("button", { name: /Runs, balls, strike rate/ }));
    expect(lastCommand()).toHaveTextContent("Sending: Lower third: Striker");

    const payload = sentPayload();
    expect(payload).toMatchObject({
      type: "SHOW_STRAP",
      strap: { type: "batsman", durationMs: 8000 },
    });
    expect(typeof payload.id).toBe("string");
    await waitFor(() =>
      expect(lastCommand()).toHaveTextContent(
        "Sent: Lower third: Striker. Waiting for the overlay to confirm.",
      ),
    );

    act(() =>
      watchOf("overlay_state").next({
        version: 1,
        last_command_id: payload.id,
        at: Date.now(),
        scene: {},
        strap: { ...payload.strap, at: Date.now() },
      }),
    );
    expect(lastCommand()).toHaveTextContent("On air: Lower third: Striker");
    // What is up can be taken off.
    await waitFor(() =>
      expect(screen.getByText("Lower third:")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Take off" }));
    expect(sentPayload()).toMatchObject({ type: "HIDE_STRAP" });
  });

  it("says why a command did not go out, and can try again", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 403 }));
    renderReal();
    fireEvent.click(screen.getByRole("button", { name: /^Six/ }));
    await waitFor(() =>
      expect(lastCommand()).toHaveTextContent(
        "Not sent: Event card: Six. Only this match's scorers, organisers and streamers can change its overlay.",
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
    expect(result).toHaveTextContent("After the match");
    expect(screen.getByRole("button", { name: /^Scorecard/ })).toBeEnabled();
  });

  it("offers fixed links and Stream Deck for a real match only", () => {
    const { unmount } = renderReal();
    expect(screen.getByTestId("channel-picker")).toHaveTextContent(REAL_ID);
    expect(screen.getByTestId("remote-panel")).toHaveTextContent(REAL_ID);
    unmount();
    renderDemo();
    expect(screen.queryByTestId("channel-picker")).toBeNull();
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
    expect(lastCommand()).toHaveTextContent("On air: Card: Scorecard");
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

  it("picks a look from the shared list, in its own colours or ours", () => {
    renderDemo();
    const look = within(
      screen.getByRole("heading", { name: "Look" }).closest("section")!,
    );
    for (const { label } of OVERLAY_THEMES) {
      const name = new RegExp(`^${label}`);
      fireEvent.click(look.getByRole("button", { name }));
      expect(look.getByRole("button", { name, pressed: true })).toBeInTheDocument();
    }
    const ours = look.getByRole("checkbox", { name: "Our own colours" });
    fireEvent.click(ours);
    fireEvent.change(look.getByLabelText("Highlight"), { target: { value: "#19e0b4" } });
    expect(look.getByLabelText("Main")).toHaveValue("#12315f");
    expect(look.getByLabelText("Highlight")).toHaveValue("#19e0b4");
    fireEvent.click(ours);
    expect(look.queryByLabelText("Highlight")).toBeNull();
  });

  it("has keyboard shortcuts that leave the browser's own alone", () => {
    renderReal();
    fireEvent.keyDown(window, { key: "w" });
    expect(sentPayload()).toMatchObject({ stingType: "wicket" });
    fireEvent.keyDown(window, { key: "w", metaKey: true });
    fireEvent.keyDown(window, { key: " " });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(sentPayload()).toMatchObject({ type: "PANIC_CLEAR" });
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
