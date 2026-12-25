// @vitest-environment node
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "~/lib/app-auction/__fixtures__/parts";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { searchFieldsOf } from "~/lib/firebase/derive.mjs";
import type { Match } from "~/lib/match-types";

/** `me` blocked `x`: every list and search of the phone app, drawn from one database. */

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

const state = { ds: new MemoryDataSource(), blocked: ["x"] };
let link: Record<string, string> = {};

const Matches = ({ matches }: { matches: Match[] }) => matches.map((m) => <p key={m.id}>{m.title}</p>);
const own: Record<string, unknown> = {
  MatchRows: Matches,
  MatchCard: ({ match }: { match: Match }) => <Matches matches={[match]} />,
  Tabs: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (value: string) => void }) => items.map((i) => <button key={i.value} type="button" data-testid={`Tab ${i.label}`} onClick={() => onChange(i.value)}>{i.label}</button>),
  Animated: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  useSwipe: () => ({}),
  useAuth: () => ({ user: { id: "me", user_metadata: { full_name: "Asha More" } }, loading: false }),
  useKeptFresh: () => ({ refresh: async () => undefined, now: new Date() }),
  useOpened: () => true,
  useIsFocused: () => true,
  usePull: () => undefined,
  useTabInsets: () => ({ top: 0, bottom: 0 }),
  useLocalSearchParams: () => link,
  useScrollToTop: () => undefined,
  useScoringNow: () => null,
  useKept: () => ({ runs: false }),
  useToAnswer: () => ({ data: [] }),
  useMyClaims: () => ({ query: {} }),
};
const page = new Proxy(own, {
  get: (of, name: string) => (name === "default" ? own.Animated : (of[name] ?? (parts as Record<string, unknown>)[name])),
  has: (_of, name) => name !== "then",
});

const APP = "../../../mobile";
for (const file of [
  ...["react-native", "react-native-gesture-handler", "react-native-reanimated", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "field", "go", "keyboard-room", "list", "screen", "states", "swipe", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["claims/kept", "claims/on-pages", "data/claims", "data/in-front", "home/first-steps", "home/new-version", "legal/rules-again", "matches/match-card", "matches/match-rows", "matches/not-loaded", "shortcuts/scoring-now"].map((name) => `@/${name}`),
  "~/lib/auth",
]) vi.doMock(file, () => page);
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const file of [
  "clubs/directory", ...["club", "list-query", "matches", "pages", "player", "search", "team", "tournament", "use-settled"].map((name) => `data/${name}`),
  "home/home-parts", "matches/list-parts", "matches/tab-lists", "search/items", "search/opened", "shortcuts/choose", "tournaments/list", "tournaments/page", "ui/load-state",
]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
vi.doMock("server-only", () => ({}));
const { serverClientFor } = await import("~/lib/firebase/server-client");
const clientOf = () => serverClientFor({ ds: state.ds, db: null, getUser: async () => null });
vi.doMock("~/lib/firebase/client", () => ({ createClient: clientOf, getFirebaseDb: () => ({}) }));
vi.doMock("~/app/blocked/actions", () => ({ getMyBlocks: async () => ({ data: state.blocked, error: null }) }));
vi.doMock("~/app/follows/actions", () => ({
  getFollowingFeed: async () => {
    const upcoming = state.ds.all("matches").filter((m) => m.id.startsWith("follow")).map((m) => ({ ...m, team1: m.team1_snapshot, team2: m.team2_snapshot }));
    return { data: { targets: ["team:f"], matchIds: [], teamIds: ["f"], tournamentIds: [], upcoming }, error: null };
  },
}));
vi.doMock("~/app/teams/actions", () => ({ getTeams: async () => ({ data: state.ds.all("teams").filter((t) => t.captain_id === "me"), error: null }) }));

// Not for the type checker: what they are made of is the app's, and has its own types there.
const PAGES = {
  home: () => import("../../../mobile/src/app/(tabs)/index" as string),
  matches: () => import("../../../mobile/src/app/(tabs)/matches" as string),
  clubs: () => import("../../../mobile/src/app/(tabs)/clubs" as string),
  tournaments: () => import("../../../mobile/src/app/(tabs)/tournaments" as string),
  players: () => import("../../../mobile/src/app/players/index" as string),
  teams: () => import("../../../mobile/src/app/teams/index" as string),
  search: () => import("../../../mobile/src/app/search" as string),
};

const open = async (name: keyof typeof PAGES, params: Record<string, string> = {}) => {
  link = params;
  const { default: Page } = (await PAGES[name]()) as { default: ComponentType };
  const drawn = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
  const settle = (ms = 50) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  await settle(150);
  const tap = async (words: string) => { fireEvent.click(drawn.getByTestId(words)); await settle(); };
  /** Types, and looks once the answer is there: `until` is in it. */
  const type = async (words: string, until: string) => {
    fireEvent.input(drawn.getByTestId("search"), { target: { value: words } });
    await settle(400);
    for (let n = 0; n < 40 && !drawn.container.textContent.includes(until); n++) await settle(100);
  };
  return { text: () => drawn.container.textContent, tap, type, close: drawn.unmount };
};

const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const row = (table: "users" | "teams" | "clubs" | "tournaments" | "matches", id: string, words: object, more: object = {}): Doc => ({ id, ...words, ...searchFieldsOf(table, words), ...more });
const team = (id: string) => ({ id, name: `Side ${id}`, short_name: null, logo_url: null });
/** A match of teams `a` and `b` that `by` made. */
const match = (id: string, title: string, status: string, days: number, by: string, a = "p", b = "q") =>
  row("matches", id, { title }, { status, scheduled_at: at(days), team1_id: a, team2_id: b, team1_snapshot: team(a), team2_snapshot: team(b), innings_summary: [], match_admins: [by], created_by: by });

beforeEach(() => {
  localStorage.clear();
  state.blocked = ["x"];
  state.ds = new MemoryDataSource({
    users: [row("users", "x", { full_name: "Harbour Blocked", username: "x" }), row("users", "y", { full_name: "Harbour Friend", username: "y" })],
    teams: [
      row("teams", "tx", { name: "Harbour Theirs" }, { created_by: "x" }),
      row("teams", "ty", { name: "Harbour Ours" }, { created_by: "y" }),
      row("teams", "mine", { name: "Harbour Mine" }, { created_by: "x", captain_id: "me" }),
    ],
    team_players: [{ id: "s1", team_id: "mine", user_id: "me" }],
    clubs: [
      row("clubs", "cx", { name: "Harbour Club X" }, { is_public: true, owner_id: "x" }),
      row("clubs", "cy", { name: "Harbour Club Y" }, { is_public: true, owner_id: "y" }),
    ],
    club_memberships: [],
    tournaments: [
      row("tournaments", "ux", { name: "Harbour Cup X" }, { created_by: "x", status: "upcoming", start_date: at(9).slice(0, 10) }),
      row("tournaments", "uy", { name: "Harbour Cup Y" }, { created_by: "y", status: "upcoming", start_date: at(9).slice(0, 10) }),
    ],
    matches: [
      match("live-x", "Harbour Live X", "live", 0, "x"),
      match("live-y", "Harbour Live Y", "live", 0, "y"),
      match("live-mine", "Harbour Live Mine", "live", 0, "x", "mine"),
      match("next-x", "Harbour Next X", "scheduled", 2, "x"),
      match("next-y", "Harbour Next Y", "scheduled", 2, "y"),
      match("next-mine", "Harbour Next Mine", "scheduled", 3, "x", "mine"),
      match("follow-x", "Harbour Follow X", "scheduled", 4, "x", "f"),
      match("follow-y", "Harbour Follow Y", "scheduled", 4, "y", "f"),
      match("over-x", "Harbour Over X", "completed", -1, "x"),
      match("over-y", "Harbour Over Y", "completed", -1, "y"),
      match("over-mine", "Harbour Over Mine", "completed", -2, "x", "mine"),
    ],
  });
});
/** What was made by `x`, and is not `me`'s all the same. */
const THEIRS = /Harbour (Blocked|Theirs|\w+ X)/;
const all = (...names: string[]) => names.map((n) => `Harbour ${n}`);

describe("the phone app of somebody who blocked a person", () => {
  it("leaves out what they made on Home, but not one's own matches", async () => {
    const home = await open("home");
    expect(home.text()).not.toMatch(THEIRS);
    for (const there of all("Live Y", "Live Mine", "Next Mine", "Follow Y", "Next Y", "Over Y")) expect(home.text()).toContain(there);
  });

  it("leaves it out of every tab of Matches, and of what is looked for there", async () => {
    const matches = await open("matches");
    for (const [tab, there] of [["All", all("Live Y", "Next Y", "Over Y")], ["Live", all("Live Y")], ["Next", all("Next Y")], ["Results", all("Over Y")], ["Mine", all("Live Mine", "Next Mine", "Over Mine")]] as const) {
      await matches.tap(`Tab ${tab}`);
      expect(matches.text()).not.toMatch(THEIRS);
      for (const title of there) expect(matches.text()).toContain(title);
    }
    await matches.type("harbour", "Harbour Over Y");
    expect(matches.text()).not.toMatch(THEIRS);
    expect(matches.text()).toContain("Harbour Over Y");
  });

  it.each([
    ["players", "Friend"],
    ["teams", "Ours"],
    ["clubs", "Club Y"],
    ["tournaments", "Cup Y"],
  ] as const)("leaves them out of the %s, and of what is looked for there", async (name, there) => {
    const list = await open(name);
    for (const words of ["", "harbour"]) {
      if (words) await list.type(words, `Harbour ${there}`);
      expect(list.text()).not.toMatch(THEIRS);
      expect(list.text()).toContain(`Harbour ${there}`);
    }
    if (name === "teams") expect(list.text()).toContain("Harbour Mine");
  });

  it("finds neither them nor what they made, nor offers what was opened before", async () => {
    state.blocked = [];
    const before = await open("search", { q: "harbour" });
    for (const title of ["Harbour Blocked", "Harbour Theirs", "Harbour Friend"]) await before.tap(title);
    before.close();
    state.blocked = ["x"];
    localStorage.removeItem("openscorer-blocks");
    const search = await open("search");
    expect(search.text()).toContain("Harbour Friend");
    expect(search.text()).not.toMatch(THEIRS);
    await search.type("harbour", "Harbour Friend");
    for (const there of all("Friend", "Ours", "Club Y", "Cup Y")) expect(search.text()).toContain(there);
    expect(search.text()).not.toMatch(THEIRS);
  });

  it("leaves nothing out for who blocked nobody", async () => {
    state.blocked = [];
    for (const [name, there] of [["home", "Live X"], ["matches", "Live X"], ["players", "Blocked"], ["teams", "Theirs"], ["clubs", "Club X"], ["tournaments", "Cup X"]] as const) {
      const list = await open(name);
      expect(list.text()).toContain(`Harbour ${there}`);
      list.close();
    }
  });
});
