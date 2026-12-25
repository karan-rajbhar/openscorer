import { useEffect, type ComponentType, type ReactNode, type Ref } from "react";
import { vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import type { RulesChange } from "~/lib/auction/rules";
import { AUCTION_LIVE, AUCTION_POOL, AUCTION_RESULTS, AUCTIONS, AuctionError, type AuctionAction, type AuctionTeam } from "~/lib/auction/types";
import type { Doc } from "~/lib/firebase/datasource";
import { feels, parts } from "./parts";

/**
 * The pages where an auction is set up, on a phone in the organiser's hand:
 * the pages themselves and what they send with, over the server's own store.
 * For a test in node's environment, as `run-page.test.tsx` has it.
 */

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

/** What was said in a toast, or to who cannot see the page, and where a tap led to. */
export const heard = { toasts: [] as string[], spoken: [] as string[], went: [] as string[], back: undefined as (() => void) | undefined };
let tapped = "";
/** What was read of the tournament: the teams `of` it (else those of the auction's store), and how that stands. `reads`: how often it was read again. */
export const tournament = { of: null as string[] | null, page: {} as Record<string, unknown>, reads: 0 };
/** The page's own address, as the phone has it. */
let params: Record<string, string> = {};
/** Whether the way back asks first. */
export const guard = { held: false };

interface Of {
  children?: ReactNode;
  testID?: string;
  title?: string;
  note?: string | null;
  label?: string;
  end?: ReactNode;
  action?: string;
  problem?: string | null;
  on?: boolean;
  chosen?: boolean;
  changed?: boolean;
  disabled?: boolean;
  open?: boolean;
  footer?: ReactNode;
  onClose?: () => void;
  onPress?: () => void;
  onToggle?: () => void;
  onAction?: () => void;
}

const PlainField = (parts as Record<string, ComponentType<Of>>).Field!;

/** The Bears are in no auction yet. */
const NAMES: Record<string, string> = { lions: "Lions", tigers: "Tigers", bears: "Bears" };
/** The tournament's. */
const TEAMS = ["lions", "tigers"];

/** What only these pages are made of, and a row that is there to be read alone. */
const OWN: Record<string, unknown> = {
  // Its end may hold keys of its own.
  Row: ({ title, note, noteLines = 2, end, testID = title, chosen, disabled, onPress }: Of & { noteLines?: number }) => (
    <div data-testid={`row-${testID}`} data-lines={noteLines}>
      {onPress ? <button type="button" data-testid={testID} aria-pressed={chosen} disabled={disabled} onClick={onPress}>{title} {note}</button> : <p data-testid={testID}>{title} {note}</p>}
      {end}
    </div>
  ),
  SwitchRow: ({ title, note, testID = title, on, onToggle }: Of) => <button type="button" role="switch" data-testid={testID} aria-checked={on} onClick={onToggle}>{title} {note} {on ? "On" : "Off"}</button>,
  Tiles: ({ items, value, onChange }: { items: { value: string; label: string }[]; value: string | null; onChange: (value: string) => void }) =>
    items.map((i) => <button key={i.value} type="button" data-testid={`tile-${i.value}`} aria-pressed={i.value === value} onClick={() => onChange(i.value)}>{i.label}</button>),
  // The name a screen reader says: its own, else the one over it.
  Field: ({ accessibilityLabel, ref, onSubmitEditing, ...of }: Of & { accessibilityLabel?: string; ref?: Ref<HTMLDivElement>; onSubmitEditing?: () => void }) => (
    <div ref={ref} tabIndex={-1} data-testid={`name-${of.testID}`} title={accessibilityLabel ?? of.label}>
      <PlainField {...of} />
      <button type="button" data-testid={`enter-${of.testID}`} onClick={onSubmitEditing} />
    </div>
  ),
  Sheet: ({ open, title, note, children, footer, onClose }: Of) => (open ? <section data-testid="sheet">{title} {note} {children} {footer} <button type="button" data-testid="close-sheet" onClick={onClose} /></section> : null),
  Dock: ({ problem, children }: Of) => <footer>{problem} {children}</footer>,
  Empty: ({ title, note, action, onAction }: Of) => <div>{title} {note} <button type="button" data-testid={action} onClick={onAction}>{action}</button></div>,
  SectionTitle: ({ title, action, onAction }: Of) => <h2>{title} {action ? <button type="button" data-testid={`${action}: ${title}`} onClick={onAction}>{action}</button> : null}</h2>,
  LeaveGuard: ({ changed = false }: Of) => { useEffect(() => { guard.held = changed; return () => { guard.held = false; }; }, [changed]); return null; },
  AccessibilityInfo: { announceForAccessibility: (words: string) => void heard.spoken.push(words) },
  toast: Object.fromEntries(["success", "error", "message"].map((kind) => [kind, (words: string, of?: { action?: { onClick: () => void } }) => { heard.toasts.push(words); heard.back = of?.action?.onClick; }])),
  tappedTwice: (what: string) => what === tapped || void (tapped = what),
  router: Object.fromEntries(["back", "push", "replace", "dismissTo"].map((way) => [way, (to?: string) => void heard.went.push(to ?? way)])),
  go: (path: string) => void heard.went.push(path),
  useBackOnce: (saved: boolean) => useEffect(() => { if (saved) heard.went.push("back"); }, [saved]),
  useLocalSearchParams: () => params,
  useIsFocused: () => true,
  useNavigation: () => ({ isFocused: () => true }),
  useQueryClient: () => ({ setQueryData: () => undefined }),
  useTournamentPage: () => ({
    data: tournament.page.isError ? undefined : { entries: (tournament.of ?? TEAMS).map((id) => ({ id: `r-${id}`, team_id: id, status: "confirmed", team: { id, name: NAMES[id] } })) },
    isSuccess: !tournament.page.isError, isFetchedAfterMount: false, isFetching: false, refetch: async () => { tournament.reads += 1; }, ...tournament.page,
  }),
  useTextScale: () => 1,
  ON_DRAG: "on-drag",
};
const pieces = new Proxy(OWN, {
  get: (of, name) => (typeof name === "string" && name in of ? of[name] : (parts as Record<string | symbol, unknown>)[name]),
  has: (_of, name) => typeof name === "string" && name !== "then",
});

/** The listeners to the auction's documents, by their table. */
const ears = new Map<string, { next: (doc: unknown) => void; status?: (said: string) => void }>();

const APP = "../../../../mobile";
for (const file of [
  ...["react-native", "react-native-safe-area-context", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "choices", "dock", "field", "figures", "go", "keyboard-room", "leave-guard", "list", "load-state", "press", "pull-down", "screen", "sheet", "states", "switch", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["bridge/haptics", "bridge/toast", "data/in-front", "data/list-query", "data/matches", "data/tournament", "files/app-files", "files/file-list", "matches/score-picture", "scoring/ball-sheets", "scoring/board-motion", "share/picture-view"].map((name) => `@/${name}`),
  `${APP}/src/data/tournament`, `${APP}/src/auction/server-clock`, "@tanstack/react-query",
  "~/lib/auth", "~/lib/firebase/client", "~/lib/hooks/useKeepConnectionWarm", "~/lib/hooks/useWakeLock",
]) vi.doMock(file, () => pieces);
// The app has its own copies of these: its pages are drawn by the ones here.
vi.doMock(`${APP}/node_modules/react`, () => vi.importActual("react"));
vi.doMock(`${APP}/node_modules/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const file of ["scoring/stepper", "tournaments/send", "data/use-sending", "auction/when-there", "auction/organisers", "auction/run", ...["page", "words", "rules", "categories", "category", "category-players"].map((name) => `auction/setup/${name}`)]) {
  vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
}
vi.doMock(`${APP}/src/matches/line`, () => ({ lineDown: () => false, watchLine: () => () => undefined, cameThrough: () => undefined }));
vi.doMock("~/lib/firebase/realtime", () => ({
  watchDoc: (_db: unknown, table: string, _id: string, ear: { next: (doc: unknown) => void }) => { ears.set(table, ear); return () => ears.delete(table); },
}));
vi.doMock("server-only", () => ({}));

const { MemoryDataSource } = await import("~/lib/firebase/datasource");
const store = await import("~/lib/auction/store");

/** What a phone sends goes as JSON: what is no number arrives as null. */
const wire = <V,>(value: V): V => JSON.parse(JSON.stringify(value)) as V;
/** The line to the server, and how long an answer and the news of a change take on it. `lost`: the server does it, and its answer never comes. */
export const net = { down: false, lost: false, answer: 150, news: 150 };

let ds: InstanceType<typeof MemoryDataSource>;
/** The tournament whose auction it is. */
let cup = "t1";
/** Every change that left the phone, in order. */
export const sent: unknown[] = [];

/** The documents as they are by now reach the page. */
const hear = async () => {
  const docs = await Promise.all([AUCTIONS, AUCTION_POOL, AUCTION_RESULTS, AUCTION_LIVE].map(async (table) => [table, await ds.getById(table, cup)] as const));
  act(() => { for (const [table, doc] of docs) ears.get(table)?.next(doc); });
};
const later = <Done,>(work: () => Promise<Done>) =>
  new Promise<{ data: Done | null; error: string | null }>((ok, fail) => setTimeout(async () => {
    if (net.down) return fail(new TypeError("Failed to fetch"));
    let answer: { data: Done | null; error: string | null };
    try {
      answer = { data: await work(), error: null };
    } catch (err) {
      answer = { data: null, error: err instanceof AuctionError ? err.message : `Something went wrong: ${String(err)}` };
    }
    setTimeout(() => void hear(), net.news);
    const { lost } = net;
    setTimeout(() => (lost ? fail(new TypeError("Failed to fetch")) : ok(answer)), net.answer);
  }, 0));
vi.doMock("~/app/tournaments/auction-actions", () => ({
  removeAuction: (id: string) => { sent.push("remove"); return later(async () => { await store.discardAuction(ds, "org", id); return true as const; }); },
  setUpAuction: (id: string) => { sent.push("hold one"); return later(async () => { await store.createAuction(ds, "org", id); return true as const; }); },
  saveAuctionRules: (id: string, change: RulesChange) => { sent.push(change); return later(async () => { await store.saveRules(ds, "org", id, wire(change)); return true as const; }); },
  setAuctionPlayersCategory: (id: string, ids: string[], category: string | null) => { sent.push([ids, category]); return later(() => store.setPlayersCategory(ds, "org", id, wire(ids), category)); },
}));

interface Hall {
  /** The tournament has no auction yet. */
  none?: boolean;
  rules?: RulesChange;
  /** Those that take part, where it is not all of them. */
  teams?: string[];
  /** Those put up: p1 is "Player p1". */
  players?: number;
  /** What happened by then. */
  done?: AuctionAction[];
}

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

/** An auction of two teams, as the server's own functions make it. */
async function hall({ none = false, rules = {}, teams: part, players = 0 }: Hall) {
  const ids = people(players);
  const person = (id: string, name: string, over: Partial<Doc> = {}): Doc => ({ id, full_name: name, username: id, avatar_url: null, is_active: true, is_placeholder: false, ...over });
  const teams = TEAMS.map((id) => [id, NAMES[id]!] as const);
  ds = new MemoryDataSource({
    // Some more than are put up: they may be later.
    users: [person("org", "Organiser"), ...people(Math.max(players, 8)).map((id) => person(id, `Player ${id}`))],
    users_private: [{ id: "org", email: "org@example.org" }],
    tournaments: [{ id: cup, name: "Harvest Cup", created_by: "org", club_id: null }],
    teams: teams.map(([id, name]) => ({ id, name, short_name: null, logo_url: null, primary_color: null, club_id: null, created_by: "org", roster: [] })),
    tournament_registrations: teams.map(([id]) => ({ id: `r-${id}`, tournament_id: cup, team_id: id, status: "confirmed" })),
  });
  if (none) return;
  await store.createAuction(ds, "org", cup);
  if (part) await store.setTeams(ds, "org", cup, part);
  await store.saveRules(ds, "org", cup, { purse: 10_000, base_price: 200, increments: [{ from: 0, step: 100 }], min_squad: 3, max_squad: 5, ...rules });
  // Not put up in the order of their names; a hundred at a time, as the server takes them.
  const turned = [...ids].reverse();
  for (let i = 0; i < ids.length; i += 100) await store.addPoolPlayers(ds, "org", cup, turned.slice(i, i + 100), { trusted: true });
}

let commands = 0;
/** The auctioneer does something, on another phone. */
const command = async (action: AuctionAction) => {
  const live = await ds.getById(AUCTION_LIVE, cup);
  await store.runCommand(ds, { uid: "org", organiser: true }, cup, { ...action, id: `command-${++commands}`, rev: (live?.rev as number | undefined) ?? 0 });
};

/** One of the set-up's pages (`rules`, `categories`), opened. `at`: what else is in its address. */
export async function phone(name: string, { at = {}, ...of }: Hall & { at?: Record<string, string> } = {}) {
  params = { id: "t1", ...at };
  cup = params.id!;
  await hall(of);
  for (const action of of.done ?? []) await command(action);
  // Not for the type checker: what the page is made of is the app's, and has its own types there.
  const { default: Page } = (await import(/* @vite-ignore */ `../../../../mobile/src/app/tournaments/[id]/auction/${name}.tsx`)) as { default: ComponentType };
  const page = render(<Page />);
  act(() => ears.get(AUCTION_LIVE)!.status!("connected"));
  await hear();
  const plain = (text: string | null | undefined) => text?.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim() ?? null;
  const at_ = (id: string) => page.queryByTestId(id);
  return {
    // In small steps: the page is drawn as each of them ends.
    pass: async (ms: number, meanwhile?: () => void) => { for (let left = ms; left > 0; left -= 25) { await act(() => vi.advanceTimersByTimeAsync(Math.min(25, left))); meanwhile?.(); } },
    tap: (id: string) => { fireEvent.click(page.getByTestId(id)); },
    /** Two taps before the page could draw again. */
    twice: (id: string) => { const key = page.getByTestId(id); act(() => { key.click(); key.click(); }); },
    type: (id: string, value: string) => { fireEvent.input(page.getByTestId(id), { target: { value } }); },
    value: (id: string) => (at_(id) as HTMLInputElement | null)?.value,
    /** The key at the end of the keyboard: "Done", or on to the next field. */
    enter: (id: string) => { fireEvent.click(page.getByTestId(`enter-${id}`)); },
    /** The field that is typed in. */
    field: () => (document.activeElement as HTMLElement | null)?.dataset.testid?.replace("name-", ""),
    /** What a screen reader calls a field. */
    called: (id: string) => at_(`name-${id}`)?.title,
    /** What it says; null: it is not there. */
    says: (id: string) => plain(at_(id)?.textContent),
    /** All of a row's note can be read, not its first two lines alone. */
    whole: (id: string) => at_(`row-${id}`)?.dataset.lines === "0",
    /** A tap on it does something. */
    takes: (id: string) => at_(id)?.matches("button:enabled") ?? false,
    /** On, or chosen. */
    on: (id: string) => (at_(id)?.getAttribute("aria-checked") ?? at_(id)?.getAttribute("aria-pressed")) === "true",
    all: () => plain(page.container.textContent)!,
    /** Back, to another page. */
    leave: () => page.unmount(),
    command: async (action: AuctionAction) => { await command(action); await hear(); },
    /** The same, and the news of it has not come yet. */
    unheard: command,
    /** Another organiser changes something. */
    other: async (change: RulesChange, news = true) => { await store.saveRules(ds, "org", cup, change); if (news) await hear(); },
    /** The documents as the server has them. */
    rules: async () => (await store.loadAuction(ds, cup))!.rules,
    teams: async (teams: (Pick<AuctionTeam, "id"> & Partial<AuctionTeam>)[]) => {
      const auction = (await ds.getById(AUCTIONS, cup))!;
      const known = auction.teams as AuctionTeam[];
      await ds.update(AUCTIONS, cup, { teams: known.map((team) => ({ ...team, ...teams.find((t) => t.id === team.id) })), version: (auction.version as number) + 1 });
      await hear();
    },
    pool: async () => ((await ds.getById(AUCTION_POOL, cup))!.players as { id: string; category_id: string | null }[]),
    /** Players go into a category, or out of it, on another phone. */
    put: async (ids: string[], category: string | null, news = true) => { await store.setPlayersCategory(ds, "org", cup, ids, category); if (news) await hear(); },
    /** Another organiser takes a player off the list, puts up the first so many, or chooses the teams. */
    drop: async (id: string) => { await store.removePoolPlayer(ds, "org", cup, id); await hear(); },
    putUp: async (players: number) => { await store.addPoolPlayers(ds, "org", cup, people(players), { trusted: true }); await hear(); },
    take: async (teams: string[]) => { await store.setTeams(ds, "org", cup, teams); await hear(); },
    /** The list of players was not read yet. */
    unread: () => act(() => ears.get(AUCTION_POOL)!.next(null)),
    hear,
  };
}

let day = Date.parse("2026-12-24T18:00:00Z");
export function fresh() {
  vi.useFakeTimers();
  // Another auction in each test: they are told apart by when they were set up.
  vi.setSystemTime(day += 86_400_000);
  Object.assign(net, { down: false, lost: false, answer: 150, news: 150 });
  for (const list of [feels, sent, heard.toasts, heard.spoken, heard.went]) list.length = 0;
  Object.assign(tournament, { of: null, page: {}, reads: 0 });
  guard.held = false;
  tapped = "";
  heard.back = undefined;
}
