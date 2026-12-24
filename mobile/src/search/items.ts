import { tournamentStage } from "~/app/tournaments/rules";
import { formatStatus } from "~/lib/cricket";
import { todayLocalDateInput } from "~/lib/local-datetime";
import type { Match } from "~/lib/match-types";
import { whereOf } from "../matches/row-words";
import { span } from "../ui/dates";

/** What a search finds, as rows. No phone code: tested with the site. */

/** Something that has a page: found, or opened from here before. */
export interface Item {
  kind: "player" | "team" | "club" | "tournament" | "match";
  path: string;
  title: string;
  note?: string | null;
  /** What of the note is true on another day too: kept with what was opened. */
  lasting?: string;
  image?: string | null;
  /** "RIV", for a crest without a picture. */
  short?: string | null;
  /** The player, or whoever made it: not shown to who blocked them. */
  by?: string | null;
}

export interface PlayerFound { id: string; full_name: string; username: string | null; avatar_url: string | null }
export interface TeamFound { id: string; name: string; short_name: string | null; logo_url: string | null; created_by?: string | null }
export interface ClubFound extends TeamFound { location: string | null; owner_id?: string | null }
export interface TournamentFound { id: string; name: string; status: string | null; start_date: string | null; end_date: string | null; created_by?: string | null }

export const playerItem = (p: PlayerFound): Item =>
  ({ kind: "player", path: `/players/${p.id}`, title: p.full_name, note: p.username && `@${p.username}`, image: p.avatar_url, by: p.id });
export const teamItem = (t: TeamFound): Item =>
  ({ kind: "team", path: `/teams/${t.id}`, title: t.name, short: t.short_name, image: t.logo_url, by: t.created_by });
export const clubItem = (c: ClubFound): Item =>
  ({ ...teamItem(c), kind: "club", path: `/clubs/${c.id}`, note: c.location, by: c.owner_id });
export const tournamentItem = (t: TournamentFound, now = new Date()): Item => {
  const when = span(t.start_date, t.end_date);
  return { kind: "tournament", path: `/tournaments/${t.id}`, title: t.name, note: [formatStatus(tournamentStage(t, todayLocalDateInput(now))), when].filter(Boolean).join(", "), lasting: when ?? "", by: t.created_by };
};
export const matchItem = (m: Match): Item =>
  ({ kind: "match", path: `/matches/${m.id}`, title: `${m.team1.name} v ${m.team2.name}`, note: whereOf(m), by: m.created_by });

const KEPT = 6;

const asKept = (now: Item): Item => ({ ...now, note: now.lasting ?? now.note });

/** The one opened last first, each once. */
export const withOpened = (before: readonly Item[], now: Item): Item[] => [asKept(now), ...before.filter((i) => i.path !== now.path)].slice(0, KEPT);

/** Those that were opened, one of them as it is called and looks now. */
export const withNews = (before: readonly Item[], now: Item): Item[] => before.map((i) => (i.path === now.path ? asKept(now) : i));

/** Where all of a kind are, with the words looked for already in the box. */
export const listPath = (list: "players" | "teams" | "clubs" | "tournaments" | "matches", words: string): string => `/${list}?q=${encodeURIComponent(words)}`;
