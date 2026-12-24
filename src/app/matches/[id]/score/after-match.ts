/**
 * What a scorer is offered once the match is over, apart from how it looks.
 * Shared by the site's scoring screen and the phone apps'.
 */

import { oversFromBalls, rankPlayersByImpact } from "~/lib/cricket";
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
