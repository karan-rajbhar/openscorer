// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { DEFAULT_SETUP, SETUP_STORAGE_KEY, type SetupTeam } from "~/app/matches/create/match-setup";

// As in `players-sheet.test.tsx`: `@/` is not known here.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, renderHook } = await import("@testing-library/react");

const APP = "../../../mobile";
/** What the phone knows of their teams: a copy from before may be there first. */
let wizard: object;
/** What it knows of the tournament it is for: who is in it, and what it is. */
let entered: Set<string> | undefined;
let scope: object | undefined;
/** Who scored the match before with them. */
let also: object;
const createMatch = vi.fn();
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: async () => undefined }) }));
vi.doMock("@/bridge/toast", () => ({ toast: { error: vi.fn() } }));
vi.doMock("@/bridge/use-online", () => ({ useOnline: () => true }));
vi.doMock("@/claims/kept", () => ({ noteRuns: () => undefined }));
vi.doMock("@/data/one-request", () => ({ requestIds: () => ({ of: (request: string) => request, done: () => undefined }) }));
vi.doMock("@/data/use-making", () => ({ useGoOn: () => ({ made: false, goOn: () => undefined }) }));
vi.doMock("@/data/use-sending", () => ({ useSending: () => ({ busy: null, once: (_what: string, send: () => unknown) => send() }) }));
vi.doMock("~/app/matches/create/use-also-scoring", () => ({ useAlsoScoring: () => also }));
vi.doMock("~/app/matches/mutations", () => ({ createMatch }));
vi.doMock("~/app/teams/actions", () => ({ createTeamQuick: async (name: string, short_name: string) => ({ data: { id: name, name, short_name, club_id: null }, error: null }) }));
vi.doMock("~/app/tournaments/actions", () => ({ createTournamentTeam: vi.fn() }));
vi.doMock("~/lib/hooks/useMatchQueries", () => ({
  useMatchWizardDataQuery: () => ({ data: wizard }),
  useMatchWizardScopeQuery: () => ({ data: scope }),
  useTournamentRegistrationsQuery: () => ({ data: entered }),
  useClubRecordsQuery: () => ({ data: undefined }),
}));
interface Asked { tournamentId?: string; clubId?: string }
interface Form {
  sides: Record<1 | 2, SetupTeam | undefined>;
  names: Record<1 | 2, string>;
  makeTeam: (name: string) => Promise<SetupTeam | null>;
  create: () => Promise<void>;
  choose: (side: 1 | 2, id: string) => void;
}
const { useNewMatch } = (await import(`${APP}/src/new-match/use-new-match` as string)) as { useNewMatch: (uid: string, asked: Asked) => Form };

const team = (id: string, more: Partial<SetupTeam> = {}): SetupTeam => ({ id, name: id, created_by: "me", ...more });
const knows = (teams: SetupTeam[]) => { wizard = { teams, tournaments: [], clubs: [], playerTeamIds: [], clubAdminIds: [], error: null }; };
/** The form, and who is in it. */
function open(asked: Asked = {}) {
  const { result, rerender } = renderHook(() => useNewMatch("me", asked));
  return {
    get sides() { return [result.current.sides[1]?.id, result.current.sides[2]?.id]; },
    get names() { return result.current.names; },
    hears: (...teams: SetupTeam[]) => { knows(teams); rerender(); },
    again: () => rerender(),
    /** "Start the match". */
    start: () => act(() => result.current.create()),
    makes: async (side: 1 | 2, name: string) => {
      await act(async () => { await result.current.makeTeam(name); });
      act(() => result.current.choose(side, name));
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  entered = scope = undefined;
  also = { people: [], loading: false, chosen: {} };
});

it("has your team chosen in a first match, where you run one, and keeps it beside an opponent made here", async () => {
  knows([]);
  const form = open();
  expect(form.sides).toEqual([undefined, undefined]);
  form.hears(team("Lions"), team("Strangers", { created_by: "somebody" }));
  expect(form.sides).toEqual(["Lions", undefined]);
  await form.makes(2, "Tigers");
  form.hears(team("Lions"), team("Tigers"));
  expect(form.sides).toEqual(["Lions", "Tigers"]);
});

it("leaves it to who runs several, and to who has none and makes the opponent first", async () => {
  knows([team("Lions"), team("Hawks")]);
  expect(open().sides).toEqual([undefined, undefined]);
  knows([]);
  const form = open();
  await form.makes(2, "Tigers");
  expect(form.sides).toEqual([undefined, "Tigers"]);
});

it("begins with the team of the last match on this phone, as soon as that is known", () => {
  localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ ...DEFAULT_SETUP, lastTeam1Id: "Sunday XI" }));
  // Made in the last match's form: an older copy has only the other one.
  knows([team("Lions")]);
  const form = open();
  expect(form.sides).toEqual([undefined, undefined]);
  form.hears(team("Lions"), team("Sunday XI"));
  expect(form.sides).toEqual(["Sunday XI", undefined]);
});

it("is chosen for its own club, and not for another", () => {
  knows([team("Lions", { club_id: "c1" })]);
  expect(open({ clubId: "c1" }).sides[0]).toBe("Lions");
  expect(open({ clubId: "c2" }).sides[0]).toBeUndefined();
});

it("is chosen in somebody else's tournament, and left to who organises it, also when that is known later", () => {
  for (const [organiser, first] of [["somebody", "Lions"], ["me", undefined]] as const) {
    knows([team("Lions")]);
    entered = scope = undefined;
    const form = open({ tournamentId: "cup" });
    entered = new Set(["Lions", "Tigers"]);
    scope = { teams: [team("Lions"), team("Tigers", { created_by: "somebody" })], tournaments: [{ id: "cup", name: "Sunday Cup", created_by: organiser }], clubs: [] };
    form.again();
    expect(form.names[1]).toBe(first ? "Your team" : "First team");
    expect(form.sides).toEqual([first, undefined]);
  }
});

it("asks for the same match again after a lost answer, also when it is known only by then who scores it too", async () => {
  knows([team("Lions")]);
  const form = open();
  await form.makes(2, "Tigers");
  createMatch.mockRejectedValue(new Error("Network request failed"));
  await form.start();
  const scorers = (on: boolean) => ({ people: [{ id: "per", name: "Per Dal", on }], loading: false, chosen: on ? { scorerIds: ["per"], scorersOf: "m0" } : {} });
  also = scorers(true);
  form.again();
  await form.start();
  // Taken off, they are not to be in it: that is another one.
  also = scorers(false);
  form.again();
  await form.start();
  const [first, second, third] = createMatch.mock.calls as [object, string][];
  expect(second![0]).toMatchObject({ scorerIds: ["per"], scorersOf: "m0" });
  expect(second![1]).toBe(first![1]);
  expect(third![1]).not.toBe(first![1]);
});
