import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, useState, useSyncExternalStore, type ComponentType, type Context, type ReactNode } from "react";
import { vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { MemoryDataSource, type DataSource } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { addTeamPlayers, createTeamPlayer, createTeamPlayers } from "~/lib/firebase/rpc/profiles";
import type { TeamsRow } from "~/lib/firebase/types";
import type { MyPlayer } from "~/lib/my-players";
import { playerMatches, similarNamePlayer } from "~/lib/player-search";
import { parts } from "../../app-auction/__fixtures__/parts";

/**
 * A phone on which somebody fills a squad: the app's own sheets over plain
 * elements, and the site's own rules with their documents in memory. For a
 * test in node's environment, brought in before the page is.
 */
await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");

const APP = "../../../../mobile";

/** What was said over the page, the last one last. */
export const said: { kind: string; text: string }[] = [];
const say = (kind: string) => (text: string) => void said.push({ kind, text });

/** What the phone has copied, and the people of one's teams. `tops`: how often the sheet was taken back to its top. */
export const phone = { clipboard: "", mine: [] as MyPlayer[], tops: 0 };

/** Every request that left the phone, in order, and what becomes of one. `lost`: it never got there. `unheard`: it did, and its answer was lost. */
export const line: { sent: string[]; trouble: (sent: string) => "lost" | "unheard" | undefined } = { sent: [], trouble: () => undefined };

/** Of those on OpenScorer and the teams there are. "me" made them. */
export let ds: DataSource;
const all = () => ds.query("users", []);
export const squadOf = async (id: string) =>
  (((await ds.getById("teams", id)) as unknown as TeamsRow).roster ?? []).map((r) => ({ id: r.id, user_id: r.user_id, user: r.user ?? null }));
export const namesOf = async (id: string) => (await squadOf(id)).map((p) => p.user?.full_name).sort();

const answer = async <R,>(sent: string, run: () => Promise<R>): Promise<{ data: R; error: null } | { data: null; error: string }> => {
  line.sent.push(sent);
  const trouble = line.trouble(sent);
  await new Promise((ok) => setTimeout(ok, 100));
  if (trouble === "lost") throw new Error("Network request failed");
  const done = await run().then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: e.message }));
  if (trouble) throw new Error("Network request failed");
  return done;
};
const similar = async (name: string) => similarNamePlayer(name, (await all()).map((u) => ({ id: u.id, name: String(u.full_name) })));

interface SheetOf { open: boolean; title: string; note?: string | null; children: ReactNode; footer?: ReactNode; onClose: () => void; onBack?: () => void }
/** One that is mounted already open fades in on Android, and slides up otherwise. */
function Sheet({ open, title, note, children, footer, onClose, onBack }: SheetOf) {
  const [fades] = useState(open);
  return open ? <section data-testid="sheet" data-fades={fades}>{title} {note} <ToTop value={() => { phone.tops += 1; }}>{children}</ToTop> {footer}<button type="button" data-testid="close" onClick={onClose} /><button type="button" data-testid="phone-back" onClick={onBack ?? onClose} /></section> : null;
}

/** The keyboard comes up with it as it appears, or not at all. */
export function SearchField({ value, onChange, autoFocus }: { value: string; onChange: (text: string) => void; autoFocus?: boolean }) {
  const [typing] = useState(autoFocus);
  return <input data-testid="search" data-typing={typing || undefined} value={value} readOnly onInput={(e) => onChange(e.currentTarget.value)} />;
}

const own: Record<string, unknown> = {
  useLocalSearchParams: () => ({ id: "lions" }),
  useAuth: () => ({ user: { id: "me" }, loading: false }),
  useMyPlayers: () => phone.mine,
  toast: Object.assign(say("plain"), { success: say("success"), error: say("error") }),
  Clipboard: { getString: async () => phone.clipboard },
  Sheet,
  Chip: ({ label }: { label: string }) => label,
  SearchField,
  // An input of one line loses the line breaks.
  Field: ({ multiline, ...of }: { multiline?: boolean; testID?: string; value: string; onChangeText: (text: string) => void; error?: string }) =>
    multiline ? <label><textarea data-testid={of.testID} value={of.value} readOnly onInput={(e) => of.onChangeText(e.currentTarget.value)} />{of.error}</label> : createElement((parts as Record<string, unknown>).Field as ComponentType<object>, of),
  lookUpPlayers: async (name: string) => {
    await new Promise((ok) => setTimeout(ok, 50));
    if (line.trouble(`look up ${name}`)) throw new Error("Network request failed");
    const players = (await all()).map((u) => ({ id: u.id, name: String(u.full_name) }));
    return { players: players.filter((p) => playerMatches(name, p) || similarNamePlayer(name, [p]) !== null), more: false };
  },
};
const phoneParts = new Proxy(own, { get: (_of, name) => (typeof name === "string" && name in own ? own[name] : (parts as Record<string | symbol, unknown>)[name]), has: (_of, name) => name in parts });

for (const file of [
  ...["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"].map((name) => `${APP}/node_modules/${name}`),
  ...["avatar", "button", "card", "chip", "field", "list", "sheet", "text", "theme"].map((name) => `@/ui/${name}`),
  ...["delete-team", "merge-player", "player-views", "squad-picture", "team-menu"].map((name) => `${APP}/src/teams/${name}`),
  "@/bridge/toast", "@/claims/answer", "@/reports/report-view", "@/scoring/words", "~/lib/auth", "~/lib/player-lookup", "~/lib/hooks/useMyPlayers",
]) vi.doMock(file, () => phoneParts);
for (const file of ["auction/setup/players-paste", "data/list-query", "data/one-request", "data/use-act", "data/use-sending", "teams/found-players", "tournaments/send", "ui/to-top"]) vi.doMock(`@/${file}`, () => vi.importActual(`${APP}/src/${file}`));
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
vi.doMock("~/app/teams/actions", () => ({
  addExistingPlayersQuick: (team: string, ids: string[]) => answer(`known ${ids.join(",")}`, () => addTeamPlayers(ds, "me", team, ids)),
  createPlayerQuick: (team: string, name: string, _match: null, request: string) => answer(`new ${name}`, () => createTeamPlayer(ds, "me", team, name, null, null, request)),
  createPlayersQuick: (team: string, names: string[], request: string) => answer(`names ${names.join(",")}`, () => createTeamPlayers(ds, "me", team, names, request, similar)),
}));

const { ToTop } = await vi.importActual<{ ToTop: Context<() => void> }>(`${APP}/src/ui/to-top`);

const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 25) await act(() => vi.advanceTimersByTimeAsync(Math.min(25, left))); };

/** Whoever is on OpenScorer already, by name: their id is that name in small letters. */
export function begin(known: string[] = []) {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-24T18:00:00Z"));
  localStorage.clear();
  said.length = 0;
  Object.assign(phone, { clipboard: "", mine: [] });
  Object.assign(line, { sent: [], trouble: () => undefined });
  const team = (id: string, name: string) => ({ id, name, created_by: "me", club_id: null, roster: [] });
  ds = derivedFieldsDataSource(new MemoryDataSource({
    users: known.map((full_name) => ({ id: full_name.toLowerCase(), full_name, username: null, avatar_url: null })),
    teams: [team("lions", "Lions"), team("tigers", "Tigers")],
    team_players: [],
  }));
}
export function end() {
  cleanup();
  vi.useRealTimers();
}

/** Draws a page, and is the finger on it. `page` is asked again for each `redraw`. */
export async function draw(page: () => ReactNode) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapped = () => <QueryClientProvider client={queries}>{page()}</QueryClientProvider>;
  const drawn = render(wrapped());
  const under = (id: string) => drawn.queryByTestId(id) ?? drawn.getByText(id);
  await pass(50);
  return {
    pass,
    redraw: async () => { drawn.rerender(wrapped()); await pass(50); },
    tap: async (id: string, wait = 600) => { fireEvent.click(under(id)); await pass(wait); },
    type: async (id: string, value: string, wait = 600) => { fireEvent.input(drawn.getByTestId(id), { target: { value } }); await pass(wait); },
    value: (id: string) => (drawn.getByTestId(id) as HTMLInputElement | HTMLTextAreaElement).value,
    has: (id: string) => drawn.queryByTestId(id) !== null,
    off: (id: string) => (drawn.getByTestId(id) as HTMLButtonElement).disabled,
    says: (id: string) => drawn.queryByTestId(id)?.textContent?.replace(/\u00a0/g, " ").trim() ?? null,
    /** Whether the keyboard comes up by itself. */
    typing: () => drawn.getByTestId("search").dataset.typing !== undefined,
    fades: () => drawn.getByTestId("sheet").dataset.fades === "true",
    leave: () => drawn.unmount(),
  };
}
