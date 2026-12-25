import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "~/lib/app-auction/__fixtures__/parts";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import type { memoryStorage } from "~/test/memory-storage";

/**
 * The app's sheets and pages for reporting and blocking, on a phone in the
 * hand of `state.me`, over the server's own actions and one database. For a
 * test in node's environment, as `app-auction/run-page.test.tsx` has it.
 */

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

export const state = {
  ds: new MemoryDataSource(),
  /** Each time anew (`fresh`). */
  files: null as unknown as ReturnType<typeof memoryStorage>,
  me: null as string | null,
  /** The app's More is the tab in front. */
  opened: true,
  /** What the page about somebody has read. */
  player: null as object | null,
};
/** What was said in a toast, what was given to the phone to send, and where a tap led to. */
export const heard = { toasts: [] as string[], shared: [] as string[], went: [] as string[] };

let online = true;
const ears = new Set<() => void>();
const listen = (ear: () => void) => { ears.add(ear); return () => void ears.delete(ear); };
/** The phone finds a network, or loses it: whoever asks for that hears of it. */
export const network = (there: boolean) => act(async () => { online = there; ears.forEach((ear) => ear()); });

interface Of {
  children?: ReactNode;
  testID?: string;
  onPress?: () => void;
  title?: string;
  note?: string | null;
  action?: string;
  onAction?: () => void;
}

const own: Record<string, unknown> = {
  SITE_URL: "https://site.test",
  // A few words of a text can be a link.
  T: ({ children, testID, onPress }: Of) => <div data-testid={testID} onClick={onPress}>{children}</div>,
  Image: ({ source, cachePolicy }: { source: { uri: string }; cachePolicy?: string }) => <img alt="" src={source.uri} data-kept={cachePolicy} />,
  Linking: { openURL: async (url: string) => void heard.went.push(url) },
  Empty: ({ title, note, action, onAction }: Of) => <div>{title} {note} {action ? <button type="button" data-testid={action} onClick={onAction}>{action}</button> : null}</div>,
  CouldNotLoad: ({ what, onRetry }: { what: string; onRetry: () => void }) => <div>Could not load {what} <button type="button" data-testid="Try again" onClick={onRetry} /></div>,
  Share: { share: async ({ message }: { message: string }) => void heard.shared.push(message) },
  useOnline: () => useSyncExternalStore(listen, () => online),
  Detail: ({ query, children }: { query: { data: object | null }; children: (data: object) => ReactNode }) => (query.data ? children(query.data) : null),
  TabbedPage: ({ head }: { head: ReactNode }) => head,
  toast: Object.fromEntries(["success", "error"].map((kind) => [kind, (words: string) => void heard.toasts.push(words)])),
  go: (path: string) => void heard.went.push(path),
  router: { replace: (path: string) => void heard.went.push(path) },
  useAuth: () => ({ user: state.me ? { id: state.me, user_metadata: { full_name: "Mira Das" } } : null, loading: false }),
  useOpened: () => state.opened,
  useKeptFresh: () => ({}),
  useIsFocused: () => true,
  useNavigation: () => ({ isFocused: () => true }),
  useLocalSearchParams: () => ({ id: "it" }),
  usePlayerPage: () => ({ data: state.player }),
  useWhoTheyBecame: () => ({}),
  useKept: () => ({ mine: [] }),
  // Whoever looks runs none of it.
  ...Object.fromEntries(["useUserManagedClubsQuery", "useMatchAdminQuery", "useCanProduceOverlayQuery", "useCanDeleteMatchQuery", "useMatchClubChoices"].map((name) => [name, () => ({})])),
  TABLE: {},
};
const page = new Proxy(own, {
  get: (of, name: string) => (name in of ? of[name] : (parts as Record<string, unknown>)[name]),
  has: (_of, name) => typeof name === "string" && name !== "then",
});

const APP = join(process.cwd(), "mobile/src");
/** What is tried here, and what it works with. All else that they are made of is drawn as `page` has it. */
const REAL = /^(reports|blocks)\/|^app\/(reports|blocked|\+not-found|players\/\[id\])$|^players\/(player-sheet|figures)$|^(teams\/team|clubs\/club)(-menu|-sheet)?$|^tournaments\/(sheet|page|rounds|table|scorers)$|^scoring\/(named-people|people|invited-scorers|ask)$|^matches\/(more|more-sheet|match-sheet|match-sheet-store|match-words|replace)$|^files\/app-files$|^legal\/with-links$|^data\/(use-act|use-sending|under-way|list-query|streams|tournament)$|^ui\/load-state$/;

const seen = new Set<string>();
/** Follows what a file brings in, by the names it uses for it. */
function follow(file: string): void {
  if (seen.has(file)) return;
  seen.add(file);
  const at = [".tsx", ".ts"].map((end) => join(APP, file + end)).find(existsSync)!;
  for (const [, name] of readFileSync(at, "utf8").matchAll(/ from "((?:@|\.\.?)\/[^"]+)"/g)) {
    const to = name!.startsWith("@/") ? name!.slice(2) : join(dirname(file), name!);
    const path = [".tsx", ".ts"].map((end) => join(APP, to + end)).find(existsSync)!;
    const real = REAL.test(to);
    if (name!.startsWith("@/")) vi.doMock(name!, () => (real ? vi.importActual(path) : page));
    if (real) follow(to);
    else vi.doMock(path, () => page);
  }
}
const SHEETS = { team: "teams/team-sheet", club: "clubs/club-sheet", tournament: "tournaments/sheet", match: "matches/match-sheet" };
const PAGES = { player: "app/players/[id]", reports: "app/reports", blocked: "app/blocked", row: "reports/reports-row" };
for (const file of [...Object.values(SHEETS), ...Object.values(PAGES)]) follow(file);

const MODULES = "../../../../mobile/node_modules";
for (const name of ["react-native", "expo-router", "expo-image", "lucide-react-native/dist/esm/lucide-react-native.mjs"]) vi.doMock(`${MODULES}/${name}`, () => page);
vi.doMock(`${MODULES}/react`, () => vi.importActual("react"));
vi.doMock(`${MODULES}/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const name of ["sonner", "~/lib/auth", "~/lib/hooks/useMatchQueries", "~/app/clubs/club-teams", "~/app/clubs/actions", "~/app/matches/club", "~/app/matches/reschedule", "~/app/tournaments/actions", "~/app/tournaments/auction-actions"]) vi.doMock(name, () => page);

// The server.
vi.doMock("server-only", () => ({}));
vi.doMock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.doMock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }) }));
vi.doMock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
const { serverClientFor } = await import("~/lib/firebase/server-client");
const { memoryStorage: noFiles } = await import("~/test/memory-storage");
const user = () => (state.me ? ({ id: state.me, email: null, phone: null, user_metadata: {} } as never) : null);
vi.doMock("~/lib/firebase/server", () => ({ createServerClient: async () => serverClientFor({ ds: state.ds, db: null, getUser: async () => user(), storage: state.files.storage }) }));

const settle = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const load = async <P,>(file: string, name = "default") => ((await import(/* @vite-ignore */ join(APP, `${file}.tsx`))) as Record<string, ComponentType<P>>)[name]!;

async function draw(what: ReactNode) {
  const drawn = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{what}</QueryClientProvider>);
  await settle();
  const find = (id: string) => drawn.queryByTestId(id);
  return {
    text: () => drawn.container.textContent.replace(/\s+/g, " "),
    has: (id: string) => find(id) !== null,
    /** The pictures that can be seen. */
    pictures: () => [...drawn.container.querySelectorAll("img")].map((img) => ({ link: img.getAttribute("src")!, kept: img.dataset.kept })),
    /** What can be tapped, in order. */
    taps: () => [...drawn.container.querySelectorAll<HTMLButtonElement>("button:enabled")].map((b) => b.dataset.testid),
    tap: async (id: string) => { fireEvent.click(drawn.getByTestId(id)); await settle(); },
    /** On words that are a link. */
    follow: (words: string) => act(async () => void fireEvent.click(drawn.getByText(words))),
    /** Two taps before the page could draw again. */
    twice: async (id: string) => { const key = drawn.getByTestId(id); act(() => { key.click(); key.click(); }); await settle(); },
    type: (id: string, value: string) => fireEvent.input(drawn.getByTestId(id), { target: { value } }),
    close: drawn.unmount,
  };
}

/** What "⋯" opens on the page of a team, a club, a tournament or a match. `runs`: for who runs it. */
export async function menu(kind: keyof typeof SHEETS, runs = false) {
  const it = { id: "it", name: "Harbour" };
  if (kind === "match") {
    const { makeMatch } = await import("~/test/factories");
    const { openMore } = (await import(/* @vite-ignore */ join(APP, "matches/match-sheet-store.ts"))) as { openMore: (match: object) => void };
    const Sheet = await load<object>(SHEETS.match, "MatchSheet");
    openMore(makeMatch({ id: "it", status: "scheduled" }));
    return draw(<Sheet />);
  }
  const d = {
    team: { team: it, squad: [] },
    club: { club: it, seasons: [], matches: 0, live: [], last: [], teams: [], tournaments: [], honours: [] },
    tournament: { tournament: { ...it, status: "active", tournament_format: "round_robin" }, matches: [], entries: [] },
  }[kind];
  const Sheet = await load<Record<string, unknown>>(SHEETS[kind], `${kind[0]!.toUpperCase()}${kind.slice(1)}Sheet`);
  const Page = () => {
    const [sheet, setSheet] = useState<{ open: boolean; view: unknown }>({ open: true, view: kind === "tournament" ? "menu" : { at: "menu" } });
    return <Sheet {...sheet} d={d} viewer={{ manages: runs, organiser: runs, teams: [] }} onView={(view: unknown) => setSheet({ open: true, view })} onClose={() => setSheet((s) => ({ ...s, open: false }))} />;
  };
  return draw(<Page />);
}

export async function open(name: keyof typeof PAGES) {
  const Page = await load<object>(PAGES[name], name === "row" ? "ReportsRow" : "default");
  return draw(<Page />);
}

/** The app started anew, with nothing kept on the phone. */
export function fresh(db: MemoryDataSource, me: string | null) {
  localStorage.clear();
  Object.assign(state, { ds: db, files: noFiles(), me, opened: true, player: null });
  heard.toasts.length = 0;
  heard.shared.length = 0;
  online = true;
  heard.went.length = 0;
}
