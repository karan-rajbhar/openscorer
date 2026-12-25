// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { MatchBefore, SetupTeam } from "~/app/matches/create/match-setup";
import { lastScored, rememberScorer } from "~/lib/offline-match-cache";

// As in `app-scoring/squad-sheet.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook } = await import("@testing-library/react");

const APP = "../../../mobile";
const createMatch = vi.fn();
const went = vi.fn();
/** What the pages before this one have read. */
let read: { mine?: object; club?: object; scorers?: object };
vi.doMock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: () => undefined }),
  // Of `useAlsoScoring`: who scored the match before.
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({ isLoading: false, ...(queryKey[1] === "m0" ? read.scorers : {}) }),
}));
vi.doMock("@/bridge/toast", () => ({ toast: {} }));
vi.doMock("@/bridge/use-online", () => ({ useOnline: () => true }));
vi.doMock("@/claims/kept", () => ({ noteRuns: () => undefined }));
vi.doMock("@/data/one-request", () => ({ requestIds: () => ({ of: () => "r1", done: () => undefined }) }));
vi.doMock("@/data/use-making", () => ({ useGoOn: () => ({ made: false, goOn: went }) }));
vi.doMock("@/data/use-sending", () => ({ useSending: () => ({ busy: null, once: (_what: string, work: () => Promise<void>) => work() }) }));
vi.doMock("~/app/matches/mutations", () => ({ createMatch }));
vi.doMock("~/lib/blocks/use-blocks", () => ({ useBlocked: () => new Set() }));
vi.doMock("~/app/teams/actions", () => ({}));
vi.doMock("~/app/tournaments/actions", () => ({}));
vi.doMock("~/lib/hooks/useMatchQueries", () => ({
  // Read by this page (`again-kept-list.test.tsx` has one from before it).
  useMatchWizardDataQuery: () => ({ data: read.mine, isFetchedAfterMount: true }),
  useTournamentRegistrationsQuery: () => ({}),
  useMatchWizardScopeQuery: ({ clubId }: { clubId?: string }) => (clubId ? { data: read.club } : {}),
  useClubRecordsQuery: () => ({}),
}));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
/** What these tests look at. */
interface NewMatch {
  ready: boolean;
  busy: boolean;
  missing: string | null;
  sides: { 1?: SetupTeam; 2?: SetupTeam };
  rules: { oversPerInnings: number };
  details: { venue: string };
  club?: object;
  also: { people: { name: string; on: boolean }[]; toggle: (id: string) => void };
  choose: (side: 1 | 2, id: string) => void;
  create: () => Promise<void>;
}
const { useNewMatch } = (await import(`${APP}/src/new-match/use-new-match` as string)) as { useNewMatch: (uid: string, asked: object, before?: MatchBefore | null) => NewMatch };

const team = (id: string, name: string, more: Partial<SetupTeam> = {}): SetupTeam => ({ id, name, ...more });
const lions = team("a", "Lions", { created_by: "me" });
const tigers = team("b", "Tigers", { created_by: "me" });
const mine = (teams: SetupTeam[], more: object = {}) => ({ teams, tournaments: [], clubs: [], playerTeamIds: [], clubAdminIds: [], error: null, ...more });

/** Eight overs between the two, by rules of their own. */
const before = (more: object = {}) => ({
  id: "m0", match_format: "Custom", overs_per_innings: 8, wickets_per_innings: 7, balls_per_over: 6, wide_runs_to_batsman: true, last_man_stands: true, free_hit: false,
  team1_id: "a", team2_id: "b", team1_snapshot: { id: "a", name: "Lions" }, team2_snapshot: { id: "b", name: "Tigers" }, venue: "Green Park", club_id: null, club_side: null, ...more,
}) as unknown as MatchBefore;
const open = (match: MatchBefore | null) => renderHook(() => useNewMatch("me", {}, match));
const names = (m: NewMatch) => [m.sides[1]?.name, m.sides[2]?.name];

afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); });

describe("a new match that goes by another", () => {
  it("has its two teams, its rules and its ground, and makes nothing before it is told to", async () => {
    read = { mine: mine([lions, tigers, team("c", "Hawks", { created_by: "me" })]) };
    // What the phone remembers comes second.
    localStorage.setItem("openscorer:last-match-setup", JSON.stringify({ matchFormat: "ODI", oversPerInnings: 50, lastTeam1Id: "c", recentTeamIds: ["c"] }));
    createMatch.mockResolvedValue({ data: { id: "m1" }, error: null });
    const { result } = open(before());
    expect(result.current.ready).toBe(true);
    expect(names(result.current)).toEqual(["Lions", "Tigers"]);
    expect(result.current.rules).toMatchObject({ oversPerInnings: 8, wicketsPerInnings: 7, matchFormat: "Custom" });
    expect(result.current.details.venue).toBe("Green Park");
    expect(result.current.missing).toBeNull();
    expect(createMatch).not.toHaveBeenCalled();
    await act(async () => { await result.current.create(); });
    expect(createMatch.mock.calls[0]![0]).toMatchObject({ team1Id: "a", team2Id: "b", oversPerInnings: 8, wideRunsToBatsman: true, lastManStands: true, freeHit: false, venue: "Green Park" });
    expect(went).toHaveBeenCalledWith("The match is made", "/matches/m1/score");
  });

  it("fills in nothing until the teams are read", () => {
    read = {};
    const { result, rerender } = open(before());
    expect(result.current.ready).toBe(false);
    read = { mine: mine([lions, tigers]) };
    rerender();
    expect(result.current.ready).toBe(true);
    expect(names(result.current)).toEqual(["Lions", "Tigers"]);
  });

  it("has the team that is theirs as theirs, and leaves the other out", () => {
    read = { mine: mine([tigers]) };
    const { result } = open(before());
    expect(names(result.current)).toEqual(["Tigers", undefined]);
    expect(result.current.missing).toBe("Choose the opponent");
    // It stays theirs to change.
    act(() => result.current.choose(1, ""));
    expect(names(result.current)).toEqual([undefined, undefined]);
  });

  it("is for its club again, with whose figures counted, the other way round too", async () => {
    const club = { id: "c1", name: "Riverside CC" };
    const [home, away] = [team("a", "Lions", { club_id: "c1" }), team("b", "Tigers", { club_id: "c1", captain_id: "me" })];
    read = { mine: mine([away]) };
    createMatch.mockResolvedValue({ data: { id: "m1" }, error: null });
    const { result, rerender } = open(before({ club_id: "c1", club_side: "team1" }));
    // The club's own teams are still on their way.
    expect(result.current.ready).toBe(false);
    read = { ...read, club: { teams: [home, away], tournaments: [], clubs: [club] } };
    rerender();
    expect(names(result.current)).toEqual(["Tigers", "Lions"]);
    await act(async () => { await result.current.create(); });
    expect(createMatch.mock.calls[0]![0]).toMatchObject({ team1Id: "b", team2Id: "a", clubId: "c1", clubSide: "team2" });
  });

  it("is a friendly for who may not put a match in that club", async () => {
    read = { mine: mine([lions, tigers]), club: { teams: [], tournaments: [], clubs: [{ id: "c1", name: "Riverside CC" }] } };
    createMatch.mockResolvedValue({ data: { id: "m1" }, error: null });
    const { result } = open(before({ club_id: "c1" }));
    expect(names(result.current)).toEqual(["Lions", "Tigers"]);
    expect(result.current.club).toBeUndefined();
    await act(async () => { await result.current.create(); });
    expect(createMatch.mock.calls[0]![0]).not.toHaveProperty("clubId");
  });

  it("is scored by whoever scored that one with them, except who is taken off", async () => {
    read = { mine: mine([lions, tigers]), scorers: { isLoading: true, failureCount: 0 } };
    createMatch.mockResolvedValue({ data: { id: "m1" }, error: null });
    const { result, rerender } = open(before());
    // A quick thumb would leave them out.
    expect(result.current.busy).toBe(true);
    read = { ...read, scorers: { data: { people: [{ id: "me", full_name: "Me" }, { id: "per", full_name: "Per Dal" }, { id: "noor", full_name: "Noor Iqbal" }], tournamentId: "" } } };
    rerender();
    expect(result.current.busy).toBe(false);
    expect(result.current.also.people).toMatchObject([{ name: "Per Dal", on: true }, { name: "Noor Iqbal", on: true }]);
    act(() => result.current.also.toggle("noor"));
    await act(async () => { await result.current.create(); });
    expect(createMatch.mock.calls[0]![0]).toMatchObject({ scorerIds: ["per"], scorersOf: "m0" });
    // And the next match begins from this one.
    expect(lastScored("me")).toBe("m1");
  });

  it("is scored by whoever scored the last one here, when it goes by none", async () => {
    rememberScorer("m0", "me");
    read = { mine: mine([lions, tigers]), scorers: { data: { people: [{ id: "me", full_name: "Me" }, { id: "per", full_name: "Per Dal" }], tournamentId: "" } } };
    expect(open(null).result.current.also.people).toMatchObject([{ name: "Per Dal", on: true }]);
  });

  it("is a match like any other without one", () => {
    read = { mine: mine([lions, tigers]) };
    localStorage.setItem("openscorer:last-match-setup", JSON.stringify({ oversPerInnings: 12, matchFormat: "Custom", lastTeam1Id: "b", recentTeamIds: ["b", "a"] }));
    const { result } = open(null);
    expect(result.current.ready).toBe(true);
    expect(names(result.current)).toEqual(["Tigers", undefined]);
    expect(result.current.rules.oversPerInnings).toBe(12);
  });
});
