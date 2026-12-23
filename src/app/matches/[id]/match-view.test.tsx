import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeInnings, makeMatch } from "~/test/factories";
import type { MatchTab } from "~/lib/match-tabs";
import type { Match } from "~/lib/match-types";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "m1" }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/matches/m1",
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("~/components/follow/entity-actions", () => ({
  EntityActions: () => <button type="button">Follow</button>,
}));
vi.mock("~/components/matches/live-freshness", () => ({
  LiveFreshness: () => null,
}));
vi.mock("~/components/matches/match-summary", () => ({
  MatchSummary: ({
    creator,
    onInnings,
  }: {
    creator?: { name: string } | null;
    onInnings: (id: string) => void;
  }) => (
    <>
      <p>Summary panel{creator && `, made by ${creator.name}`}</p>
      <button type="button" onClick={() => onInnings("inn-1")}>
        Full scorecard
      </button>
    </>
  ),
}));
vi.mock("~/components/matches/match-scorecard", () => ({
  MatchScorecard: ({ opens }: { opens?: string }) => (
    <p>Scorecard of {opens ?? "now"}</p>
  ),
}));
vi.mock("~/components/matches/match-balls", () => ({ MatchBalls: () => null }));
const read = vi.hoisted(() => ({ now: {} as { data?: unknown; error?: Error } }));
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchDetailQuery: () => read.now,
  useMatchAdminQuery: () => ({}),
}));

import { MatchDetailsPage, MatchView } from "./match-detail";

const finished = () =>
  makeMatch({
    title: "Rohan vs Omkar",
    status: "completed",
    result_description: "Rohan won by 15 runs",
    innings: [makeInnings({ is_completed: true })],
  });

const show = (match: Match, isScorer = false) =>
  render(
    <MatchView
      match={match}
      isScorer={isScorer}
      activeTab="summary"
      onTabChange={vi.fn()}
    />,
  );

const tabNames = () =>
  screen.getAllByRole("tab").map((t) => t.textContent?.trim());

describe("the page, when the match cannot be read", () => {
  const open = (now: typeof read.now) => {
    read.now = now;
    render(<MatchDetailsPage />);
  };
  const noLine = new Error("Failed to fetch");

  it("keeps the match it has: only a read in the background failed", () => {
    open({ data: finished(), error: noLine });
    expect(screen.getByText(/^Summary panel/)).toBeInTheDocument();
    expect(screen.queryByText(/could not load/i)).toBeNull();
  });

  it("says so when there is none, and tries again", () => {
    open({ error: noLine });
    expect(screen.getByRole("heading", { name: "Could not load match" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("says that it is gone, also when it was deleted while the page was open", () => {
    // In the database's words, as `getMatch` hands them on.
    open({ data: finished(), error: new Error("JSON object requested, multiple (or no) rows returned") });
    expect(screen.getByText("This match is not here")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
  });
});

describe("who made the match", () => {
  const view = (match: Match, creator?: { id: string; name: string } | null) =>
    render(
      <MatchView
        match={match}
        creator={creator}
        isScorer={false}
        activeTab="summary"
        onTabChange={vi.fn()}
      />,
    );

  it("takes no room by the score: it goes to the match's details", () => {
    for (const status of ["live", "scheduled", "completed"] as const) {
      const { unmount } = view(
        { ...finished(), status },
        { id: "u1", name: "Asha Rao" },
      );
      expect(screen.queryByText(/Created by/)).toBeNull();
      expect(
        screen.getByText("Summary panel, made by Asha Rao"),
      ).toBeInTheDocument();
      unmount();
    }
  });
});

describe("MatchView", () => {
  it("names the match in the top bar, not a generic title", () => {
    show(finished());
    expect(
      screen.getAllByRole("heading", { level: 1, name: "Rohan vs Omkar" })
        .length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Match centre")).toBeNull();
  });

  it("keeps a finished match's header free of buttons, for a scorer too", () => {
    show(finished(), true);
    for (const name of [/match report/i, /share image/i, /scorer/i, /follow/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("gives a finished match one Share button, with the rest behind it", () => {
    show(finished());
    // Phone bar and desktop header: one each, never a separate link button.
    expect(screen.getAllByRole("button", { name: "Share" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Share link" })).toBeNull();
  });

  it("shares a match in progress in one tap", () => {
    show(makeMatch({ status: "live", innings: [makeInnings()] }));
    expect(screen.getAllByRole("button", { name: "Share link" })).toHaveLength(2);
  });

  it("gives a scorer one action, and a viewer another", () => {
    const live = makeMatch({ status: "live", innings: [makeInnings()] });
    const scorer = show(live, true);
    expect(
      screen.getByRole("link", { name: "Continue scoring" }),
    ).toHaveAttribute("href", "/matches/m1/score");
    expect(screen.queryByRole("button", { name: "Follow" })).toBeNull();
    scorer.unmount();

    show(live);
    expect(screen.getByRole("button", { name: "Follow" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Continue scoring" })).toBeNull();
  });

  it("offers only the tabs that have something in them", () => {
    const upcoming = show(makeMatch({ status: "scheduled" }));
    expect(tabNames()).toEqual(["Summary", "Squads"]);
    upcoming.unmount();

    show(finished());
    expect(tabNames()).toEqual([
      "Summary",
      "Scorecard",
      "Balls",
      "Stats",
      "Squads",
    ]);
  });

  it("opens the Scorecard at the innings a card led to, and at its own choice by its tab", () => {
    function Page() {
      const [tab, setTab] = useState<MatchTab>("summary");
      return (
        <MatchView
          match={finished()}
          isScorer={false}
          activeTab={tab}
          onTabChange={setTab}
        />
      );
    }
    render(<Page />);
    const open = (name: string) =>
      fireEvent.mouseDown(screen.getByRole("tab", { name }));
    fireEvent.click(screen.getByRole("button", { name: "Full scorecard" }));
    expect(screen.getByText("Scorecard of inn-1")).toBeInTheDocument();
    open("Summary");
    open("Scorecard");
    expect(screen.getByText("Scorecard of now")).toBeInTheDocument();
  });

  it("shows Summary when a link names a tab this match does not have yet", () => {
    render(
      <MatchView
        match={makeMatch({ status: "scheduled" })}
        isScorer={false}
        activeTab="scorecard"
        onTabChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("tab", { name: "Summary" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Summary panel")).toBeInTheDocument();
  });
});
