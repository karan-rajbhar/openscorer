/** Which shortcuts the app's icon has. No phone code: tested with the site. */
import type { Match } from "~/lib/match-types";

/** The match somebody scores on this phone. */
export interface Scoring { matchId: string; userId: string; /** "RIV v HIL". */ name: string }

export interface Shortcut { id: "score" | "start" | "live" | "mine"; title: string; path: string }

/** Begun and not over. */
export const isOn = (status: string | null | undefined): boolean => status === "live" || status === "innings_break";

const code = (team: { name: string; short_name?: string | null }) => team.short_name?.trim() || team.name;

/** What the scoring page tells: this match, not this one, or (undefined) not known yet. */
export function scoringOf(s: { match: Match | null; isAuthorized: boolean | null; user: { id: string } | null }): Scoring | null | undefined {
  const { match, isAuthorized, user } = s;
  if (!match || isAuthorized === null) return undefined;
  if (!isAuthorized || !user || !isOn(match.status)) return null;
  return { matchId: match.id, userId: user.id, name: `${code(match.team1)} v ${code(match.team2)}` };
}

/** What is still being scored once this match is over, or deleted. */
export const without = (scoring: Scoring | null, matchId: string): Scoring | null => (scoring?.matchId === matchId ? null : scoring);

/** Four at most, as an iPhone shows no more. Signed out: only what needs nobody. */
export function shortcutsFor(userId: string | null | undefined, scoring: Scoring | null): Shortcut[] {
  const live: Shortcut = { id: "live", title: "Live matches", path: "/matches?status=live" };
  if (!userId) return [live];
  return [
    ...(scoring?.userId === userId ? [{ id: "score" as const, title: `Score ${scoring.name}`, path: `/matches/${scoring.matchId}/score` }] : []),
    { id: "start", title: "Start a match", path: "/matches/create" },
    live,
    { id: "mine", title: "My matches", path: "/matches?status=mine" },
  ];
}

const STATUS = ["all", "live", "scheduled", "completed"] as const;
export type StatusFilter = (typeof STATUS)[number];

/** What `/matches?status=` asks for, in the site's words; null: nothing we know. */
export function filterFrom(status: string | undefined): { whose: "all" | "mine"; status: StatusFilter } | null {
  if (status === "mine") return { whose: "mine", status: "all" };
  const known = STATUS.find((s) => s === status);
  return known ? { whose: "all", status: known } : null;
}
