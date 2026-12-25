import {
  defaultTitle, formatForOvers, matchesTeamQuery, mayMeetInClub, sortByRecent, teamGroups, tournamentRules,
  type EligibilityInput, type OtherRules, type SetupTeam, type SetupValues, type StoredSetup, type TeamGroup, type TournamentRulesSource,
} from "~/app/matches/create/match-setup";
import type { MatchFormData } from "~/app/matches/types";
import { matchFormatLabel, overWord } from "~/lib/cricket";
import { cardDate } from "~/lib/dates";
import type { ClubSide } from "~/lib/firebase/types";

/** A new match as the app puts it together, and the words for it. What is allowed is the site's (`match-setup.ts`). */

export type Side = 1 | 2;

/** What is played, as the phone keeps it for next time. */
export type Rules = Omit<StoredSetup, "recentTeamIds" | "lastTeam1Id"> & OtherRules;

/** The rest, which can all be left as it is. */
export interface Details {
  later: boolean;
  /** "2026-12-27" and "09:30". */
  day: string;
  time: string;
  venue: string;
  title: string;
  umpire1: string;
  umpire2: string;
}

export const NOTHING_SET: Details = { later: false, day: "", time: "", venue: "", title: "", umpire1: "", umpire2: "" };

/** One each, two, or a Test: two, with no limit of overs. */
export type Innings = "one" | "two" | "test";

export const inningsOf = (r: Rules): Innings =>
  r.matchFormat === "Test" ? "test" : r.matchFormat === "Custom" && r.inningsPerSide === 2 ? "two" : "one";

/** Another length; what the format is called follows from it. */
export function withLength(r: Rules, innings: Innings, overs: number, days: number): Rules {
  if (innings === "test") return { ...r, matchFormat: "Test", days };
  if (innings === "two") return { ...r, matchFormat: "Custom", inningsPerSide: 2, oversPerInnings: overs, days };
  return { ...r, matchFormat: formatForOvers(overs), inningsPerSide: 1, oversPerInnings: overs };
}

/** A tournament's own rules over those of last time; what it leaves open stays. */
export function withTournament(r: Rules, tournament: TournamentRulesSource): Rules {
  const { format, overs, days, wickets } = tournamentRules(tournament);
  const played = format ? withLength(r, format === "Test" ? "test" : "one", overs ?? r.oversPerInnings, days ?? r.days) : r;
  return { ...played, wicketsPerInnings: wickets ?? r.wicketsPerInnings, lastManStands: Boolean(tournament.last_man_stands) };
}

const oversOf = (r: Rules) => (r.matchFormat === "Test" ? null : r.oversPerInnings);

/** "8 overs a side", "Test · 5 days": as every page words a format. */
export function lengthWords(r: Rules): string {
  const two = inningsOf(r) !== "one";
  const match = { match_format: r.matchFormat, innings_per_side: two ? 2 : 1, days: r.days, overs_per_innings: oversOf(r) };
  return matchFormatLabel(match, `${overWord(match.overs_per_innings)} ${two ? "an innings" : "a side"}`);
}

/** Whose the length is, or what the tournament would have. Null: it leaves that open. */
export function lengthOfTournament(r: Rules, tournament: TournamentRulesSource): string | null {
  if (!tournamentRules(tournament).format) return null;
  const its = lengthWords(withTournament(r, tournament));
  return its === lengthWords(r) ? "From the tournament" : `The tournament plays ${its}`;
}

/** When it begins, as the server keeps it; empty while the day or the time is missing. */
export function startsAt(d: Details, now = new Date()): string {
  if (!d.later) return now.toISOString();
  const [year, month, day] = d.day.split("-").map(Number);
  const [hour, minute] = d.time.split(":").map(Number);
  return year && month && day && d.time ? new Date(year, month - 1, day, hour, minute).toISOString() : "";
}

/** For `setupBlocker`. */
export const valuesOf = (r: Rules, d: Details, team1?: SetupTeam, team2?: SetupTeam): SetupValues => ({
  team1Id: team1?.id ?? "",
  team2Id: team2?.id ?? "",
  oversPerInnings: oversOf(r),
  inningsPerSide: inningsOf(r) === "one" ? 1 : 2,
  days: r.days,
  wicketsPerInnings: r.wicketsPerInnings,
  ballsPerOver: r.ballsPerOver,
  when: d.later ? "later" : "now",
  scheduledAt: startsAt(d),
});

/** For `createMatch`. */
export function matchToMake(r: Rules, d: Details, team1: SetupTeam, team2: SetupTeam, place: { tournamentId: string; clubId: string; clubSide: ClubSide }): MatchFormData {
  const { scheduledAt, inningsPerSide, oversPerInnings } = valuesOf(r, d, team1, team2);
  const text = (typed: string) => typed.trim() || undefined;
  return {
    ...r,
    oversPerInnings,
    inningsPerSide,
    days: inningsPerSide === 2 ? r.days : undefined,
    title: text(d.title) ?? defaultTitle(team1, team2),
    team1Id: team1.id,
    team2Id: team2.id,
    scheduledAt,
    venue: text(d.venue),
    umpire1Name: text(d.umpire1),
    umpire2Name: text(d.umpire2),
    tournamentId: place.tournamentId || undefined,
    // A tournament's match counts for the tournament's own club.
    ...(!place.tournamentId && place.clubId && { clubId: place.clubId, clubSide: place.clubSide }),
  };
}

const some = (n: number, one: string) => `${n || "no"} ${n === 1 ? one : `${one}s`}`;
const ownExtras = (r: Rules) => r.wideCountsAsBallFaced || r.wideRunsToBatsman || r.noballExtrasToBatsman;

export const umpireWords = (d: Details) => some([d.umpire1, d.umpire2].filter((u) => u.trim()).length, "umpire");
export const extrasWords = (r: Rules) => `${some(r.ballsPerOver, "ball")} an over, ${ownExtras(r) ? "your own rules for extras" : "extras as usual"}`;

/** The one quiet row: what holds if nobody opens it. */
export function detailWords(r: Rules, d: Details): { title: string; titleLines?: number; note: string } {
  const when = !d.later ? "Now" : startsAt(d) ? `${cardDate(d.day)}, ${d.time}` : "Later";
  return {
    title: [when, `${some(r.wicketsPerInnings, "wicket")}${r.lastManStands ? ", the last batter bats on" : ""}`, r.ballsPerOver !== 6 && `${r.ballsPerOver}-ball overs`, ownExtras(r) && "own rules for extras"].filter(Boolean).join(" · "),
    // On two lines a small phone, or large letters, cut that off.
    ...(r.lastManStands && { titleLines: 0 }),
    note: [d.title.trim(), d.venue.trim() || "No ground", umpireWords(d)].filter(Boolean).join(", "),
  };
}

/** The teams for each side: the site's, less what `createMatch` would refuse, and in a tournament only those that are in it. */
export function sidesToChoose(input: EligibilityInput): Record<Side, TeamGroup[]> {
  const { team1, team2 } = teamGroups(input);
  const { tournamentId, tournamentTeamIds, clubId, userId } = input;
  const only = (groups: TeamGroup[], may: (t: SetupTeam) => boolean) =>
    groups.map((g) => ({ ...g, teams: g.teams.filter(may) })).filter((g) => g.teams.length > 0);
  return {
    1: tournamentId ? only(team1, (t) => tournamentTeamIds.has(t.id)) : team1,
    2: clubId && !tournamentId ? only(team2, (t) => mayMeetInClub(clubId, t, userId)) : team2,
  };
}

/** The teams of last time for the places still empty: a tap each. Never one team twice. */
export function lastTeams(recentIds: readonly string[], choices: Record<Side, TeamGroup[]>, chosen: { 1?: string; 2?: string }): { 1?: SetupTeam; 2?: SetupTeam } {
  const last = (side: Side, not?: string) => {
    const may = new Map(choices[side].flatMap((g) => g.teams).map((t) => [t.id, t]));
    return may.get(recentIds.find((id) => id !== not && may.has(id)) ?? "");
  };
  const first = chosen[1] ? undefined : last(1, chosen[2]);
  return { 1: first, 2: chosen[2] ? undefined : last(2, chosen[1] ?? first?.id) };
}

/** The list to choose from: those of the last matches, then each group. Typed, all that fit. */
export function teamsToList(groups: readonly TeamGroup[], recentIds: readonly string[], typed: string): TeamGroup[] {
  const lately = typed ? [] : sortByRecent(groups.flatMap((g) => g.teams).filter((t) => recentIds.includes(t.id)), recentIds).slice(0, 4);
  const rest = groups.map((g) => ({ ...g, teams: sortByRecent(g.teams.filter((t) => !lately.includes(t) && matchesTeamQuery(t, typed)), recentIds) }));
  return [{ label: "Recent", teams: lately }, ...rest].filter((g) => g.teams.length > 0);
}

/** The first `most` of a list, and how many are left out. */
export function firstOf(groups: readonly TeamGroup[], most: number): { shown: TeamGroup[]; left: number } {
  let room = most;
  const shown = groups.map((g) => {
    const teams = g.teams.slice(0, room);
    room -= teams.length;
    return { ...g, teams };
  });
  const all = groups.reduce((n, g) => n + g.teams.length, 0);
  return { shown: shown.filter((g) => g.teams.length > 0), left: Math.max(0, all - most) };
}

export const playersWords = (n: number) => some(n, "player");

/** "Asha" from "Asha Verma", "Rahul" from "K L Rahul": what a team calls them. */
const called = (name: string) => name.split(" ").find((word) => word.length > 2) ?? name;

/** Who a team is, before it is chosen: "12 players: Asha, Ravi, John". Null: not known. */
export function squadWords(team: SetupTeam): string | null {
  const n = team.player_count;
  if (n === null || n === undefined) return null;
  if (n === 0) return "No players yet";
  const names = (team.players ?? []).slice(0, 3).map((p) => called(p.name));
  return [playersWords(n), names.join(", ")].filter(Boolean).join(": ");
}
