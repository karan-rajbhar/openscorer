import { join } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import { vi } from "vitest";
import { builtinEnvironments } from "vitest/runtime";
import { parts } from "~/lib/app-auction/__fixtures__/parts";
import type { AppUser } from "~/lib/firebase/auth-types";
import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { APP, standIn } from "~/test/app-files";

/**
 * The page of a tournament in the app, with the sheet over it, over the
 * server's own actions and one database. For a test in node's environment,
 * as `app-auction/run-page.test.tsx` has it.
 */

await builtinEnvironments.jsdom.setup(globalThis, {});
const { act, fireEvent, render } = await import("@testing-library/react");

export const CUP = "850e8400-e29b-41d4-a716-4466554400aa";
export const state = { ds: new MemoryDataSource(), organiser: true };
/** What was said in a toast, and what the phone was given to share. */
export const heard = { toasts: [] as string[], shared: [] as string[] };

interface Of {
  children?: ReactNode;
  testID?: string;
  title?: string;
  note?: string | null;
  label?: string;
  value?: string | number | null;
  chosen?: boolean;
  end?: ReactNode;
  items?: readonly { value: string | number; label: string }[];
  onChange?: (value: never) => void;
  onPress?: () => void;
}

const choices = (name: string) =>
  function Choice({ items, value, onChange }: Of) {
    return items!.map((i) => <button key={i.value} type="button" data-testid={`${name}-${i.value}`} aria-pressed={i.value === value} onClick={() => onChange?.(i.value as never)}>{i.label}</button>);
  };
const input = (type: string) =>
  function Picked({ label, value, onChange }: Of) {
    return <label>{label} <input data-testid={label} type={type} value={value ?? ""} readOnly onInput={(e) => onChange?.(e.currentTarget.value as never)} /></label>;
  };

const own: Record<string, unknown> = {
  SITE_URL: "https://site.test",
  Tiles: choices("tile"), Segmented: choices("one"), Tabs: choices("tab"),
  DateField: input("date"), TimeField: input("time"),
  Stepper: ({ title, value, onChange }: Of) => (
    <p>{title} {value} <button type="button" data-testid={`${title} less`} onClick={() => onChange?.((Number(value) - 1) as never)} /><button type="button" data-testid={`${title} more`} onClick={() => onChange?.((Number(value) + 1) as never)} /></p>
  ),
  Row: ({ title, note, testID = title, chosen, end, onPress }: Of) => (onPress ? <button type="button" data-testid={testID} aria-pressed={chosen} onClick={onPress}>{title} {note} {end}</button> : <p>{title} {note} {end}</p>),
  Empty: ({ title, note, action, onAction }: Of & { action?: string; onAction?: () => void }) => <div>{title} {note} {action ? <button type="button" data-testid={action} onClick={onAction}>{action}</button> : null}</div>,
  P: ({ children }: Of) => <span>{children} </span>,
  PictureView: ({ children, says, message }: Of & { says: string; message: string }) => <div>{says}: {children}<button type="button" data-testid="share-link" onClick={() => heard.shared.push(message)} /></div>,
  TabbedPage: ({ children }: Of) => children,
  Detail: ({ query, children }: { query: { data?: object | null }; children: (data: object) => ReactNode }) => (query.data ? children(query.data) : null),
  callAction: () => async () => ({ organiser: state.organiser, teams: [], seasons: [] }),
  Share: { share: async ({ message }: { message: string }) => void heard.shared.push(message) },
  toast: Object.fromEntries(["success", "error"].map((kind) => [kind, (words: string) => void heard.toasts.push(words)])),
  useAuth: () => ({ user: { id: "org" }, loading: false }),
  useKeptFresh: () => ({}),
  useNavigation: () => ({ isFocused: () => true }),
  useLocalSearchParams: () => ({ id: CUP, tab: "fixtures" }),
  useUserManagedClubsQuery: () => ({}),
};
const page = new Proxy(own, {
  get: (of, name: string) => (name in of ? of[name] : (parts as Record<string, unknown>)[name]),
  has: (_of, name) => typeof name === "string" && name !== "then",
});

const PAGE = "app/tournaments/[id]/index";
/** What is tried here, and what it works with. All else that they are made of is drawn as `page` has it. */
const REAL = /^tournaments\/(sheet|page|rounds|table|matches|make-matches|mark-final|after-league|when-fields|times|send-times|send|share)$|^data\/(tournament|pages|use-sending|under-way|list-query)$|^matches\/(more|list-parts)$|^ui\/load-state$/;
standIn([PAGE], REAL, page);

const MODULES = "../../../../mobile/node_modules";
for (const name of ["react-native", "expo-router", "lucide-react-native/dist/esm/lucide-react-native.mjs"]) vi.doMock(`${MODULES}/${name}`, () => page);
vi.doMock(`${MODULES}/react`, () => vi.importActual("react"));
vi.doMock(`${MODULES}/zustand/esm/index.mjs`, () => vi.importActual("zustand"));
for (const name of ["~/lib/auth", "~/lib/hooks/useMatchQueries"]) vi.doMock(name, () => page);

// The server, and what the phone reads itself.
vi.doMock("server-only", () => ({}));
vi.doMock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.doMock("next/navigation", () => ({ redirect: () => undefined }));
vi.doMock("~/lib/match-cache", () => ({ invalidateMatchCache: () => undefined }));
const { serverClientFor } = await import("~/lib/firebase/server-client");
const client = () => serverClientFor({ ds: state.ds, db: null, getUser: async () => ({ id: "org", email: null, phone: null, user_metadata: {} }) as AppUser });
vi.doMock("~/lib/firebase/server", () => ({ createServerClient: async () => client() }));
vi.doMock("~/lib/firebase/client", () => ({ createClient: client }));

const Page = ((await import(/* @vite-ignore */ join(APP, `${PAGE}.tsx`))) as { default: ComponentType }).default;
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

/** Its Matches tab, as a phone opens it. */
export async function open() {
  const drawn = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
  await settle();
  const all = () => drawn.container.textContent!.replace(/\s+/g, " ");
  return {
    all,
    /** What stands in the sheet. */
    sheet: () => drawn.queryByTestId("sheet")?.textContent!.replace(/\s+/g, " ") ?? null,
    has: (id: string) => drawn.queryByTestId(id) !== null,
    value: (id: string) => (drawn.getByTestId(id) as HTMLInputElement).value,
    /** Which of these choices is the chosen one. */
    chosen: (name: string) => [...drawn.container.querySelectorAll(`[data-testid^="${name}-"][aria-pressed="true"]`)].map((b) => b.textContent),
    enabled: (id: string) => !(drawn.getByTestId(id) as HTMLButtonElement).disabled,
    tap: async (id: string) => { fireEvent.click(drawn.getByTestId(id)); await settle(); },
    /** Two taps before the page could draw again. */
    twice: async (id: string) => { const key = drawn.getByTestId(id); act(() => { key.click(); key.click(); }); await settle(); },
    type: async (id: string, value: string) => { fireEvent.input(drawn.getByTestId(id), { target: { value } }); await settle(0); },
    close: drawn.unmount,
  };
}

/** A match of the cup between two of its teams, made and still to be played; days and hours by the clock here. */
export function planned(home: string, away: string, [day, hour, minute = 0]: [number, number, number?], more: object = {}): Doc {
  const side = (id: string) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null });
  return {
    id: `${home}${away}`, tournament_id: CUP, title: `Team ${home} vs Team ${away}`, team1_id: home, team2_id: away, team1_snapshot: side(home), team2_snapshot: side(away), created_by: "org",
    scheduled_at: new Date(2026, 11, day, hour, minute).toISOString(), created_at: "2026-12-20T00:00:00.000Z", venue: "Mill Lane", status: "scheduled", innings_summary: [], ...more,
  };
}

/** A cup of these teams, which came in that order. */
export function cup(teams: string[], tournament: Doc | object = {}, more: Record<string, Doc[]> = {}) {
  heard.toasts.length = 0;
  heard.shared.length = 0;
  state.organiser = true;
  state.ds = new MemoryDataSource({
    users: [{ id: "org", full_name: "Organiser" }],
    tournaments: [{ id: CUP, name: "Mill Cup", status: "upcoming", tournament_format: "league", match_format: "Custom", overs_per_innings: 6, start_date: "2026-12-26", end_date: "2026-12-26", venue: "Mill Lane", created_by: "org", club_id: null, ...tournament }],
    teams: teams.map((id) => ({ id, name: `Team ${id}`, short_name: id, logo_url: null, created_by: "org", captain_id: "org" })),
    tournament_registrations: teams.map((id, i) => ({ id: `r-${id}`, tournament_id: CUP, team_id: id, status: "confirmed", registered_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() })),
    tournament_standings: [], matches: [], team_players: [],
    ...more,
  });
}
