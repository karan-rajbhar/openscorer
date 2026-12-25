import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "~/app/players/claims";
import { nils, toAnswer } from "~/components/claims/examples";
import { noteNewAccount } from "~/lib/claims/on-device";
import { getQueryClient, QueryProvider } from "~/providers/query-provider";
import { keepBlocks } from "~/lib/blocks/on-device";
import type { Match } from "~/lib/match-types";
import { makeMatch } from "~/test/factories";
import { getStartedKey, type OnboardingProgress } from "./onboarding";
import Dashboard from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("~/app/players/claims", () => ({
  answerClaim: vi.fn(),
  claimPlayer: vi.fn(),
  claimsToAnswer: vi.fn(),
  findMyself: vi.fn(),
  makePlayerLink: vi.fn(),
  moveClaim: vi.fn(),
  myClaims: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("~/app/blocked/actions", () => ({ getMyBlocks: async () => ({ data: [], error: null }) }));
const auth = vi.hoisted(() => ({ user: null as { id: string; user_metadata: object } | null }));
vi.mock("~/lib/auth", () => ({ useAuth: () => auth }));
const home = vi.hoisted(() => ({ clubs: new Set<string>(), inSquad: false, progress: vi.fn(), matches: [] as Match[], mine: [] as Match[] }));
vi.mock("./actions", () => ({
  getMyUpcomingMatches: async () => ({ matches: home.mine, inSquad: home.inSquad }),
  getOnboardingProgress: home.progress,
}));
vi.mock("~/lib/hooks/useMatchQueries", () => ({
  useMatchesQuery: ({ status }: { status: string }) => ({ data: home.matches.filter((m) => m.status === status), isLoading: false, isError: false, refetch: vi.fn() }),
  useUserAdminClubIdsQuery: () => ({ data: home.clubs }),
}));
vi.mock("~/components/follow/following-matches", () => ({ FollowingMatches: () => null }));
vi.mock("~/components/matches/live-hero-card", () => ({ LiveHeroCard: ({ match }: { match: Match }) => <p>{match.id}</p> }));
vi.mock("~/components/matches/match-card", async (original) => ({
  ...(await original<object>()),
  MatchCard: ({ match }: { match: Match }) => <p>{match.id}</p>,
}));
vi.mock("~/components/ds/match-card", async (original) => ({
  ...(await original<object>()),
  FixtureCard: ({ href }: { href: string }) => <p>{href.slice("/matches/".length)}</p>,
}));

const nothing: OnboardingProgress = { teamId: null, hasPlayers: false, matchId: null, hasCoScorer: false };
let n = 0;

async function open() {
  render(
    <QueryProvider>
      <Dashboard />
    </QueryProvider>,
  );
  await act(async () => {});
}

const headings = () =>
  screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  getQueryClient().clear();
  auth.user = { id: `user${++n}`, user_metadata: { full_name: "Nils Holm" } };
  home.clubs = new Set();
  home.inSquad = false;
  home.matches = [];
  home.mine = [];
  home.progress.mockResolvedValue(nothing);
  vi.mocked(actions.claimsToAnswer).mockResolvedValue({ data: [toAnswer], error: null });
  vi.mocked(actions.findMyself).mockResolvedValue({ data: [nils], error: null });
});

describe("Home of somebody who blocked a person", () => {
  it("shows nothing they made, but one's own matches", async () => {
    keepBlocks(auth.user!.id, ["x"]);
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const made = (id: string, status: string, created_by: string) => makeMatch({ id, status, created_by, scheduled_at: soon } as Partial<Match>);
    home.matches = ["live", "scheduled", "completed"].flatMap((s) => [made(`${s}-x`, s, "x"), made(`${s}-y`, s, "y")]);
    home.mine = [made("mine", "scheduled", "x")];
    await open();
    expect(await screen.findByText("mine")).toBeInTheDocument();
    for (const id of ["live", "scheduled", "completed"]) {
      expect(screen.getByText(`${id}-y`)).toBeInTheDocument();
      expect(screen.queryByText(`${id}-x`)).toBeNull();
    }
  });
});

describe("Recent results", () => {
  it("has one played ahead of its day among those of the day it was played", async () => {
    const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    home.matches = [
      makeMatch({ id: "early", status: "completed", scheduled_at: day(2), actual_end_time: day(-2) }),
      makeMatch({ id: "yesterday", status: "completed", scheduled_at: day(-1) }),
    ];
    await open();
    expect(screen.getAllByText(/^(early|yesterday)$/).map((el) => el.textContent)).toEqual(["yesterday", "early"]);
  });
});

describe("Home and 'This is me'", () => {
  it("asks a new account whether one of them is them, above the set-up", async () => {
    noteNewAccount(auth.user!.id);
    await open();
    await screen.findByText("Is one of these you?");
    await waitFor(() =>
      expect(headings()).toEqual([
        "No live matches right now",
        "Is one of these you?",
        "Set up a team and your first match",
        expect.anything(),
      ]),
    );
    // Who runs no team is not asked about others, which would cost a read.
    expect(actions.claimsToAnswer).not.toHaveBeenCalled();
    expect(actions.myClaims).not.toHaveBeenCalled();
  });

  it("offers to look to who has made nothing yet, and looks for nobody unasked", async () => {
    await open();
    expect(await screen.findByText("Played before you signed in?")).toBeInTheDocument();
    expect(actions.findMyself).not.toHaveBeenCalled();
  });

  it.each([
    ["has made a team", () => home.progress.mockResolvedValue({ ...nothing, teamId: "t1" })],
    ["runs a club", () => (home.clubs = new Set(["c1"]))],
    ["is through with the set-up", () => localStorage.setItem(getStartedKey(auth.user!.id), "done")],
    // The captain of a team somebody else made. (The set-up tells nothing of who is in a squad.)
    [
      "is in a squad",
      () => {
        home.inSquad = true;
        home.progress.mockResolvedValue(null);
      },
    ],
    [
      "is in a squad and put the set-up away",
      () => {
        home.inSquad = true;
        localStorage.setItem(getStartedKey(auth.user!.id), "dismissed");
      },
    ],
  ])("shows what waits for an answer to who %s", async (_, given) => {
    given();
    await open();
    expect(await screen.findByRole("heading", { name: "Is Nils Holm your nils?", level: 3 })).toBeInTheDocument();
    expect(actions.claimsToAnswer).toHaveBeenCalledTimes(1);
    expect(actions.claimsToAnswer).toHaveBeenCalledWith(null);
  });

  it("is quiet for somebody through with it all", async () => {
    localStorage.setItem(getStartedKey(auth.user!.id), "dismissed");
    await open();
    expect(actions.claimsToAnswer).not.toHaveBeenCalled();
    expect(actions.findMyself).not.toHaveBeenCalled();
    expect(actions.myClaims).not.toHaveBeenCalled();
    expect(screen.queryByText("Played before you signed in?")).toBeNull();
  });
});
