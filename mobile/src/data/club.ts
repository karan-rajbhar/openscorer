import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { MemberRow } from "~/app/clubs/[id]/club-view";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { useAuth } from "~/lib/auth";
import { LATE_AFTER_MS } from "~/lib/dates";
import type { ClubMilestoneFigures } from "~/lib/firebase/club-milestones";
import { createClient } from "~/lib/firebase/client";
import { prefixSearch } from "~/lib/firebase/search";
import { keysetPage, PAGE_SIZE, parseCursor } from "~/lib/keyset";
import type { Match } from "~/lib/match-types";
import { compareNames } from "~/lib/player-order";
import { callAction } from "../bridge/call-action";
import { listQuery, SLOW, type Listed } from "./list-query";
import { MATCH_COLUMNS, read, readMatches } from "./pages";

/** What the clubs' pages read. What a phone may not read itself (who is in a club) the server answers. */

export interface ClubRow { id: string; name: string; short_name: string | null; location: string | null; logo_url: string | null; team_count?: number | null; is_public?: boolean | null; name_lower?: string }

const ROW = "id, name, short_name, location, logo_url, is_public, team_count";

/** Public clubs by name, a page at a time. */
export async function readClubs(after: string | null): Promise<Listed<ClubRow>> {
  const rows = await read<ClubRow[]>(createClient().from("clubs").select(`${ROW}, name_lower`).eq("is_public", true).order("name_lower").keyset(parseCursor(after)).limit(PAGE_SIZE + 1));
  return { ...keysetPage(rows ?? [], (c) => c.name_lower ?? ""), cut: false };
}

/** Among all public clubs there are. */
export async function findClubs(words: string): Promise<Listed<ClubRow>> {
  const { data, error } = await prefixSearch(createClient(), "clubs", words, ROW, PAGE_SIZE);
  if (error) throw new Error(error);
  return { rows: (data as unknown as ClubRow[]).filter((c) => c.is_public !== false), next: null, cut: data.length >= PAGE_SIZE };
}

/** All public clubs, or those with these words in their name. */
export const useClubs = (words: string, on: boolean) => useInfiniteQuery({ ...listQuery("clubs", words, words ? () => findClubs(words) : readClubs), enabled: on });

/** Those this person owns or belongs to. */
export function useMyClubs(on: boolean) {
  const { user } = useAuth();
  const uid = user?.id ?? "";
  return useQuery({
    queryKey: ["app", "clubs", "mine", uid],
    queryFn: async () => {
      const db = createClient();
      const [owned, joined] = await Promise.all([
        read<ClubRow[]>(db.from("clubs").select(ROW).eq("owner_id", uid)),
        read<{ club: ClubRow | null }[]>(db.from("club_memberships").select(`id, club:clubs(${ROW})`).eq("user_id", uid).eq("status", "active")),
      ]);
      const all = [...(owned ?? []), ...(joined ?? []).flatMap((m) => m.club ?? [])];
      return [...new Map(all.map((c) => [c.id, c])).values()].sort((a, b) => compareNames(a.name, b.name));
    },
    enabled: on && Boolean(user),
    ...SLOW,
  });
}

export interface Club extends ClubRow {
  owner_id: string | null;
  description: string | null;
  club_type: string | null;
  founded_year: number | null;
  banner_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website_url: string | null;
  social_links: Record<string, string> | null;
}
export interface ClubTeam { id: string; name: string; short_name: string | null; logo_url: string | null; _count?: { count: number }[]; captain?: { full_name: string } | null }
export interface ClubSeason { id: string; name: string; start_date: string | null; end_date: string | null; is_current: boolean | null }
export interface ClubTournament { id: string; name: string; status: string | null; start_date: string | null; end_date: string | null; season_id: string | null }
export interface Honour { id: string; category: string; title: string; description: string | null; season_or_year: string | null; record_metric: string | null; inducted_at: string | null; player: { id: string; full_name: string; avatar_url: string | null } | null }

export interface ClubPage {
  club: Club;
  teams: ClubTeam[];
  /** The current one first, then the latest. */
  seasons: ClubSeason[];
  tournaments: ClubTournament[];
  honours: Honour[];
  /** How many there are in all. */
  matches: number;
  live: Match[];
  next: Match[];
  last: Match[];
}

const viewerOf = callAction("clubs", "getClubViewer") as (id: string) => Promise<ClubViewerInfo | null>;
const figuresOf = callAction("clubs", "getClubFigures") as (id: string) => Promise<ClubMilestoneFigures | null>;
const membersOf = callAction("clubs", "getClubMembers") as (id: string, shown?: number) => Promise<{ members: MemberRow[]; more: boolean } | null>;

const newestFirst = (a: string | null, b: string | null) => String(b ?? "").localeCompare(String(a ?? ""));

/** "private": it is there, for others. */
export async function loadClub(id: string): Promise<ClubPage | "private" | null> {
  const db = createClient();
  const club = await read<Club>(db.from("clubs").select("*").eq("id", id).maybeSingle());
  if (!club) return null;
  // A private club is there for its owner and members only: the server knows who they are.
  if (club.is_public === false && !(await viewerOf(id))) return "private";
  const matches = (status: string) => db.from("matches").select(MATCH_COLUMNS).eq("club_id", id).eq("status", status);
  // A fixture nobody ever started is not the next match.
  const soon = new Date(Date.now() - LATE_AFTER_MS).toISOString();
  const [teams, seasons, tournaments, honours, count, live, next, last] = await Promise.all([
    read<ClubTeam[]>(db.from("teams").select("id, name, short_name, logo_url, _count:team_players(count), captain:users!teams_captain_id_fkey(full_name)").eq("club_id", id)),
    read<ClubSeason[]>(db.from("club_seasons").select("id, name, start_date, end_date, is_current").eq("club_id", id)),
    read<ClubTournament[]>(db.from("tournaments").select("id, name, status, start_date, end_date, season_id").eq("club_id", id)),
    read<Honour[]>(db.from("club_hall_of_fame").select("id, category, title, description, season_or_year, record_metric, inducted_at, player:users!club_hall_of_fame_player_id_fkey(id, full_name, avatar_url)").eq("club_id", id)),
    db.from("matches").select("id", { count: "exact", head: true }).eq("club_id", id),
    readMatches(matches("live")),
    readMatches(matches("scheduled").gte("scheduled_at", soon).order("scheduled_at").limit(1)),
    readMatches(matches("completed").order("scheduled_at", { ascending: false, nullsFirst: false }).limit(1)),
  ]);
  if (count.error) throw new Error(count.error.message);
  return {
    club,
    teams: (teams ?? []).sort((a, b) => compareNames(a.name, b.name)),
    seasons: (seasons ?? []).sort((a, b) => Number(b.is_current === true) - Number(a.is_current === true) || newestFirst(a.start_date, b.start_date) || compareNames(b.name, a.name)),
    tournaments: (tournaments ?? []).sort((a, b) => newestFirst(a.start_date, b.start_date)),
    honours: (honours ?? []).sort((a, b) => newestFirst(a.inducted_at, b.inducted_at)),
    matches: count.count ?? 0,
    live,
    next,
    last,
  };
}

export const useClub = (id: string) => useQuery({ queryKey: ["app", "club", id], queryFn: () => loadClub(id) });

/** What this person is to the club: undefined while it is asked, null for a visitor. No answer makes them one too. */
export function useClubViewer(id: string): ClubViewerInfo | null | undefined {
  const { user, loading } = useAuth();
  const { data, isError } = useQuery({ queryKey: ["app", "club-viewer", id, user?.id ?? null], queryFn: () => viewerOf(id), enabled: Boolean(user) });
  if (!user) return loading ? undefined : null;
  return data === undefined && isError ? null : data;
}

export const useClubFigures = (id: string) => useQuery({ queryKey: ["app", "club-figures", id], queryFn: () => figuresOf(id) });

/** `shown`: how many, for who does not run the club (they get everyone). */
export const useClubMembers = (id: string, shown?: number) =>
  useQuery({ queryKey: ["app", "club-members", id, shown ?? null], queryFn: () => membersOf(id, shown), placeholderData: (before) => before });
