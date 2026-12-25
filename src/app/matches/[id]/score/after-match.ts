/**
 * What a scorer is offered once the match is over, apart from how it looks.
 * Shared by the site's scoring screen and the phone apps'.
 */

import { oversFromBalls, rankPlayersByImpact } from "~/lib/cricket";
import { cardDate, timeOfDay } from "~/lib/dates";
import { leadsTeam } from "~/lib/firebase/who-may";
import type { Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";

/**
 * A tie may be settled by a super over; a tied Test stays tied. Told as the
 * server tells it: the result's words can hold "tie" in a side's name.
 */
export function offersSuperOver(match: Match): boolean {
  return (
    match.status === "completed" &&
    match.result_type === "tie" &&
    !isTwoInningsMatch(match)
  );
}

/** "OMK 87/5 (12.0) · VIN 84/9 (12.0)": every innings, in order. */
export function totalsLine(match: Match): string {
  const bpo = match.balls_per_over ?? 6;
  return [...(match.innings ?? [])]
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((inn) => {
      const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
      return `${team.short_name || team.name} ${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}${inn.declared ? "d" : ""} (${oversFromBalls(inn.total_balls ?? 0, bpo)})`;
    })
    .join(" · ");
}

export interface PotmOption {
  id: string;
  name: string;
  avatarUrl?: string | null;
  teamName: string;
  stats?: string;
}

export interface PotmChoice extends PotmOption {
  impactPoints: number;
  /** The one the figures speak for. */
  suggested: boolean;
}

/**
 * Who may be player of the match: the suggestion first, then by what they
 * did. Someone in both squads is one person. Whoever the match names is one
 * of them in any case: a player who became somebody else after the last ball
 * ("This is me") has a new id in the match before the squads here do.
 */
export function potmChoices(
  match: Match | null | undefined,
  players: readonly PotmOption[],
): PotmChoice[] {
  const people = new Map(players.map((p) => [p.id, p]));
  const ranked = match ? rankPlayersByImpact(match) : [];
  const impact = new Map(ranked.map((r) => [r.playerId, r]));
  const named = impact.get(match?.player_of_the_match_id ?? "");
  if (named && !people.has(named.playerId)) {
    const { playerId: id, playerName: name, avatarUrl, teamName } = named;
    people.set(id, { id, name, avatarUrl, teamName });
  }
  const best = ranked.find((r) => people.has(r.playerId))?.playerId;
  return [...people.values()]
    .map((p) => ({
      ...p,
      impactPoints: impact.get(p.id)?.totalPoints ?? 0,
      stats: impact.get(p.id)?.summary ?? p.stats,
      suggested: p.id === best,
    }))
    .sort(
      (a, b) =>
        Number(b.suggested) - Number(a.suggested) ||
        b.impactPoints - a.impactPoints,
    );
}

/** On what only the server can do. */
export const NO_SIGNAL = "Needs a signal: try again later";

/** "The same two teams, 8 overs": what "Play again" begins with. */
export function againWords(match: Match): string {
  const overs = match.overs_per_innings;
  const length = isTwoInningsMatch(match)
    ? "two innings each"
    : overs
      ? `${overs} ${overs === 1 ? "over" : "overs"}`
      : "the same rules";
  return `The same two teams, ${length}`;
}

/** New match with this one's teams, rules, club, ground and scorers filled in. */
export const againPath = (matchId: string) => `/matches/create?again=${matchId}`;

/**
 * Whether "Play again" is there for `uid`: they scored the match, or lead or
 * play in one of its teams. Anybody else could choose neither. A tournament's
 * matches are made on its own page.
 */
export function mayPlayAgain(
  match: Match,
  uid: string | undefined,
  scorer: boolean,
): boolean {
  const over = match.status === "completed" || match.status === "abandoned";
  if (!over || match.tournament_id || !uid) return false;
  return (
    scorer ||
    match.created_by === uid ||
    [match.team1, match.team2].some(
      (team) =>
        leadsTeam(team, uid) ||
        team?.team_players?.some((p) => p.user_id === uid),
    )
  );
}

/** "Today, 09:50"; with its ground when that is not `venue`. */
export function whenNext(
  next: { scheduled_at?: string | null; venue?: string | null },
  venue: string | null | undefined,
  now = new Date(),
): string {
  const day = cardDate(next.scheduled_at, now);
  const when = day
    ? `${day === cardDate(now, now) ? "Today" : day}, ${timeOfDay(next.scheduled_at)}`
    : "No time yet";
  const ground = next.venue?.trim();
  return ground && ground !== venue?.trim() ? `${when} · ${ground}` : when;
}
