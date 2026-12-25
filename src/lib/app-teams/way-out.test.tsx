// @vitest-environment node
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { failReads, failWrites } from "~/lib/firebase/scoring/__fixtures__/failing";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { parts } from "../app-auction/__fixtures__/parts";

/**
 * The app's own page of a team over the server's own actions: what "⋯" offers
 * to whom, and what the page shows after it. Only the phone's parts are stood
 * in for, as in `correct-name.test.tsx`.
 */
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
const { useLayoutEffect, useState } = await import("react");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const { serverClientFor } = await import("~/lib/firebase/server-client");

let ds: MemoryDataSource;
let uid: string | null;
let line: "up" | "down";
/** Asked and not yet answered. */
let open = 0;
const said: string[] = [];
const client = () =>
  serverClientFor({ ds, db: null, getUser: async () => (uid ? ({ id: uid, email: null, phone: null, user_metadata: {} } as AppUser) : null) });
vi.doMock("~/lib/firebase/server", () => ({ createServerClient: async () => client() }));
vi.doMock("~/lib/firebase/client", () => ({ createClient: client }));
/** The server's own, over a line that can be down. */
const overTheLine = (actions: object) =>
  Object.fromEntries(Object.entries(actions).map(([name, does]) => [name, async (...sent: unknown[]) => {
    if (line === "down") throw new TypeError("Network request failed");
    open += 1;
    try {
      return await (does as (...sent: unknown[]) => unknown)(...sent);
    } finally {
      open -= 1;
    }
  }]));
vi.doMock("~/app/teams/actions", async () => overTheLine(await vi.importActual("~/app/teams/actions")));

interface Bar { headerRight?: () => ReactNode }
let sayOfBar: (said: Bar) => void;
/** The bar at the top. As on a phone, what a page said of it stays there when that part of the page is gone. */
function TopBar() {
  const [bar, setBar] = useState<Bar>({});
  useLayoutEffect(() => { sayOfBar = (said) => setBar((was) => ({ ...was, ...said })); }, []);
  return <header>{bar.headerRight?.()}</header>;
}
function Screen({ options }: { options: Bar }) {
  useLayoutEffect(() => sayOfBar(options));
  return null;
}
/** Where they were led. `alone`: the page was opened by a link, and nothing lies under it. */
const went: string[] = [];
let alone = false;

const APP = "../../../mobile";
const own: Record<string, unknown> = {
  toast: { success: (words: string) => void said.push(words), error: (words: string) => void said.push(words) },
  useAuth: () => ({ user: uid ? { id: uid } : null, loading: false }),
  useLocalSearchParams: () => ({ id: "t1", tab: "squad" }),
  useNavigation: () => ({ isFocused: () => true }),
  router: { canGoBack: () => !alone, back: () => void went.push("back"), replace: (path: string) => void went.push(path) },
  Stack: { Screen },
  CouldNotLoad: ({ what, onRetry }: { what: string; onRetry: () => void }) => <button type="button" data-testid="again" onClick={onRetry}>Could not load {what}</button>,
  callAction: () => async (id: string) => (await import("~/app/teams/team-viewer")).getTeamViewer(id),
  useUserManagedClubsQuery: () => ({ data: [] }),
  useToAnswer: () => ({ data: [] }),
  useMatchPages: () => ({ matches: [], all: true }),
  useSendLink: () => ({ sending: false, note: null }),
  useAddPlayers: () => ({ body: null }),
  usePull: () => undefined,
  TabbedPage: ({ head, children }: { head: ReactNode; children: ReactNode }) => <main>{head}{children}</main>,
  TeamHead: ({ team }: { team: { name: string } }) => <h1>{team.name}</h1>,
  Empty: ({ title, note }: { title: string; note?: string }) => <p>{title} {note}</p>,
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });
for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "choices", "field", "go", "list", "sheet", "states", "tabbed-page", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/call-action", "teams/add-players", "teams/merge-player", "teams/squad-picture", "ui/screen", "ui/states"].map((name) => `${APP}/src/${name}`),
  "@/bridge/env", "@/bridge/toast", "@/claims/answer", "@/claims/kept", "@/claims/on-pages", "@/claims/use-send-link", "@/clubs/match-list", "@/data/claims", "@/data/match-pages",
  "@/follow/follow-button", "@/invite/invited", "@/links/calendar", "@/reports/report-view", "@/search/items", "@/search/opened", "@/teams/team-head", "@/teams/team-record", "@/teams/team-stats",
  "~/app/clubs/club-teams", "~/lib/auth", "~/lib/hooks/useMatchQueries",
]) vi.doMock(file, () => all);
for (const file of ["data/list-query", "data/team", "data/use-act", "teams/name-form", "teams/squad", "teams/team", "teams/team-sheet", "ui/detail", "ui/load-state"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
for (const name of ["react", "zustand/esm/index.mjs"]) vi.doMock(`${APP}/node_modules/${name}`, () => vi.importActual(name.split("/")[0]!));
const { default: TeamPage } = (await import(`${APP}/src/app/teams/[id]` as string)) as { default: ComponentType };

beforeEach(() => {
  said.length = went.length = 0;
  alone = false;
  line = "up";
  const people = ["maker", "cap", "bat", "sec"];
  ds = new MemoryDataSource({
    users: people.map((id) => ({ id, full_name: `Player ${id}`, is_placeholder: false })),
    clubs: [{ id: "c1", name: "Harbour CC", owner_id: "sec" }],
    teams: [{ id: "t1", name: "Lions", created_by: "maker", captain_id: "cap", club_id: "c1" }],
    team_players: people.map((id) => ({ id: `p-${id}`, team_id: "t1", user_id: id, role_in_team: id === "cap" ? "captain" : null })),
  });
});
afterEach(cleanup);

let queries: InstanceType<typeof QueryClient>;
/** Does it, and waits until nothing is asked or sent any more: twice in a row, as an answer is shown a moment after it came. */
const then = async <T,>(work: () => T): Promise<T> => {
  const made = await act(async () => work());
  for (let quiet = 0; quiet < 2; quiet = open || queries.isFetching() ? 0 : quiet + 1) await act(() => new Promise((go) => setTimeout(go, 5)));
  return made;
};
/** The page as somebody sees it, with fingers on it. */
async function look(who: string | null) {
  uid = who;
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = await then(() => render(<QueryClientProvider client={queries}><TopBar /><TeamPage /></QueryClientProvider>));
  const find = (id: string) => page.queryByTestId(id);
  const tap = (id: string) => then(() => fireEvent.click(find(id) ?? page.getByText(id)));
  return { find, tap, text: () => page.container.textContent, more: () => tap("More for this team") };
}

describe("leaving a team", () => {
  it("is asked first, and a captain who has gone runs it no more", async () => {
    const { find, tap, text, more } = await look("cap");
    expect(find("add-players")).not.toBeNull();
    await more();
    expect(find("Edit the team")).not.toBeNull();
    await tap("Leave the team");
    expect(text()).toContain("Leave Lions?");
    expect(text()).toContain("Your matches and figures stay. You will no longer run the team.");
    expect((await ds.getById("team_players", "p-cap"))).not.toBeNull();
    await tap("leave-team");
    expect(said).toEqual(["You left Lions"]);
    expect(find("sheet")).toBeNull();
    expect(await ds.getById("team_players", "p-cap")).toBeNull();
    // What only who runs it has is gone from the page, and so is the way out.
    expect(text()).toContain("3 players");
    expect(text()).not.toContain("Player cap");
    expect(find("add-players")).toBeNull();
    await more();
    expect(find("Edit the team")).toBeNull();
    expect(find("Leave the team")).toBeNull();
    expect(find("Share the team")).not.toBeNull();
  });

  it.each(["maker", "sec"])("leaves it to %s to run, who made it or runs its club", async (who) => {
    const { find, tap, text, more } = await look(who);
    await more();
    await tap("Leave the team");
    expect(text()).toContain("Your matches and figures stay. You still run the team.");
    await tap("leave-team");
    expect(said).toEqual(["You left Lions"]);
    expect(find("add-players")).not.toBeNull();
    await more();
    expect(find("Edit the team")).not.toBeNull();
    expect(find("Leave the team")).toBeNull();
  });

  it("says who can take them back, and waits for a signal", async () => {
    const { find, tap, text, more } = await look("bat");
    await more();
    await tap("Leave the team");
    expect(text()).toContain("Your matches and figures stay. Whoever runs the team can add you again.");
    line = "down";
    await tap("leave-team");
    expect(said).toEqual([NETWORK_ERROR_MESSAGE]);
    expect(find("leave-team")).not.toBeNull();
    line = "up";
    await tap("leave-team");
    expect(said[1]).toBe("You left Lions");
    expect(await ds.getById("team_players", "p-bat")).toBeNull();
  });

  it("is there for nobody else, and staying changes nothing", async () => {
    const { find, tap, more } = await look("bat");
    await more();
    await tap("Leave the team");
    await tap("Stay");
    expect(find("sheet")).toBeNull();
    expect(await ds.getById("team_players", "p-bat")).not.toBeNull();
    for (const who of ["visitor", null]) {
      cleanup();
      const other = await look(who);
      await other.more();
      expect(other.find("Share the team")).not.toBeNull();
      expect(other.find("Leave the team")).toBeNull();
    }
  });
});

describe("deleting a team", () => {
  const PLAYED = "It is in 2 matches. A team that has played stays.";
  const match = (id: string, status: string) => ({ id, status, team1_id: "t1", team2_id: "t2" });
  /** Said a moment later, once its page has slid away: until then the page sends nothing else. */
  const isSaid = () => vi.waitFor(() => expect(said.at(-1)).toBe("Lions is deleted"), 2000);

  it.each(["maker", "sec"])("is asked once nothing needs it, by %s who made it or runs its club, and leads away from its page", async (who) => {
    const { find, tap, text, more } = await look(who);
    await more();
    await tap("Delete the team");
    expect(text()).toContain("This removes Lions with its squad and its photo, and players without an account who are in no other team and in no match. It cannot be undone.");
    await tap("Keep it");
    expect(find("sheet")).toBeNull();
    expect(ds.all("teams")).toHaveLength(1);
    await more();
    await tap("Delete the team");
    await tap("delete-team");
    expect(ds.all("teams")).toEqual([]);
    expect(ds.all("team_players")).toEqual([]);
    expect(find("sheet")).toBeNull();
    expect(went).toEqual(["back"]);
    // Not read again before the page has slid away: it would say that there is no such team.
    expect(text()).toContain("Lions");
    await isSaid();
  });

  it("leads to its club when the page was opened by a link", async () => {
    alone = true;
    const { tap, more } = await look("maker");
    await more();
    await tap("Delete the team");
    await tap("delete-team");
    expect(went).toEqual(["/clubs/c1"]);
    await isSaid();
  });

  it("says what needs it before anything is asked, each time anew", async () => {
    await ds.insert("matches", [match("m1", "completed"), match("m2", "scheduled")]);
    const { find, tap, text, more } = await look("maker");
    await more();
    await tap("Delete the team");
    expect(text()).toContain(PLAYED);
    expect(find("delete-team")).toBeNull();
    await tap("Back");
    for (const id of ["m1", "m2"]) await ds.delete("matches", id);
    await tap("Delete the team");
    expect(find("delete-team")).not.toBeNull();
    // Made on another phone while they thought about it.
    await ds.insert("matches", [match("m1", "live"), match("m2", "scheduled")]);
    await tap("delete-team");
    expect(said).toEqual([PLAYED]);
    expect(went).toEqual([]);
    expect(ds.all("teams")).toHaveLength(1);
  });

  it("waits for a signal, and finishes what stopped half way", async () => {
    const { find, tap, text, more } = await look("maker");
    await more();
    line = "down";
    await tap("Delete the team");
    expect(text()).toContain("Could not load its matches");
    expect(find("delete-team")).toBeNull();
    line = "up";
    failReads(ds, "matches");
    await tap("again");
    expect(find("delete-team")).toBeNull();
    await tap("again");
    line = "down";
    await tap("delete-team");
    expect(said).toEqual([NETWORK_ERROR_MESSAGE]);
    line = "up";
    failWrites(ds, "teams");
    await tap("delete-team");
    expect(said[1]).toContain("Delete it again to finish.");
    await tap("delete-team");
    expect(ds.all("teams")).toEqual([]);
    expect(went).toEqual(["back"]);
    await isSaid();
  });

  it("is there for nobody else: not for its captain", async () => {
    for (const who of ["cap", "bat", "visitor", null]) {
      const { find, more } = await look(who);
      await more();
      expect(find("Share the team")).not.toBeNull();
      expect(find("Delete the team")).toBeNull();
      cleanup();
    }
  });

  it("leaves a page that lies open somewhere else without buttons that do nothing", async () => {
    const { find, text } = await look("cap");
    expect(find("More for this team")).not.toBeNull();
    await ds.delete("teams", "t1");
    await then(() => queries.invalidateQueries());
    expect(text()).toContain("This team does not exist It may have been removed.");
    expect(find("More for this team")).toBeNull();
  });
});
