// @vitest-environment node
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { auctionOf, liveOf, poolOf, resultsOf } from "~/lib/auction/parse";
import { summarise } from "~/lib/auction/summary";
import { AUCTION_LIVE, AUCTION_POOL, AUCTION_RESULTS, AUCTIONS, AuctionError, type AuctionDoc, type AuctionRules, type LiveDoc, type PoolDoc, type PoolPlayer, type ResultsDoc } from "~/lib/auction/types";
import { setBlock } from "~/lib/blocks/store";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { playerMatches, similarNamePlayer, type FoundPlayer } from "~/lib/player-search";
import { parts, scrolled } from "./__fixtures__/parts";

// As in `run-page.test.tsx`: the page needs a document, and its imports must be stood in for before.
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");
const { finger } = await import("../app-ui/__fixtures__/finger");
vi.doMock("server-only", () => ({}));
const store = await import("~/lib/auction/store");

const APP = "../../../mobile";
const ID = "t1";
const ORG = "org";

/** What was said over the page, the last one last. */
const said: { kind: string; text: string; action?: { label: string; onClick: () => void } }[] = [];
const say = (kind: string) => (text: string, of?: { action?: { label: string; onClick: () => void } }) => void said.push({ kind, text: text.replace(/\u00a0/g, " "), action: of?.action });

interface SheetOf { open: boolean; title: string; note?: string; children: ReactNode; footer?: ReactNode; onClose: () => void; onBack?: () => void }
/** One that is mounted already open fades in on Android, and slides up otherwise. */
function Sheet({ open, title, note, children, footer, onClose, onBack }: SheetOf) {
  const [fades] = useState(open);
  return open ? <section data-testid="sheet" data-fades={fades}>{title} {note} {children} {footer}<button type="button" data-testid="close" onClick={onClose} /><button type="button" data-testid="phone-back" onClick={onBack ?? onClose} /></section> : null;
}

/** Where a tap led to, and what the page's address asks for beside it. */
const went: string[] = [];
let address: Record<string, string | undefined> = {};

const own: Record<string, unknown> = {
  router: { dismissTo: (to: string) => void went.push(to), setParams: (to: typeof address) => { address = { ...address, ...to }; } },
  useLocalSearchParams: () => address,
  useIsFocused: () => true,
  toast: Object.assign(say("plain"), { success: say("success"), error: say("error") }),
  Dock: ({ children }: { children: ReactNode }) => children,
  Sheet,
  Chip: ({ label }: { label: string }) => label,
  Empty: ({ title, note }: { title: string; note?: string }) => `${title} ${note ?? ""}`,
  SectionTitle: ({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) => <>{title} {action ? <button type="button" data-testid={action} onClick={onAction} /> : null}</>,
  CouldNotLoad: ({ what, onRetry }: { what: string; onRetry: () => void }) => <button type="button" data-testid="retry" onClick={onRetry}>{what}</button>,
  Tabs: ({ items, onChange }: { items: { value: string; label: string }[]; onChange: (value: string) => void }) => items.map((i) => <button type="button" key={i.value} onClick={() => onChange(i.value)}>{i.label}</button>),
  // An input of one line loses the line breaks.
  Field: ({ multiline, ...of }: { multiline?: boolean; testID?: string; value: string; onChangeText: (text: string) => void; error?: string }) =>
    multiline ? <label><textarea data-testid={of.testID} value={of.value} readOnly onInput={(e) => of.onChangeText(e.currentTarget.value)} />{of.error}</label> : createElement(parts.Field as ComponentType<object>, of),
  tournamentKey: (id: string) => ["matches", "tournament", id],
  read: async () => ({ club: { id: "c1", name: "River Club" } }),
  createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => null }) }) }) }),
  lookUpPlayers: (name: string) => hall.lookUp(name),
};
const all = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });

for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "choices", "dock", "field", "go", "keyboard-room", "list", "load-state", "press", "screen", "sheet", "states", "tabs", "text", "theme"].map((name) => `@/ui/${name}`),
  "@/bridge/toast", "@/data/pages", "@/data/tournament", "~/lib/auth", "~/lib/firebase/client", "~/lib/firebase/realtime", "~/lib/player-lookup",
]) vi.doMock(file, () => all);
for (const file of ["data/list-query", "data/one-request", "data/use-sending", "teams/found-players", "tournaments/send", "ui/to-top"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
vi.doMock("@/ui/load-state", () => vi.importActual(`${APP}/src/ui/load-state`));
// The app has its own copy of React: its pages are drawn by the one here. So is what holds its sending.
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => ({
  create: <S extends object>(init: () => S) => {
    let state = init();
    const ears = new Set<() => void>();
    const hear = (ear: () => void) => { ears.add(ear); return () => ears.delete(ear); };
    const use = (pick: (is: S) => unknown) => useSyncExternalStore(hear, () => pick(state));
    return Object.assign(use, { getState: () => state, setState: (change: Partial<S>) => { state = { ...state, ...change }; ears.forEach((ear) => ear()); } });
  },
}));

type Action = (...args: never[]) => Promise<unknown>;
/** The site's own store, its documents in memory. */
interface Hall {
  ds: MemoryDataSource;
  find: (name: string) => FoundPlayer[];
  docs: () => Promise<{ auction: AuctionDoc; pool: PoolDoc; results: ResultsDoc; live: LiveDoc | null }>;
  /** Every request that left the phone, in order. */
  sent: string[];
  /** What becomes of a request. `lost`: it never got there. `unheard`: it did, and its answer was lost. `late`: the documents are here before its answer. */
  trouble: (sent: string) => "lost" | "unheard" | "late" | undefined;
  answer: (sent: string, run: () => Promise<unknown>) => Promise<unknown>;
  lookUp: (name: string) => Promise<{ players: FoundPlayer[]; more: boolean }>;
  /** What the server has by now reaches the page. */
  tell: () => Promise<void>;
}
let hall: Hall;
vi.doMock("~/app/tournaments/auction-actions", () => {
  const { addPoolPlayers, createPoolPlayer, createPoolPlayers, mergePoolPlayer, placePlayer, poolCandidates, refreshPoolFigures, removePoolPlayer, unplacePlayer, updatePoolPlayer } = store;
  const over = <A extends unknown[]>(name: string, run: (...args: A) => Promise<unknown>) => (id: string, ...args: A) => hall.answer(`${name} ${JSON.stringify(args)}`, () => run(...args));
  return {
    addAuctionPlayers: over("add", (ids: string[]) => addPoolPlayers(hall.ds, ORG, ID, ids)),
    addNewAuctionPlayer: over("new", (name: string, request: string) => createPoolPlayer(hall.ds, ORG, ID, name, request)),
    addNewAuctionPlayers: over("names", (names: string[]) => createPoolPlayers(hall.ds, ORG, ID, names, async (name) => similarNamePlayer(name, hall.find(name))?.name ?? null)),
    getAuctionPoolCandidates: over("candidates", (of: Parameters<typeof poolCandidates>[3]) => poolCandidates(hall.ds, ORG, ID, of)),
    mergeAuctionPlayer: over("merge", (from: string, to: string) => mergePoolPlayer(hall.ds, ORG, ID, from, to)),
    placeAuctionPlayer: over("place", (player: string, team: string, price: number) => placePlayer(hall.ds, ORG, ID, player, team, price)),
    refreshAuctionFigures: over("figures", () => refreshPoolFigures(hall.ds, ORG, ID)),
    removeAuctionPlayer: over("remove", (player: string) => removePoolPlayer(hall.ds, ORG, ID, player)),
    unplaceAuctionPlayer: over("unplace", (player: string) => unplacePlayer(hall.ds, ORG, ID, player)),
    updateAuctionPlayer: over("update", (player: string, change: object) => updatePoolPlayer(hall.ds, ORG, ID, player, change)),
  } satisfies Record<string, Action>;
});
vi.doMock("~/app/tournaments/actions", () => ({}));

const { Players } = (await import("../../../mobile/src/auction/setup/players" as string)) as { Players: ComponentType<{ now: unknown }> };
const { useUnderWay } = (await import("../../../mobile/src/data/under-way" as string)) as { useUnderWay: { setState: (change: Record<string, string | undefined>) => void } };

const known = (id: string, full_name: string) => ({ id, full_name, username: null, avatar_url: null, is_placeholder: false, is_active: true });

async function server(rules: Partial<AuctionRules>, inside: string[], members: string[]): Promise<Hall> {
  const ds = new MemoryDataSource({
    users: [known(ORG, "Organiser"), known("asha", "Asha Rao"), known("amit", "Amit Jaiswal"), known("dev", "Dev Patel"), ...members.map((m) => known(m, `Member ${m}`))],
    tournaments: [{ id: ID, name: "Harvest Cup", created_by: ORG, club_id: "c1" }],
    club_memberships: members.map((m) => ({ id: `c1_${m}`, club_id: "c1", user_id: m, status: "active", user_snapshot: { full_name: `Member ${m}` } })),
    teams: [["ta", "Lions"], ["tb", "Tigers"]].map(([id, name]) => ({ id: id!, name, short_name: null, logo_url: null, primary_color: null, club_id: null, created_by: ORG, roster: [] })),
    team_players: [], player_career_stats: [], player_matches: [],
    tournament_registrations: ["ta", "tb"].map((team_id) => ({ id: `r ${team_id}`, tournament_id: ID, team_id, status: "confirmed" })),
  });
  await store.createAuction(ds, ORG, ID);
  await store.setTeams(ds, ORG, ID, ["ta", "tb"]);
  await store.saveRules(ds, ORG, ID, rules);
  if (inside.length) await store.addPoolPlayers(ds, ORG, ID, inside);
  const find = (name: string): FoundPlayer[] => ds.all("users").map((u) => ({ id: u.id, name: String(u.full_name) })).filter((p) => playerMatches(name, p) || similarNamePlayer(name, [p]) !== null);
  return {
    ds, find, sent: [],
    docs: async () => ({
      auction: auctionOf(await ds.getById(AUCTIONS, ID))!, pool: poolOf(await ds.getById(AUCTION_POOL, ID))!,
      results: resultsOf(await ds.getById(AUCTION_RESULTS, ID))!, live: liveOf(await ds.getById(AUCTION_LIVE, ID)),
    }),
    trouble: () => undefined,
    async answer(sent, run) {
      hall.sent.push(sent);
      const trouble = hall.trouble(sent);
      await new Promise((ok) => setTimeout(ok, 100));
      if (trouble === "lost") throw new Error("Network request failed");
      const answer = await run().then((data) => ({ data: data ?? true, error: null }), (err: unknown) => {
        if (err instanceof AuctionError) return { data: null, error: err.message };
        throw err;
      });
      setTimeout(() => void hall.tell(), 50);
      if (trouble === "unheard") throw new Error("Network request failed");
      if (trouble) await new Promise((ok) => setTimeout(ok, 300));
      return answer;
    },
    async lookUp(name) {
      await new Promise((ok) => setTimeout(ok, 50));
      if (hall.trouble(`look up ${name}`)) throw new Error("Network request failed");
      return { players: find(name), more: false };
    },
    tell: async () => undefined,
  };
}

/** The organiser's page of players on a phone. */
async function phone({ rules = {}, inside = ["asha", "amit"], members = [] }: { rules?: Partial<AuctionRules>; inside?: string[]; members?: string[] } = {}) {
  hall = await server({ purse: 10_000, base_price: 200, min_squad: 2, max_squad: 20, ...rules }, inside, members);
  let docs = await hall.docs();
  let told = () => undefined as void;
  const Page = () => {
    const { auction, pool, results, live } = useSyncExternalStore((ear) => { told = ear; return () => undefined; }, () => docs);
    const now = { there: "here", id: ID, auction, pool, results, live, sum: summarise(auction, pool, results, live), status: live?.status ?? auction.status, line: "good", offset: 0, mine: [], refresh: () => undefined, busy: null, notice: null, send: async () => false };
    return <Players now={now} />;
  };
  hall.tell = async () => { const next = await hall.docs(); act(() => { docs = next; told(); }); };
  const page = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
  const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 25) await act(() => vi.advanceTimersByTimeAsync(Math.min(25, left))); };
  const under = (id: string) => page.queryByTestId(id) ?? page.getByText(id);
  await pass(50);
  return {
    pass,
    /** A tap, and what comes of it. */
    tap: async (id: string, wait = 600) => { fireEvent.click(under(id)); await pass(wait); },
    type: async (id: string, value: string, wait = 600) => { fireEvent.input(page.getByTestId(id), { target: { value } }); await pass(wait); },
    value: (id: string) => (page.getByTestId(id) as HTMLInputElement | HTMLTextAreaElement).value,
    has: (id: string) => page.queryByTestId(id) !== null,
    /** Back, to another page. */
    leave: () => page.unmount(),
    rests: (id: string) => page.getByTestId(id).closest("[data-rest]") !== null,
    fades: () => page.getByTestId("sheet").dataset.fades === "true",
    says: (id: string) => page.queryByTestId(id)?.textContent?.replace(/\u00a0/g, " ").trim() ?? null,
    all: () => page.container.textContent!.replace(/\u00a0/g, " "),
    names: async () => (await hall.docs()).pool.players.map((p) => p.name),
    of: async (id: string): Promise<PoolPlayer | undefined> => (await hall.docs()).pool.players.find((p) => p.id === id),
    /** Somebody else does something, and the page hears of it. */
    other: async (what: () => Promise<unknown>) => { await what(); await hall.tell(); await pass(50); },
  };
}

const command = (type: "start" | "finish", rev: number) => store.runCommand(hall.ds, { uid: ORG, organiser: true }, ID, { type, id: `command-${type}`, rev });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T18:00:00Z"));
  said.length = 0;
  went.length = 0;
  address = {};
  localStorage.clear();
  // One that failed half way leaves nothing on its way for the next.
  useUnderWay.setState({ [`${ID} players`]: undefined });
});
afterEach(() => { vi.useRealTimers(); });

describe("the first players, by the large key alone", () => {
  it("are put in at once, and when they are in it leads back to what comes next", async () => {
    address = { add: "1" };
    const p = await phone({ inside: [] });
    expect(p.says("sheet")).toContain("Add players");
    expect(address.add).toBeUndefined();
    // Nobody is in: there is nothing to be done with.
    expect(p.has("adding-done")).toBe(false);
    await p.tap("way-paste");
    await p.type("names", "Ola Reed\nBala Iyer");
    await p.tap("check-names", 1_000);
    await p.tap("add-list", 1_000);
    expect(p.says("adding-done")).toBe("Done");
    // Whoever types the next name needs the room for who is found.
    await p.type("search", "Dev");
    expect(p.has("adding-done")).toBe(false);
    await p.type("search", "");
    await p.tap("adding-done");
    expect(p.has("sheet")).toBe(false);
    expect([p.says("add-players"), p.says("players-done")]).toEqual(["Add players", "Done"]);
    await p.tap("players-done");
    expect(went).toEqual(["/tournaments/t1/auction/run"]);
  });

  it("are all there is to do while nobody is in, and later comers while it runs", async () => {
    const p = await phone({ inside: [] });
    expect([p.has("sheet"), p.has("add-players"), p.has("players-done")]).toEqual([false, true, false]);
    await p.other(() => store.addPoolPlayers(hall.ds, ORG, ID, ["asha", "amit"]));
    expect(p.has("players-done")).toBe(true);
    await p.other(() => command("start", 0));
    expect([p.has("add-players"), p.has("players-done")]).toEqual([true, false]);
  });
});

describe("a list of names from a chat", () => {
  const LIST = "Players :-\n1. Asha Rao\n2. Dev Patel\n3) Amit\n4. Ola Reed";

  it("asks about who may be somebody, and only then puts them in", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", LIST);
    expect(p.says("check-names")).toBe("Check 4 names");
    await p.tap("check-names", 1_000);
    expect(p.says("sheet")).toContain("1 new · 2 to decide");
    expect(p.says("sheet")).toContain("Already in the auction: Asha Rao");

    await p.tap("decide");
    expect(p.says("sheet")).toContain('Who is "Dev Patel"? 1 of 2');
    await p.tap("Dev Patel", 0);
    expect(p.says("sheet")).toContain('Who is "Amit"? 2 of 2');
    // The second tap of a hasty finger, on what has just come under it.
    await p.tap("leave-out", 500);
    expect(p.says("sheet")).toContain('Who is "Amit"? 2 of 2');
    await p.tap("as-new");
    // Until now nobody was sent.
    expect(hall.sent.filter((s) => !s.startsWith("candidates"))).toEqual([]);
    expect(p.says("add-list")).toBe("Add 3 players");

    await p.tap("add-list", 2_000);
    expect(hall.sent.map((s) => s.split(" ")[0])).toEqual(["add", "names", "new"]);
    expect((await p.names()).sort()).toEqual(["Amit", "Amit Jaiswal", "Asha Rao", "Dev Patel", "Ola Reed"]);
    expect(said).toEqual([{ kind: "success", text: "3 players added", action: undefined }]);
    expect(p.says("sheet")).toContain("Added 3: Amit, Ola Reed, Dev Patel");
    // Back at the search, for the next one.
    expect(p.has("way-paste")).toBe(true);
  });

  it("is still there when the page was left by mistake", async () => {
    const left = await phone();
    await left.tap("add-players");
    await left.tap("way-paste");
    await left.type("names", LIST);
    left.leave();
    const p = await phone();
    await p.tap("add-players");
    expect(p.says("way-paste")).toContain("4 names are waiting there");
    await p.tap("way-paste");
    expect(p.value("names")).toBe(LIST);
  });

  it("holds up to 200 names", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", Array.from({ length: 201 }, (_, i) => `Player ${i}`).join("\n"));
    expect(p.says("sheet")).toContain("Paste up to 200 names at a time");
    await p.tap("check-names");
    expect(p.says("check-names")).toBe("Check 201 names");
  });

  it("says who was in the auction, and whose name stands there twice", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Asha Rao (C)\nOla Reed\nOla Reed - bowler\nBala Iyer");
    await p.tap("check-names", 1_000);
    expect(p.says("sheet")).toContain("Already in the auction: Asha Rao");
    expect(p.says("sheet")).toContain("Twice in your list, and added once: Ola Reed.");
    expect(p.says("add-list")).toBe("Add 2 players");
  });
});

describe("a list of names, once it has been looked up", () => {
  it("is there as a whole when the sheet was closed at one of its questions", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nOla Reed");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("close");
    await p.tap("add-players");
    await p.tap("way-paste");
    expect(p.says("sheet")).toContain("Who comes in? 1 new · 1 to decide");
  });

  it("is left step by step by the phone's own Back, and the sheet from its first step", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nOla Reed");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("phone-back");
    expect(p.says("sheet")).toContain("Who comes in? 1 new · 1 to decide");
    await p.tap("phone-back");
    expect(p.has("names")).toBe(true);
    await p.tap("phone-back");
    expect(p.has("way-paste")).toBe(true);
    await p.tap("phone-back");
    expect(p.has("sheet")).toBe(false);
  });

  it("offers whom the server knew and the list did not: they came to OpenScorer meanwhile", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Ola Reed\nBala Iyer");
    await p.tap("check-names", 1_000);
    await hall.ds.insert("users", [known("ola", "Ola Reed")]);
    await p.tap("add-list", 2_000);
    await p.tap("decide");
    expect(p.says("sheet")).toContain("Ola Reed is already on OpenScorer.");
    await p.tap("Ola Reed");
    await p.tap("add-list", 2_000);
    expect(await p.of("ola")).toBeDefined();
    expect((await p.names()).filter((n) => n === "Ola Reed")).toHaveLength(1);
  });

  it("pasted anew it is looked up anew: who was made from it and taken out is known by now", async () => {
    const p = await phone();
    const paste = async () => {
      await p.tap("add-players");
      await p.tap("way-paste");
      await p.type("names", "Ola Reed\nBala Iyer");
      await p.tap("check-names", 1_000);
    };
    await paste();
    await p.tap("add-list", 2_000);
    await p.tap("close");
    await p.other(async () => { const { pool } = await hall.docs(); await store.removePoolPlayer(hall.ds, ORG, ID, pool.players.find((of) => of.name === "Ola Reed")!.id); });
    await paste();
    expect(p.says("line-Ola Reed")).toContain("Is this Ola Reed?");
    await p.tap("decide");
    await p.tap("Ola Reed");
    await p.tap("add-list", 2_000);
    expect(hall.ds.all("users").filter((u) => u.full_name === "Ola Reed")).toHaveLength(1);
    expect(await p.names()).toContain("Ola Reed");
  });

  it("is not left, nor looked at again, by the second tap of a hasty finger", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nOla Reed");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    // After the last question "Change the list" stands where "Do not add" was.
    await p.tap("leave-out", 200);
    await p.tap("change-list");
    expect(p.says("add-list")).toBe("Add 1 player");
    // And "Add" where "Somebody else" was: nobody has seen the list yet.
    await p.tap("line-Dev Patel");
    await p.tap("as-new", 200);
    await p.tap("add-list");
    expect(hall.sent).toEqual([]);
    // And "Check" where "Change the list" was: all of it is looked up, so that would be the list again at once.
    await p.tap("change-list", 200);
    await p.tap("check-names");
    expect(p.has("names")).toBe(true);
  });
});

describe("a list of names on a weak line", () => {
  it("says how many are in when a later part fails, and goes on from there", async () => {
    const names = Array.from({ length: 30 }, (_, i) => `Player${String.fromCharCode(97 + i / 5)}${String.fromCharCode(97 + (i % 5) * 4)} Rao`);
    const p = await phone({ inside: [] });
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", names.join("\n"));
    await p.tap("check-names", 2_000);
    // The answers alone tell who is in: the documents may be late on such a line.
    hall.tell = async () => undefined;
    let parts_ = 0;
    hall.trouble = (sent) => (sent.startsWith("names") && ++parts_ === 2 ? "lost" : undefined);
    await p.tap("add-list", 3_000);
    expect(await p.names()).toHaveLength(25);
    expect(said.at(-1)!.kind).toBe("error");
    expect(p.says("sheet")).toContain("25 of 30 are in. Go on with the rest.");
    expect(p.says("add-list")).toBe("Add 5 players");
    await p.tap("add-list", 50);
    expect(p.says("add-list")).toBe("Adding 25 of 30");
    await p.pass(3_000);
    expect(await p.names()).toHaveLength(30);
    // The whole of it, once.
    expect(said.at(-1)).toMatchObject({ kind: "success", text: "30 players added" });
  });

  it("makes nobody twice when the server did it and its answer was lost", async () => {
    const p = await phone({ inside: [] });
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nOla Reed\nBala Iyer");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("as-new");
    hall.trouble = () => "unheard";
    await p.tap("add-list", 2_000);
    // The documents have brought the two: only the second Dev Patel is not known to be in.
    hall.trouble = () => undefined;
    for (let i = 0; i < 2 && p.has("add-list"); i += 1) await p.tap("add-list", 2_000);
    expect((await p.names()).sort()).toEqual(["Bala Iyer", "Dev Patel", "Ola Reed"]);
  });

  it("goes on from the names it has looked up, and keeps what was said when the list is changed", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Amit\nOla Reed");
    hall.trouble = (sent) => (sent.includes("Ola") ? "lost" : undefined);
    await p.tap("check-names", 1_000);
    expect(said.at(-1)!.kind).toBe("error");
    expect(p.value("names")).toBe("Amit\nOla Reed");
    const asked: string[] = [];
    hall.trouble = (sent) => { asked.push(sent); return undefined; };
    await p.tap("check-names", 1_000);
    expect(asked).toEqual(["look up Ola Reed"]);
    await p.tap("decide");
    await p.tap("as-new");
    await p.tap("change-list");
    await p.type("names", "Amit\nOla Reed\nBala Iyer");
    await p.tap("check-names", 1_000);
    expect(p.says("add-list")).toBe("Add 3 players");
    // Pulled down by mistake: it is all still there, and what was decided too.
    await p.tap("close");
    await p.tap("add-players");
    expect(p.says("way-paste")).toContain("3 names are waiting there");
    await p.tap("way-paste");
    expect(p.says("add-list")).toBe("Add 3 players");
    await p.tap("change-list");
    expect(p.value("names")).toContain("Bala Iyer");
  });
});

describe("a list of names, of which only some get through", () => {
  it("makes nobody twice of those who go in by themselves", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nAmit");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("as-new");
    await p.tap("as-new");
    // The first is in, and it was heard. The second is in too, and nobody heard of it.
    hall.trouble = (sent) => (sent.startsWith('new ["Amit"') ? "unheard" : undefined);
    await p.tap("add-list", 2_000);
    expect(p.says("add-list")).toBe("Add 1 player");
    hall.trouble = () => undefined;
    await p.tap("add-list", 2_000);
    expect((await p.names()).sort()).toEqual(["Amit", "Amit Jaiswal", "Asha Rao", "Dev Patel"]);
    expect(said.at(-1)).toMatchObject({ kind: "success", text: "2 players added" });
  });

  it("asks again for nobody who is in, or whom the server will not have", async () => {
    const p = await phone();
    await hall.ds.insert("users", [{ ...known("ivo", "Ivo Penn"), is_placeholder: true }]);
    await hall.ds.insert("teams", [{ id: "tx", name: "Panthers", created_by: "else", club_id: null, roster: [] }]);
    await hall.ds.insert("team_players", [{ id: "tx_ivo", team_id: "tx", user_id: "ivo" }]);
    await setBlock(hall.ds, "else", ORG, true);
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Dev Patel\nIvo Penn\nOla Reed");
    await p.tap("check-names", 1_000);
    await p.tap("decide");
    await p.tap("Dev Patel");
    await p.tap("Ivo Penn");
    hall.tell = async () => undefined;
    hall.trouble = (sent) => (sent.startsWith("names") ? "lost" : undefined);
    await p.tap("add-list", 2_000);
    expect(p.says("sheet")).toContain("1 of 3 are in. Go on with the rest.");
    expect(p.says("line-Ivo Penn")).toContain("This player cannot be added");
    expect(p.says("add-list")).toBe("Add 1 player");
  });

  it("speaks of a rest only while there is one", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.tap("way-paste");
    await p.type("names", "Ola Reed\nBala Iyer");
    await p.tap("check-names", 1_000);
    await hall.ds.insert("users", [known("ola", "Ola Reed")]);
    await p.tap("add-list", 2_000);
    expect(p.says("sheet")).toContain("1 of 2 are in. Go on with the rest.");
    await p.tap("decide");
    await p.tap("leave-out");
    expect(p.says("sheet")).toContain("1 player added");
    expect(p.says("sheet")).not.toContain("Go on");
  });
});

describe("everybody of the club", () => {
  it("is too many for one auction, and that is said before anybody goes in", async () => {
    const p = await phone({ inside: [], members: Array.from({ length: 401 }, (_, i) => `m${100 + i}`) });
    await p.tap("add-players");
    await p.tap("way-club");
    expect(p.says("sheet")).toContain("An auction holds up to 400 players: 1 too many.");
    await p.tap("add-many");
    expect(await p.names()).toEqual([]);
    await p.tap("pick-Member m100");
    expect(p.says("sheet")).not.toContain("too many");
  });

  it("goes in a hundred at a time, whoever is taken off stays out, and a failure is gone on from", async () => {
    const members = Array.from({ length: 151 }, (_, i) => `m${100 + i}`);
    const p = await phone({ members });
    await p.tap("add-players");
    await p.tap("way-club");
    expect(p.says("add-many")).toBe("Add 151 players");
    await p.tap("pick-Member m100");
    let adds = 0;
    hall.trouble = (sent) => (sent.startsWith("add") && ++adds === 2 ? "lost" : undefined);
    await p.tap("add-many", 2_000);
    expect(p.says("sheet")).toContain("100 of 150 are in. Go on with the rest.");
    expect(p.says("add-many")).toBe("Add 50 players");
    await p.tap("add-many", 2_000);
    expect(await p.names()).toHaveLength(152);
    expect(await p.of("m100")).toBeUndefined();
    expect(said.at(-1)).toMatchObject({ kind: "success", text: "150 players added" });
  });
});

describe("some of the club", () => {
  it("are found by a search, which says when there is nobody, and does not untick those it hides", async () => {
    const p = await phone({ members: Array.from({ length: 12 }, (_, i) => `m${i + 10}`) });
    await p.tap("add-players");
    await p.tap("way-club");
    expect(p.says("sheet")).toContain("Tap whoever stays out");
    await p.tap("Untick all");
    expect(p.says("sheet")).toContain("0 of 12");
    await p.type("search", "m11");
    expect([p.has("pick-Member m11"), p.has("pick-Member m12"), p.has("Tick all")]).toEqual([true, false, false]);
    await p.type("search", "Zoe");
    expect(p.says("sheet")).toContain("Nobody of this name");
    // Where there is nobody, nobody can stay out.
    await p.tap("back");
    await p.tap("way-Lions");
    expect(p.says("sheet")).toContain("Nobody to add");
    expect(p.says("sheet")).not.toContain("Tap whoever stays out");
  });
});

describe("whoever of the club stays out", () => {
  it("is no rest to go on with when only the answer to the others was lost", async () => {
    const p = await phone({ members: ["m1", "m2", "m3"] });
    await p.tap("add-players");
    await p.tap("way-club");
    await p.tap("pick-Member m3");
    hall.trouble = () => "unheard";
    await p.tap("add-many", 1_000);
    expect(p.says("sheet")).toContain("2 players added");
    expect(p.says("sheet")).not.toContain("Go on");
  });

  it("is still taken off when the sheet was pulled down by mistake, and is no longer once the others are in", async () => {
    const p = await phone({ members: ["m1", "m2", "m3"] });
    await p.tap("add-players");
    await p.tap("way-club");
    await p.tap("pick-Member m2");
    await p.tap("close");
    await p.tap("add-players");
    await p.tap("way-Lions");
    await p.tap("back");
    await p.tap("way-club");
    expect(p.says("add-many")).toBe("Add 2 players");
    await p.tap("add-many");
    await p.tap("way-club");
    expect(p.says("add-many")).toBe("Add 1 player");
  });

  it("is not chosen by the second tap of a hasty finger on the club itself", async () => {
    const p = await phone({ members: ["m1", "m2", "m3"] });
    await p.tap("add-players");
    await p.tap("way-club");
    await p.tap("back");
    // They were read a moment ago, so they are there at once.
    await p.tap("way-club", 200);
    await p.tap("pick-Member m2");
    expect(p.says("add-many")).toBe("Add 3 players");
    await p.tap("pick-Member m2");
    expect(p.says("add-many")).toBe("Add 2 players");
  });
});

describe("everybody of the club, with the sheet closed meanwhile", () => {
  it("is found on its way, and leads nobody away from what they do next", async () => {
    const p = await phone({ members: ["m1", "m2"] });
    await p.tap("add-players");
    await p.tap("way-club");
    await p.tap("add-many", 25);
    await p.tap("close", 0);
    await p.tap("add-players", 25);
    expect(p.says("add-many")).toBe("Adding 0 of 2");
    await p.tap("back", 0);
    await p.tap("way-paste");
    expect(await p.of("m2")).toBeDefined();
    expect(p.has("names")).toBe(true);
  });

  it("names who was left out, and why, when it is opened again", async () => {
    const p = await phone({ members: ["m1", "m2", "m3"] });
    // One without an account, whose team is led by somebody who has blocked the organiser.
    await hall.ds.update("users", "m2", { is_placeholder: true });
    await hall.ds.insert("teams", [{ id: "tx", name: "Panthers", created_by: "else", club_id: null, roster: [] }]);
    await hall.ds.insert("team_players", [{ id: "tx_m2", team_id: "tx", user_id: "m2" }]);
    await setBlock(hall.ds, "else", ORG, true);
    await p.tap("add-players");
    await p.tap("way-club");
    await p.tap("add-many", 50);
    await p.tap("close");
    expect(said).toMatchObject([{ kind: "success", text: "2 players added" }]);
    await p.tap("add-players");
    expect(p.says("sheet")).toContain("Not added: Member m2. This player cannot be added");
    // Tried once more, and still named once.
    await p.tap("way-club");
    await p.tap("add-many");
    expect(p.says("sheet")).toContain("Not added: Member m2. This player cannot be added");
    // Read by now.
    await p.tap("close");
    await p.tap("add-players");
    expect(p.says("sheet")).not.toMatch(/Not added|Added/);
  });
});

describe("somebody by name", () => {
  it("is not made twice: who may be them is asked about, and a second tap adds a second one", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.type("search", "Dev Patel", 25);
    // Not offered before it is known who has that name.
    expect(p.has("new-player")).toBe(false);
    await p.pass(600);
    await p.tap("new-player");
    expect(p.says("sheet")).toContain("Is this Dev Patel?");
    await p.tap("same-player");
    expect(await p.of("dev")).toBeDefined();
    expect(p.value("search")).toBe("");
    // Somebody in the auction is known by the first name.
    await p.type("search", "Amit");
    expect(p.says("Amit Jaiswal")).toContain("Already in the auction");
    await p.tap("new-player");
    expect(p.says("sheet")).toContain("Amit Jaiswal is in the auction already");
    await p.tap("other-player");
    expect((await p.names()).sort()).toEqual(["Amit", "Amit Jaiswal", "Asha Rao", "Dev Patel"]);
    expect(p.says("sheet")).toContain("Added 2: Amit, Dev Patel");
  });

  it("stays typed when nothing got through, and is one player however often it is sent", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.type("search", "Ola Reed");
    hall.trouble = (sent) => (sent.startsWith("new") ? "unheard" : undefined);
    await p.tap("new-player", 120);
    expect(p.value("search")).toBe("Ola Reed");
    expect(said.at(-1)!.kind).toBe("error");
    hall.trouble = () => undefined;
    await p.pass(500);
    // By now the document shows them.
    expect(p.says("Ola Reed")).toContain("Already in the auction");
    expect((await p.names()).filter((n) => n === "Ola Reed")).toHaveLength(1);
  });

  it("pasted with a phone number comes in without it, and is known without it", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.type("search", "Ola Reed +91 98765 43210");
    await p.tap("new-player");
    expect(await p.names()).toContain("Ola Reed");
    await p.type("search", "dev patel 98765-43210");
    await p.tap("new-player");
    expect(p.says("sheet")).toContain("Is this Dev Patel?");
    // By nothing but a number nobody is called.
    await p.type("search", "98765 43210");
    expect(p.says("sheet")).toContain('Nobody on OpenScorer is called "98765 43210"');
    expect(p.has("new-player")).toBe(false);
  });

  it("is a second one of that name once the first is there, though the answer to that was lost", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.type("search", "Ola Reed");
    hall.trouble = (sent) => (sent.startsWith("new") ? "unheard" : undefined);
    await p.tap("new-player", 800);
    hall.trouble = () => undefined;
    await p.tap("new-player");
    expect(p.says("sheet")).toContain("Ola Reed is in the auction already");
    await p.tap("other-player", 800);
    expect((await p.names()).filter((n) => n === "Ola Reed")).toHaveLength(2);
  });

  it("does not take what is typed for the next one while the first is on its way", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.type("search", "Dev Patel");
    await p.tap("Dev Patel", 25);
    await p.type("search", "Ola", 25);
    await p.pass(500);
    expect(p.value("search")).toBe("Ola");
    expect(p.says("sheet")).toContain("Added: Dev Patel");
  });
});

describe("somebody whose page is gone since they were found", () => {
  it("is not said to be in, by name or among many", async () => {
    const p = await phone({ members: ["m1", "m2"] });
    await p.tap("add-players");
    await p.type("search", "Dev Patel");
    await hall.ds.delete("users", "dev");
    await p.tap("Dev Patel");
    expect(said).toEqual([{ kind: "error", text: "Dev Patel cannot be added. Their page is no longer on OpenScorer", action: undefined }]);
    expect(p.says("sheet")).not.toContain("Added");
    await p.type("search", "");
    await p.tap("way-club");
    await hall.ds.delete("users", "m1");
    await p.tap("add-many");
    expect(p.says("sheet")).toContain("Added: Member m2");
    expect(p.says("sheet")).toContain("Not added: Member m1. Their page is no longer on OpenScorer");
  });
});

describe("the page of players", () => {
  const MARQUEE = { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 };

  it("is narrowed by a chip, and shows everybody again when nobody is in that one any more", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    expect(p.has("Marquee 1")).toBe(false);
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "asha", { category_id: "m" }));
    await p.tap("Marquee 1");
    expect([p.has("player-Asha Rao"), p.has("player-Amit Jaiswal")]).toEqual([true, false]);
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "asha", { category_id: null }));
    expect([p.has("player-Asha Rao"), p.has("player-Amit Jaiswal")]).toEqual([true, true]);
  });

  it("opens the next category with a finger, from its top and with the search as it was", async () => {
    const members = Array.from({ length: 9 }, (_, i) => `m${i + 1}`);
    const p = await phone({ inside: members, members, rules: { categories: [MARQUEE] } });
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "m9", { category_id: "m" }));
    await p.type("search", "Member");
    scrolled.length = 0;
    finger(-200);
    expect([p.has("player-Member m9"), p.has("player-Member m1"), p.value("search"), scrolled]).toEqual([true, false, "Member", [0]]);
    // The one after is of those in no category.
    finger(-200);
    expect([p.has("player-Member m9"), p.has("player-Member m1")]).toEqual([false, true]);
    // Whoever reads further down stays there while others change something.
    scrolled.length = 0;
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "m9", { category_id: null }));
    expect([p.has("player-Member m9"), scrolled]).toEqual([true, []]);
  });

  it("is searched by name, says when there is nobody, and does not lose the search with the ninth player", async () => {
    const members = Array.from({ length: 9 }, (_, i) => `m${i + 1}`);
    const p = await phone({ inside: members, members });
    await p.type("search", "m9");
    expect([p.has("player-Member m9"), p.has("player-Member m1")]).toEqual([true, false]);
    await p.other(() => store.removePoolPlayer(hall.ds, ORG, ID, "m1"));
    expect(p.has("search")).toBe(true);
    await p.type("search", "Zoe");
    expect(p.all()).toContain('Nobody here for "Zoe"');
  });

  it("reads their figures again, also while something else of the tournament is on its way", async () => {
    const p = await phone();
    useUnderWay.setState({ [ID]: "copy" });
    await p.tap("figures");
    useUnderWay.setState({ [ID]: undefined });
    expect(said).toEqual([{ kind: "success", text: "2 players up to date", action: undefined }]);
  });

  it("has its sheets slide up, the first time too", async () => {
    const p = await phone();
    await p.tap("add-players");
    expect(p.fades()).toBe(false);
    await p.tap("close");
    await p.tap("player-Asha Rao");
    expect(p.fades()).toBe(false);
  });

  it("puts nobody in once the auction is over, and says so to who was about to", async () => {
    const p = await phone();
    await p.tap("add-players");
    await p.other(async () => { await command("start", 0); await command("finish", 1); });
    expect(p.says("sheet")).toBeNull();
    expect(said.map((s) => s.text)).toEqual(["The auction is over. Nobody can be added any more"]);
    expect([p.has("add-players"), p.has("figures")]).toEqual([false, false]);
    await p.tap("player-Asha Rao");
    expect([p.has("edit-price"), p.has("edit-out"), p.has("edit-page")]).toEqual([false, false, true]);
  });
});

describe("one player", () => {
  const MARQUEE = { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 };

  it("is taken out by one tap, and Undo puts them back as they were", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    await p.tap("player-Asha Rao");
    await p.tap("choice-m");
    await p.tap("edit-price");
    await p.type("own-price", "700");
    await p.tap("save-price");
    expect(await p.of("asha")).toMatchObject({ category_id: "m", base_price: 700 });
    expect(p.says("sheet")).toBeNull();

    await p.tap("player-Asha Rao");
    await p.tap("edit-out");
    expect(await p.of("asha")).toBeUndefined();
    expect(said.at(-1)).toMatchObject({ text: "Asha Rao is out of the auction", action: { label: "Undo" } });
    act(() => said.at(-1)!.action!.onClick());
    await p.pass(600);
    expect(await p.of("asha")).toMatchObject({ category_id: "m", base_price: 700 });
    expect(said.at(-1)!.text).toBe("Asha Rao is back in the auction");
  });

  it("starts at an amount above 0, and says so", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-price");
    await p.type("own-price", "0");
    expect(p.says("sheet")).toContain("Enter a whole amount above 0");
    await p.tap("save-price");
    expect(hall.sent).toEqual([]);
    // The usual one, as before: there is nothing to send.
    await p.type("own-price", "");
    await p.tap("save-price");
    expect([p.says("sheet"), hall.sent]).toEqual([null, []]);
  });

  it("starts at no more than a team has to spend", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-price");
    await p.type("own-price", "10001");
    expect(p.says("sheet")).toContain("Nobody could bid: a team has 10,000 pts to spend");
    await p.tap("save-price");
    expect(hall.sent).toEqual([]);
    await p.type("own-price", "10000");
    await p.tap("save-price");
    expect(await p.of("asha")).toMatchObject({ base_price: 10_000 });
  });

  it("keeps the category that was tapped in sight, and goes back to the old one when it is refused", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    await p.tap("player-Asha Rao");
    hall.trouble = () => "lost";
    await p.tap("choice-m", 25);
    // Its price is that of the category at once, and until that is through no other one can be tapped.
    expect(p.says("edit-price")).toContain("900 pts, as all in Marquee");
    expect(p.rests("choice-m")).toBe(true);
    await p.pass(600);
    expect(p.rests("choice-m")).toBe(false);
    expect(said.at(-1)!.kind).toBe("error");
    expect(p.says("edit-price")).toContain("200 pts, the usual one");
  });

  it("stays in a category that is tapped once more, and follows another organiser out of it", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    await p.tap("player-Asha Rao");
    await p.tap("choice-m");
    await p.tap("choice-m");
    expect(hall.sent).toEqual(['update ["asha",{"category_id":"m"}]']);
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "asha", { category_id: null }));
    expect(p.says("edit-price")).toContain("200 pts, the usual one");
  });
});

describe("one player, taken out by mistake", () => {
  const MARQUEE = { id: "m", name: "Marquee", base_price: 900, max_per_team: 1 };

  it("comes back by Undo also while something else is on its way", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    await p.tap("player-Asha Rao");
    await p.tap("edit-out");
    const undo = said.at(-1)!.action!;
    await p.tap("player-Amit Jaiswal");
    hall.trouble = (sent) => (sent.startsWith("update") ? "late" : undefined);
    await p.tap("choice-m", 25);
    act(() => undo.onClick());
    await p.pass(1_000);
    expect(await p.of("asha")).toBeDefined();
    expect(await p.of("amit")).toMatchObject({ category_id: "m" });
  });

  it("can be put back once there is a line again: Undo that got lost is offered once more", async () => {
    const p = await phone({ rules: { categories: [MARQUEE] } });
    await p.other(() => store.updatePoolPlayer(hall.ds, ORG, ID, "asha", { category_id: "m", base_price: 700 }));
    await p.tap("player-Asha Rao");
    await p.tap("edit-out");
    const undo = async () => { act(() => said.at(-1)!.action!.onClick()); await p.pass(600); };
    hall.trouble = () => "lost";
    await undo();
    expect(said.at(-1)).toMatchObject({ kind: "error", text: "Could not reach the server. Try again.", action: { label: "Undo" } });
    // They are in by now, and what they had is not.
    hall.trouble = (sent) => (sent.startsWith("update") ? "lost" : undefined);
    await undo();
    expect(said.at(-1)!.text).toContain("Asha Rao is back, but without the category and price they had.");
    hall.trouble = () => undefined;
    await undo();
    expect(await p.of("asha")).toMatchObject({ category_id: "m", base_price: 700 });
    expect(said.at(-1)).toMatchObject({ kind: "success", text: "Asha Rao is back in the auction" });
  });

  it("is not offered Undo again when the server will not have it", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-out");
    await p.other(async () => { await command("start", 0); await command("finish", 1); });
    act(() => said.at(-1)!.action!.onClick());
    await p.pass(600);
    expect(said.at(-1)).toEqual({ kind: "error", text: "The auction has finished", action: undefined });
  });
});

describe("one player, while something else happens", () => {
  it("whom somebody else takes out meanwhile is no longer asked about, and it says so", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-price");
    await p.other(() => store.removePoolPlayer(hall.ds, ORG, ID, "asha"));
    expect(p.says("sheet")).toBeNull();
    expect(said).toEqual([{ kind: "plain", text: "Asha Rao is no longer in the auction", action: undefined }]);
    // The next one begins at the beginning.
    await p.tap("player-Amit Jaiswal");
    expect(p.has("edit-price")).toBe(true);
  });

  it("goes once, and it is said once, also when the page knows before the answer is here", async () => {
    const p = await phone();
    hall.trouble = () => "late";
    await p.tap("player-Asha Rao");
    await p.tap("edit-out", 200);
    // Gone from the page, and still on its way: nobody else has taken them out.
    expect([p.has("player-Asha Rao"), p.says("sheet"), said.length]).toEqual([false, null, 0]);
    await p.pass(600);
    expect(said.map((s) => s.text)).toEqual(["Asha Rao is out of the auction"]);
    // Placed by now, and that is no reason against placing them.
    await p.tap("player-Amit Jaiswal");
    await p.tap("edit-place");
    await p.tap("to-Lions");
    await p.type("place-price", "9800", 0);
    await p.tap("do-place", 200);
    expect(p.says("do-place")).toBe("Placing");
    expect(p.says("sheet")).not.toMatch(/must keep enough|already|that much left/);
    await p.pass(600);
    expect(p.says("sheet")).toBeNull();
  });

  it("a late answer about them closes nobody else", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-price");
    await p.type("own-price", "700");
    await p.tap("save-price", 25);
    // Closed by its X, and somebody else opened before the answer is there.
    await p.tap("close", 0);
    await p.tap("player-Amit Jaiswal", 25);
    await p.pass(600);
    expect(said.at(-1)!.text).toBe("Asha Rao starts at 700 pts");
    expect(p.says("sheet")).toContain("Amit Jaiswal");
  });

  it("is not placed any more once the auction has started", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-place");
    await p.other(() => store.runCommand(hall.ds, { uid: ORG, organiser: true }, ID, { type: "start", id: "start-1", rev: 0 }));
    expect(p.has("to-Lions")).toBe(false);
    expect([p.has("edit-place"), p.has("edit-price"), p.has("edit-out")]).toEqual([false, true, true]);
  });
});

describe("one the auction made", () => {
  it("is asked about once before they go", async () => {
    const p = await phone();
    await p.other(() => store.createPoolPlayer(hall.ds, ORG, ID, "Ola Reed", "request-1"));
    await p.tap("player-Ola Reed");
    await p.tap("edit-out");
    expect(await p.names()).toContain("Ola Reed");
    await p.tap("do-out");
    expect(await p.names()).not.toContain("Ola Reed");
    expect(said).toEqual([{ kind: "success", text: "Ola Reed is out of the auction", action: undefined }]);
  });

  it("turns out to be somebody who is there already", async () => {
    const p = await phone();
    await p.other(() => store.createPoolPlayer(hall.ds, ORG, ID, "Dev Patell", "request-1"));
    await p.tap("player-Dev Patell");
    await p.tap("edit-merge");
    // They themselves are nobody to choose.
    expect(p.has("Dev Patell")).toBe(false);
    await p.tap("Dev Patel");
    expect(p.says("sheet")).toContain("Dev Patel takes the place of Dev Patell in the auction");
    // The page knows before the answer is here: it is said once.
    hall.trouble = () => "late";
    await p.tap("do-merge");
    expect((await p.names()).sort()).toEqual(["Amit Jaiswal", "Asha Rao", "Dev Patel"]);
    expect(said).toEqual([{ kind: "success", text: "Dev Patell is Dev Patel from now on", action: undefined }]);
  });
});

describe("one the auction made, under a hasty finger", () => {
  it("is not put together with anybody, nor taken out, by the second tap of the same finger", async () => {
    const p = await phone();
    await p.other(() => store.createPoolPlayer(hall.ds, ORG, ID, "Dev Patell", "request-1"));
    await p.tap("player-Dev Patell");
    await p.tap("edit-merge");
    await p.tap("Dev Patel", 200);
    await p.tap("do-merge");
    await p.tap("close");
    await p.tap("player-Dev Patell");
    await p.tap("edit-out", 200);
    await p.tap("do-out");
    expect(hall.sent).toEqual([]);
    await p.tap("do-out");
    expect(await p.names()).not.toContain("Dev Patell");
  });
});

describe("a captain", () => {
  it("is placed in a team before the start, and comes out of it again with one tap and one back", async () => {
    const p = await phone();
    await p.tap("player-Asha Rao");
    await p.tap("edit-place");
    await p.tap("to-Lions");
    await p.type("place-price", "9900");
    // The team keeps enough for the one player it still has to buy.
    expect(p.says("sheet")).toContain("must keep enough");
    await p.type("place-price", "500");
    expect(p.says("do-place")).toBe("Place them for 500 pts");
    await p.tap("do-place");
    expect((await hall.docs()).results.sales).toMatchObject([{ player_id: "asha", team_id: "ta", price: 500 }]);
    await p.tap("player-Asha Rao");
    expect(p.has("edit-out")).toBe(false);
    await p.tap("edit-unplace");
    expect((await hall.docs()).results.sales).toEqual([]);
    act(() => said.at(-1)!.action!.onClick());
    await p.pass(600);
    expect((await hall.docs()).results.sales).toMatchObject([{ player_id: "asha", team_id: "ta", price: 500 }]);
  });
});
