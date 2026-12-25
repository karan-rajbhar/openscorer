// @vitest-environment node
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { MatchBefore, SetupTeam } from "~/app/matches/create/match-setup";

// As in `again.test.tsx`, but with the real lists: a page has what an earlier one read, and reads it again behind that.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, renderHook } = await import("@testing-library/react");

const APP = "../../../mobile";
/** What the server has, and whether it can be asked. */
const server = { teams: [] as SetupTeam[], error: null as string | null };
let signal = true;
vi.doMock("server-only", () => ({}));
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock("@/bridge/toast", () => ({ toast: { error: vi.fn() } }));
vi.doMock("@/bridge/use-online", () => ({ useOnline: () => signal }));
vi.doMock("@/claims/kept", () => ({ noteRuns: () => undefined }));
vi.doMock("@/data/one-request", () => ({ requestIds: () => ({ of: (request: string) => request, done: () => undefined }) }));
vi.doMock("@/data/use-making", () => ({ useGoOn: () => ({ made: false, goOn: () => undefined }) }));
vi.doMock("@/data/use-sending", () => ({ useSending: () => ({ busy: null, once: (_what: string, send: () => unknown) => send() }) }));
vi.doMock("~/app/matches/create/use-also-scoring", () => ({ useAlsoScoring: () => ({ people: [], loading: false, chosen: {} }) }));
vi.doMock("~/app/matches/mutations", () => ({ createMatch: vi.fn() }));
vi.doMock("~/app/teams/actions", () => ({
  createTeamQuick: async (name: string, short_name: string) => {
    server.teams = [...server.teams, team("b", name)];
    return { data: { id: "b", name, short_name, club_id: null }, error: null };
  },
}));
vi.doMock("~/app/tournaments/actions", () => ({ createTournamentTeam: vi.fn() }));
vi.doMock("~/lib/firebase/client", () => ({ createClient: () => ({}), getFirebaseDb: vi.fn() }));
vi.doMock("~/app/matches/create/wizard-data", () => ({
  // As the real one: what could not be read is answered, with nothing in it.
  fetchWizardBase: async () => {
    await new Promise((done) => setTimeout(done, 100));
    if (server.error === "broken") throw new Error("broken");
    return { teams: server.error ? [] : server.teams, tournaments: [], clubs: [], playerTeamIds: [], clubAdminIds: [], error: server.error };
  },
}));
interface Form {
  ready: boolean;
  trouble: Error | null;
  missing: string | null;
  sides: Record<1 | 2, SetupTeam | undefined>;
  makeTeam: (name: string) => Promise<SetupTeam | null>;
  retry: () => void;
}
const { useNewMatch } = (await import(`${APP}/src/new-match/use-new-match` as string)) as { useNewMatch: (uid: string, asked: object, before?: MatchBefore) => Form };

const team = (id: string, name: string): SetupTeam => ({ id, name, created_by: "me" });
const lions = team("a", "Lions");
const before = {
  id: "m0", match_format: "Custom", overs_per_innings: 1, wickets_per_innings: 10, balls_per_over: 6,
  team1_id: "a", team2_id: "b", team1_snapshot: { id: "a", name: "Lions" }, team2_snapshot: { id: "b", name: "Tigers" }, venue: null, club_id: null, club_side: null,
} as unknown as MatchBefore;

let queries: QueryClient;
/** The form, opened anew: for a match like any other, or for one again. */
const open = (match?: MatchBefore) =>
  renderHook(() => useNewMatch("me", {}, match), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={queries}>{children}</QueryClientProvider> });
const pass = (ms = 110) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** Who is in it. Null: it says nothing yet, and nothing can be started. */
const names = ({ result: { current: m } }: ReturnType<typeof open>) => (m.ready ? [m.sides[1]?.name, m.sides[2]?.name] : null);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  Object.assign(server, { teams: [lions], error: null });
  signal = true;
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  queries.clear();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

it("has an opponent that was made on the spot for the match before", async () => {
  const first = open();
  await pass();
  await act(async () => { await first.result.current.makeTeam("Tigers"); });
  first.unmount();
  // The list of before does not have it: nobody is told that it is not theirs.
  const form = open(before);
  expect(names(form)).toBeNull();
  await pass();
  expect(names(form)).toEqual(["Lions", "Tigers"]);
});

it("asks once more for one that was made on another phone a moment ago", async () => {
  const first = open();
  await pass();
  first.unmount();
  server.teams = [lions, team("b", "Tigers")];
  const form = open(before);
  expect(names(form)).toBeNull();
  await pass();
  expect(names(form)).toEqual(["Lions", "Tigers"]);
});

it("has both at once when the list of before knows them", async () => {
  server.teams = [lions, team("b", "Tigers")];
  const first = open();
  await pass();
  first.unmount();
  expect(names(open(before))).toEqual(["Lions", "Tigers"]);
});

it("leaves out one that is not theirs, once that is certain", async () => {
  const form = open(before);
  await pass();
  expect(names(form)).toEqual(["Lions", undefined]);
  expect(form.result.current.missing).toBe("Choose the opponent");
});

it("does not take a list that could not be read again for an answer, and tries again", async () => {
  const first = open();
  await pass();
  first.unmount();
  Object.assign(server, { teams: [lions, team("b", "Tigers")], error: "unavailable" });
  const form = open(before);
  expect(form.result.current.trouble).toBeNull();
  await pass();
  expect(names(form)).toBeNull();
  expect(form.result.current.trouble).toEqual(new Error("unavailable"));
  server.error = null;
  await pass(5_100);
  expect(names(form)).toEqual(["Lions", "Tigers"]);
  expect(form.result.current.trouble).toBeNull();
});

it("nor one that broke off", async () => {
  const first = open();
  await pass();
  first.unmount();
  Object.assign(server, { teams: [lions, team("b", "Tigers")], error: "broken" });
  const form = open(before);
  await pass();
  expect(names(form)).toBeNull();
  expect(form.result.current.trouble).toEqual(new Error("broken"));
  server.error = null;
  act(() => form.result.current.retry());
  await pass();
  expect(names(form)).toEqual(["Lions", "Tigers"]);
});

it("says that there is no signal, and goes on by itself with one", async () => {
  const first = open();
  await pass();
  first.unmount();
  server.teams = [lions, team("b", "Tigers")];
  signal = false;
  onlineManager.setOnline(false);
  const form = open(before);
  await pass(6_000);
  expect(names(form)).toBeNull();
  expect(form.result.current.trouble).toEqual(new Error("offline"));
  signal = true;
  act(() => onlineManager.setOnline(true));
  await pass();
  expect(names(form)).toEqual(["Lions", "Tigers"]);
});
