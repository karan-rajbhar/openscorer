import { useQuery } from "@tanstack/react-query";
import { LATE_AFTER_MS } from "~/lib/dates";
import { createClient } from "~/lib/firebase/client";
import { prefixSearch } from "~/lib/firebase/search";
import type { PlayerMatchesRow } from "~/lib/firebase/types";
import { isHere } from "~/lib/former-player";
import { keysetPage, PAGE_SIZE, parseCursor } from "~/lib/keyset";
import type { Match } from "~/lib/match-types";
import { legacyHandleOf, parsePlayerRef, playerLookup } from "~/lib/player-ref";
import { typedHandle } from "~/lib/player-search";
import { useNames, type Listed } from "./list-query";
import { MATCH_COLUMNS, read, readMatches } from "./pages";

export interface PlayerTeam {
  id: string;
  role_in_team: string | null;
  jersey_number: number | null;
  /** Without an account, and taken along by this team: it is another one's player. */
  guest?: boolean | null;
  team: { id: string; name: string; short_name: string | null; logo_url: string | null; created_by: string | null; captain_id: string | null; vice_captain_id: string | null; club: { id: string; name: string; owner_id: string | null } | null };
}

export interface PlayerPage {
  /** `is_placeholder`: added by name, without an account. */
  user: { id: string; full_name: string; avatar_url: string | null; username: string | null; location: string | null; playing_role: string | null; batting_hand: string | null; bowling_style: string | null; is_placeholder?: boolean | null };
  /** One a team, the latest first. */
  teams: PlayerTeam[];
  /** What they did in each match, newest first. Against whom, and who won, only the match knows (`usePlayed`). */
  records: PlayerMatchesRow[];
  /** Their teams' matches: being played, and the next ones. */
  live: Match[];
  next: Match[];
}

const NEXT_SHOWN = 3;
/** As many teams as one query takes. */
const TEAMS_ASKED = 30;

/** A match between two of their teams was found twice. */
const inOrder = (rows: Match[]) =>
  [...new Map(rows.map((m) => [m.id, m])).values()].sort((a, b) => String(a.scheduled_at ?? "").localeCompare(String(b.scheduled_at ?? "")));

async function fixturesOf(teamIds: string[]): Promise<Pick<PlayerPage, "live" | "next">> {
  if (teamIds.length === 0) return { live: [], next: [] };
  const db = createClient();
  const of = (side: "team1_id" | "team2_id") => db.from("matches").select(MATCH_COLUMNS).in(side, teamIds.slice(0, TEAMS_ASKED));
  // A fixture nobody ever started is not their next match.
  const from = new Date(Date.now() - LATE_AFTER_MS).toISOString();
  const soon = (side: "team1_id" | "team2_id") => of(side).eq("status", "scheduled").gte("scheduled_at", from).order("scheduled_at").limit(NEXT_SHOWN);
  const [live1, live2, next1, next2] = await Promise.all([
    readMatches(of("team1_id").eq("status", "live")), readMatches(of("team2_id").eq("status", "live")), readMatches(soon("team1_id")), readMatches(soon("team2_id")),
  ]);
  return { live: inOrder([...live1, ...live2]).reverse(), next: inOrder([...next1, ...next2]).slice(0, NEXT_SHOWN) };
}

async function readUser(raw: string): Promise<PlayerPage["user"] | null> {
  const ref = parsePlayerRef(raw);
  if (!ref) return null;
  const by = (column: "id" | "username", value: string) =>
    read<PlayerPage["user"]>(createClient().from("users").select("id, full_name, avatar_url, username, location, playing_role, batting_hand, bowling_style, is_placeholder, is_former").eq(column, value).maybeSingle());
  const { column, value } = playerLookup(ref);
  // An old link has the handle without its "@".
  const legacy = legacyHandleOf(ref);
  const user = (await by(column, value)) ?? (legacy ? await by("username", legacy) : null);
  // Whoever deleted their account has no page.
  return isHere(user) ? user : null;
}

export function usePlayerPage(raw: string) {
  return useQuery({
    queryKey: ["app", "player", raw],
    queryFn: async (): Promise<PlayerPage | null> => {
      const db = createClient();
      const user = await readUser(raw);
      if (!user) return null;
      const memberships = read<PlayerTeam[]>(
        db.from("team_players").select("id, role_in_team, jersey_number, guest, created_at, team:teams(id, name, short_name, logo_url, created_by, captain_id, vice_captain_id, club:clubs(id, name, owner_id))").eq("user_id", user.id).order("created_at", { ascending: false }),
      ).then((rows) => [...new Map((rows ?? []).filter((r) => r.team).map((r) => [r.team.id, r])).values()]);
      const [teams, stored, fixtures] = await Promise.all([
        memberships,
        read<PlayerMatchesRow[]>(db.from("player_matches").select("*").eq("user_id", user.id)),
        // Their own figures do not wait for, or fail with, what comes next.
        memberships.then((rows) => fixturesOf(rows.map((r) => r.team.id))).catch(() => ({ live: [], next: [] })),
      ]);
      return { user, teams, records: [...(stored ?? [])].sort((a, b) => String(b.match_date ?? "").localeCompare(String(a.match_date ?? ""))), ...fixtures };
    },
  });
}

let asked: { ids: string[]; found: Promise<Map<string, Match>> } | null = null;

/** One match, asked for by the row that shows it; the rows that ask together are read together. */
export async function readPlayed(id: string): Promise<Match | null> {
  if (!asked) {
    const ids: string[] = [];
    const found = new Promise((next) => setTimeout(next, 0)).then(async () => {
      asked = null;
      const rows = await readMatches(createClient().from("matches").select(MATCH_COLUMNS).in("id", ids));
      return new Map(rows.map((m) => [m.id, m]));
    });
    asked = { ids, found };
  }
  asked.ids.push(id);
  return (await asked.found).get(id) ?? null;
}

/** The match of a record: read once, whichever tab shows it first, and again when the page is pulled down. */
export const usePlayed = (id: string) => useQuery({ queryKey: ["app", "played", id], queryFn: () => readPlayed(id), staleTime: 10 * 60_000 });

export interface PlayerRow { id: string; full_name: string; avatar_url: string | null; username: string | null; name_lower?: string }

const PLAYER_COLUMNS = "id, full_name, avatar_url, username";

/** Everybody by name, a page at a time: one read a player shown. */
export async function readPlayers(after: string | null): Promise<Listed<PlayerRow>> {
  const rows = await read<PlayerRow[]>(createClient().from("users").select(`${PLAYER_COLUMNS}, name_lower`).order("name_lower").keyset(parseCursor(after)).limit(PAGE_SIZE + 1));
  return { ...keysetPage(rows ?? [], (p) => p.name_lower ?? ""), cut: false };
}

/** Among everybody, as the site's page does; the one with exactly that @username first. */
export async function findPlayers(words: string): Promise<Listed<PlayerRow>> {
  const db = createClient();
  const handle = typedHandle(words);
  const [{ data, error }, exact] = await Promise.all([
    prefixSearch(db, "users", words.replace(/^@/, ""), PLAYER_COLUMNS, PAGE_SIZE),
    handle ? read<PlayerRow[]>(db.from("users").select(PLAYER_COLUMNS).eq("username", handle).limit(1)) : null,
  ]);
  if (error) throw new Error(error);
  const rows = [...(exact ?? []), ...(data as unknown as PlayerRow[])];
  return { rows: [...new Map(rows.map((p) => [p.id, p])).values()], next: null, cut: data.length >= PAGE_SIZE };
}

/** Enough letters to search by. */
export const isWord = (typed: string) => typed.trim().replace(/^@/, "").length >= 2;

/** Everybody, or who has these words in their name. What was shown stays until the answer is there. */
export const usePlayers = (words: string) => useNames("players", words, words ? () => findPlayers(words) : readPlayers);
