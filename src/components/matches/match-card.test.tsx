import type { ReactElement } from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

type Handlers = { next: (d: Record<string, unknown> | null) => void };
const watches: Array<{ table: string; id: string } & Handlers> = [];
vi.mock("~/lib/firebase/client", () => ({
  getFirebaseDb: () => ({}),
  createClient: () => ({}),
}));
vi.mock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, id: string, handlers: Handlers) => {
    watches.push({ table, id, ...handlers });
    return () => {};
  },
  readDoc: vi.fn(),
}));
const getMatches = vi.fn();
vi.mock("~/app/matches/queries", () => ({
  getMatches: (...a: unknown[]) => getMatches(...a),
  getMatch: vi.fn(),
  getMatchBallLog: vi.fn(),
  ensureLiveScorecard: vi.fn(),
}));

import { MatchCard } from "./match-card";

import { cardDate } from "~/lib/dates";
import { makeMatch } from "~/test/factories";

function renderCard(ui: ReactElement) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const liveMatch = makeMatch({
  venue: "City Ground",
  scheduled_at: new Date().toISOString(),
  created_by: "user-owner",
  match_admins: ["user-owner"],
  innings: [
    {
      id: "i1",
      match_id: "m1",
      innings_number: 1,
      team_id: "t1",
      total_runs: 98,
      total_wickets: 3,
      total_balls: 62,
      total_overs: 10.2,
      is_completed: false,
      extras_total: 0,
      extras_byes: 0,
      extras_leg_byes: 0,
      extras_wides: 0,
      extras_no_balls: 0,
      extras_penalties: 0,
    },
  ],
});

describe("MatchCard scoring actions", () => {
  it("shows the Score action for a scorer on a live match without duplicate live badges", () => {
    renderCard(<MatchCard match={liveMatch} canScore />);
    expect(screen.getByRole("link", { name: /score/i })).toHaveAttribute(
      "href",
      `/matches/${liveMatch.id}/score`,
    );
    // The card should only display a single Live status pill, never duplicate Live action buttons
    expect(screen.getAllByText("Live")).toHaveLength(1);
  });

  it("hides scoring actions from non-scoring users", () => {
    renderCard(<MatchCard match={liveMatch} />);
    expect(screen.queryByText("Score")).not.toBeInTheDocument();
    // The live status pill still shows to everyone…
    expect(screen.getByText("Live")).toBeInTheDocument();
    // …but there is no second "Live" entry from the action row.
    expect(screen.getAllByText("Live")).toHaveLength(1);
  });

  it("opens the match from the card", () => {
    renderCard(<MatchCard match={liveMatch} />);
    expect(
      screen.getByRole("link", { name: /Royal Tigers.*Coastal Kings/ }),
    ).toHaveAttribute("href", `/matches/${liveMatch.id}`);
  });

  it("names the card by what it shows, and describes it in words (X4)", () => {
    renderCard(
      <MatchCard
        match={makeMatch({
          status: "completed",
          result_description: "Royal Tigers won by 18 runs",
          winning_team_id: "t1",
          innings: [
            { ...liveMatch.innings![0]!, is_completed: true },
            {
              ...liveMatch.innings![0]!,
              id: "i2",
              innings_number: 2,
              team_id: "t2",
              total_runs: 80,
              total_wickets: 10,
              total_balls: 60,
              total_overs: 10,
              is_completed: true,
            },
          ],
        })}
      />,
    );
    const link = screen.getByRole("link", {
      description:
        "Royal Tigers versus Coastal Kings, completed. " +
        "Royal Tigers 98 for 3 (10.2 overs), Coastal Kings 80 for 10 (10.0 overs). " +
        "Royal Tigers won by 18 runs",
    });
    // Its name is its visible text, so voice control can say it.
    expect(link).toHaveAccessibleName(/Royal Tigers 98\/3 .*Coastal Kings 80\/10/);
  });

  it("calls the wait before the chase an innings break", () => {
    renderCard(
      <MatchCard
        match={makeMatch({
          innings: [
            { ...liveMatch.innings![0]!, is_completed: true },
            {
              ...liveMatch.innings![0]!,
              id: "i2",
              innings_number: 2,
              team_id: "t2",
              total_runs: 0,
              total_wickets: 0,
              total_balls: 0,
              total_overs: 0,
              target_runs: 99,
            },
          ],
        })}
      />,
    );
    expect(screen.getByText("Innings break")).toBeInTheDocument();
    expect(
      screen.getByText("Coastal Kings need 99 runs from 120 balls"),
    ).toBeInTheDocument();
  });

  it("says who a match was awarded to, and of nobody that they are yet to bat", () => {
    renderCard(
      <MatchCard
        match={makeMatch({
          status: "abandoned",
          result_type: "win",
          winning_team_id: "t2",
          result_description:
            "Match awarded to Coastal Kings: A side did not turn up",
        })}
      />,
    );
    const card = screen.getByRole("link");
    expect(card).toHaveTextContent(
      "Match awarded to Coastal Kings: A side did not turn up",
    );
    expect(card).toHaveAccessibleDescription(
      "Royal Tigers versus Coastal Kings, awarded. Match awarded to Coastal Kings: A side did not turn up",
    );
    expect(card).not.toHaveTextContent(/yet to bat/i);
    // The side that lost is the quiet one, as after a match that was played.
    expect(screen.getByText("Royal Tigers")).toHaveClass("text-muted-foreground");
    expect(screen.getByText("Coastal Kings")).toHaveClass("text-foreground");
  });

  it("stands under the day a result was given, when that was before its own", () => {
    const planned = new Date();
    planned.setHours(planned.getHours() + 48, 0);
    const given = new Date();
    const match = { status: "abandoned", winning_team_id: "t2", scheduled_at: planned.toISOString() } as const;
    const { unmount } = renderCard(<MatchCard match={makeMatch({ ...match, actual_end_time: given.toISOString() })} />);
    expect(screen.getByRole("link")).toHaveTextContent(cardDate(given));
    expect(screen.getByRole("link")).not.toHaveTextContent(cardDate(planned));
    unmount();
    // One put in later keeps its day.
    renderCard(<MatchCard match={makeMatch({ ...match, scheduled_at: given.toISOString(), actual_end_time: planned.toISOString() })} />);
    expect(screen.getByRole("link")).toHaveTextContent(cardDate(given));
  });

  it("shows an upcoming match as a fixture with its start time", () => {
    // Before the start time: an upcoming fixture.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-01T10:00:00"));
    renderCard(
      <MatchCard
        match={makeMatch({
          status: "scheduled",
          innings: [],
          scheduled_at: "2026-08-10T14:00:00",
        })}
        canScore
      />,
    );
    expect(screen.getByText("14:00")).toBeInTheDocument();
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /score/i })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("says a fixture whose time has passed has not started, with when it was due", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T10:00:00"));
    renderCard(
      <MatchCard
        match={makeMatch({
          status: "scheduled",
          scheduled_at: "2026-08-10T14:00:00",
          innings: [],
        })}
      />,
    );
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getByText(/Was due Mon 10 Aug 2026/)).toBeInTheDocument();
    expect(screen.queryByText("Upcoming")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("renders both team names and the running score", () => {
    renderCard(<MatchCard match={liveMatch} />);
    expect(screen.getByText("Royal Tigers")).toBeInTheDocument();
    expect(screen.getByText("Coastal Kings")).toBeInTheDocument();
    expect(screen.getByText("98/3")).toBeInTheDocument();
  });
});

describe("MatchCard live updates", () => {
  const id = "11111111-2222-4333-8444-000000000001";
  const match = makeMatch({
    ...liveMatch,
    id,
    innings: liveMatch.innings!.map((i) => ({ ...i, match_id: id })),
  });
  const liveDoc = (version: number, runs: number) => ({
    match_id: id,
    status: "live",
    innings_number: 1,
    total_runs: runs,
    total_wickets: 3,
    total_balls: 63,
    total_overs: 10.3,
    version,
  });

  it("follows the match's live_state doc without a refetch", () => {
    renderCard(<MatchCard match={match} />);
    const watch = watches.find((w) => w.table === "live_state" && w.id === id);
    expect(watch).toBeDefined();

    act(() => watch!.next(liveDoc(5, 98)));
    expect(screen.getByText("98/3")).toBeInTheDocument();
    act(() => watch!.next(liveDoc(6, 102)));
    expect(screen.getByText("102/3")).toBeInTheDocument();
    expect(screen.getByText("10.3 ov")).toBeInTheDocument();
    expect(getMatches).not.toHaveBeenCalled();
  });

  it("shows the innings in progress once the live doc has corrected it", () => {
    // The match summary does not follow every ball: its score of the
    // innings in progress may be behind until live_state arrives.
    const other = "11111111-2222-4333-8444-000000000002";
    renderCard(
      <MatchCard
        match={makeMatch({
          ...match,
          id: other,
          innings: liveMatch.innings!.map((i) => ({
            ...i,
            match_id: other,
            total_runs: 40,
            total_wickets: 1,
          })),
        })}
      />,
    );
    expect(screen.queryByText("40/1")).not.toBeInTheDocument();
    const watch = watches.find(
      (w) => w.table === "live_state" && w.id === other,
    );
    act(() => watch!.next({ ...liveDoc(9, 98), match_id: other }));
    expect(screen.getByText("98/3")).toBeInTheDocument();
  });

  it("does not listen for matches that are not live", () => {
    const before = watches.length;
    renderCard(
      <MatchCard match={makeMatch({ ...match, status: "completed" })} />,
    );
    expect(watches).toHaveLength(before);
  });
});

describe("a match stored with a value that is not text", () => {
  it("does not take the rest of the list with it", () => {
    // React logs every error it catches.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderCard(
      <>
        <MatchCard
          match={makeMatch({
            id: "bad",
            status: "scheduled",
            venue: { a: 1 } as never,
          })}
        />
        <MatchCard match={liveMatch} />
      </>,
    );
    expect(screen.getByText("This match could not be shown")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Royal Tigers.*Coastal Kings/ }),
    ).toHaveAttribute("href", `/matches/${liveMatch.id}`);
  });
});
