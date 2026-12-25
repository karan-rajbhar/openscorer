import { fireEvent, render as draw, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeMatch } from "~/test/factories";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("server-only", () => ({}));
vi.mock("~/app/blocked/actions", () => ({ getMyBlocks: async () => ({ data: [], error: null }) }));
const session = vi.hoisted(() => ({
  user: null as { id: string } | null,
  /** Whose matches were asked for. */
  askedFor: [] as unknown[],
  failed: null as Error | null,
}));
vi.mock("~/lib/auth", () => ({
  useAuth: () => ({ user: session.user, loading: false }),
}));
const matches = [
  makeMatch({ id: "m1", status: "completed", title: "Tigers vs Kings" }),
  makeMatch({
    id: "m2",
    status: "abandoned",
    title: "Hawks vs Eagles",
    result_description: "Match abandoned: Rain",
  }),
];
const mine = [
  makeMatch({ id: "m9", status: "completed", title: "Owls vs Bears", result_description: "Owls won by 3 runs" }),
];
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchesQuery: () => ({
    data: matches,
    isLoading: false,
    error: session.failed,
    refetch: vi.fn(),
  }),
  useMyMatchesQuery: (userId: unknown) => {
    session.askedFor.push(userId);
    return {
      data: userId ? mine : undefined,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    };
  },
  useUserAdminClubIdsQuery: () => ({ data: new Set() }),
  useLiveListMatch: (m: unknown) => m,
}));

import { forgetBlocks, keepBlocks } from "~/lib/blocks/on-device";
import { QueryProvider } from "~/providers/query-provider";
import MatchesPage from "./page";

const render = (page: ReactNode) => draw(page, { wrapper: QueryProvider });

describe("Matches list", () => {
  it("stays when it could not be read again in the background", () => {
    session.failed = new Error("Failed to fetch");
    render(<MatchesPage />);
    expect(screen.getByText("Match abandoned: Rain")).toBeInTheDocument();
    expect(screen.queryByText(/could not load/i)).toBeNull();
    session.failed = null;
  });

  it("lists abandoned matches under No result", () => {
    render(<MatchesPage />);
    expect(screen.getByText("No result")).toBeInTheDocument();
    expect(screen.getByText("Match abandoned: Rain")).toBeInTheDocument();
  });

  it("has a result given ahead of its day among those of the day it was given", () => {
    const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const saved = matches.splice(0);
    matches.push(
      makeMatch({ id: "a", status: "abandoned", winning_team_id: "t1", scheduled_at: day(3), actual_end_time: day(-2) }),
      makeMatch({ id: "b", status: "completed", scheduled_at: day(-1) }),
      makeMatch({ id: "c", status: "completed", scheduled_at: day(-4) }),
    );
    render(<MatchesPage />);
    const listed = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(listed.filter((href) => /^\/matches\/[abc]$/.test(href!))).toEqual(["/matches/b", "/matches/a", "/matches/c"]);
    matches.splice(0, matches.length, ...saved);
  });

  it("points a filter with no match to the search of all matches", () => {
    render(<MatchesPage />);
    fireEvent.change(screen.getByLabelText("Filter these matches"), {
      target: { value: "Rovers" },
    });
    expect(
      screen.getByText(/None of the latest matches match "Rovers"/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /search all matches/i }),
    ).toHaveAttribute("href", "/search?q=Rovers");
  });

  it("offers the full search under matching results too", () => {
    render(<MatchesPage />);
    fireEvent.change(screen.getByLabelText("Filter these matches"), {
      target: { value: "Tigers" },
    });
    expect(
      screen.getByRole("link", { name: 'Search all matches for "Tigers"' }),
    ).toHaveAttribute("href", "/search?q=Tigers");
  });
});

describe("the Matches filters live in the URL (M5)", () => {
  it("opens on the status and search the URL names, and writes changes back", async () => {
    window.history.replaceState(null, "", "/matches?status=completed&search=lions");
    render(<MatchesPage />);
    expect(screen.getByRole("searchbox", { name: "Filter these matches" })).toHaveValue("lions");
    fireEvent.change(screen.getByRole("searchbox", { name: "Filter these matches" }), {
      target: { value: "tigers" },
    });
    expect(window.location.search).toContain("search=tigers");
    expect(window.location.search).toContain("status=completed");
    window.history.replaceState(null, "", "/");
  });

  it("says what is empty for the filter chosen (M6)", () => {
    // The query filters by status; here it finds nothing live.
    const saved = matches.splice(0);
    window.history.replaceState(null, "", "/matches?status=live");
    render(<MatchesPage />);
    expect(screen.getByText("Nothing live right now")).toBeInTheDocument();
    // Signing in comes back to the list.
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth/login?redirect=%2Fmatches",
    );
    window.history.replaceState(null, "", "/");
    matches.push(...saved);
  });
});

describe("a finger along the list", () => {
  const flick = (fromX: number, toX: number) => {
    const list = screen.getByRole("heading", { name: /^Results/ });
    fireEvent.touchStart(list, { touches: [{ clientX: fromX, clientY: 200 }] });
    fireEvent.touchEnd(list, { changedTouches: [{ clientX: toX, clientY: 205 }] });
  };
  const chosen = () =>
    screen
      .getAllByRole("button", { pressed: true })
      .map((b) => b.textContent);

  it("opens the filter beside it from its top, with the search as it was", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.history.replaceState(null, "", "/matches?status=scheduled&search=tigers");
    render(<MatchesPage />);
    flick(300, 100);
    expect(chosen()).toEqual(["Results"]);
    expect(window.location.search).toBe("?status=completed&search=tigers");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
    // Results is the last one.
    flick(300, 100);
    expect(chosen()).toEqual(["Results"]);
    flick(100, 300);
    expect(chosen()).toEqual(["Upcoming"]);
    scrollTo.mockRestore();
    window.history.replaceState(null, "", "/");
  });
});

describe("My matches", () => {
  const open = () => fireEvent.click(screen.getByRole("button", { name: "My matches" }));

  it("lists the signed-in person's own, and keeps the choice in the URL", () => {
    session.user = { id: "u1" };
    window.history.replaceState(null, "", "/matches");
    render(<MatchesPage />);
    // Not read until it is asked for.
    expect(session.askedFor.every((id) => !id)).toBe(true);
    open();
    expect(session.askedFor.at(-1)).toBe("u1");
    expect(screen.getByText("Owls won by 3 runs")).toBeInTheDocument();
    expect(screen.queryByText("Match abandoned: Rain")).toBeNull();
    expect(window.location.search).toContain("status=mine");
  });

  it("says so when there are none", () => {
    session.user = { id: "u1" };
    const saved = mine.splice(0);
    window.history.replaceState(null, "", "/matches?status=mine");
    render(<MatchesPage />);
    expect(screen.getByText("No matches of yours yet")).toBeInTheDocument();
    mine.push(...saved);
  });

  it("asks someone signed out to sign in, and brings them back here", () => {
    session.user = null;
    window.history.replaceState(null, "", "/matches");
    render(<MatchesPage />);
    open();
    expect(screen.getByText("Sign in to see your matches")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/auth/login?redirect=%2Fmatches%3Fstatus%3Dmine",
    );
    window.history.replaceState(null, "", "/");
  });
});

describe("somebody who blocked a person", () => {
  it("does not see what they made, but still what is their own", () => {
    session.user = { id: "u2" };
    keepBlocks("u2", ["x"]);
    const by = { status: "abandoned" as const, created_by: "x" };
    matches.push(
      makeMatch({ id: "m3", ...by, result_description: "Match abandoned: Fog" }),
      makeMatch({ id: "m4", ...by, match_admins: ["u2"], result_description: "Match abandoned: Snow" }),
    );
    render(<MatchesPage />);
    expect(screen.queryByText("Match abandoned: Fog")).toBeNull();
    expect(screen.getByText("Match abandoned: Snow")).toBeInTheDocument();
    expect(screen.getByText("Match abandoned: Rain")).toBeInTheDocument();
    matches.splice(2);
    // One's own list has all that is there, whoever made it.
    mine[0]!.created_by = "x";
    fireEvent.click(screen.getByRole("button", { name: "My matches" }));
    expect(screen.getByText("Owls won by 3 runs")).toBeInTheDocument();
    delete mine[0]!.created_by;
    forgetBlocks();
    window.history.replaceState(null, "", "/");
  });
});
