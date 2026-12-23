import { rankPlayersByImpact, type PlayerImpactScore } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { isTwoInningsMatch } from "~/lib/multi-innings";
import type { PlaysFor } from "../leaders/rankings";

/** A player with what they did in the match, and what that comes to. */
export interface Rating {
  id: string;
  name: string;
  url: string | null;
  team: PlaysFor;
  /** "64* off 38, 2/18", and their side where it has no crest to tell it by. */
  note: string;
  figure: string;
  spoken: string;
}

/** Under the list. The rules are the site's; the test works these three out. */
export const HOW_RATED = "A run counts 0.1, a wicket 2.5, a catch 1. Boundaries, strike rate, economy and winning count too.";

const count = (n: number, one: string, many = `${one}s`) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);

function didOf({ stats: s }: PlayerImpactScore, match: Match): string {
  // Out once and not out once is neither.
  const notOut = !s.isOut && !isTwoInningsMatch(match);
  return [
    s.balls > 0 || s.runs > 0 ? `${s.runs}${notOut ? "*" : ""} off ${s.balls}` : null,
    s.overs > 0 || s.wickets > 0 ? `${s.wickets}/${s.runsConceded}` : null,
    count(s.catches, "catch", "catches"),
    count(s.stumpings, "stumping"),
    count(s.runOuts, "run out"),
  ].filter(Boolean).join(", ");
}

/** From the squads: a live scorecard has no photos. */
const photoOf = (match: Match, id: string) =>
  [...(match.team1.team_players ?? []), ...(match.team2.team_players ?? [])].find((p) => p.user_id === id)?.user?.avatar_url ?? null;

/** Who did most for their side, by the site's points over ten. Nobody is told that they did less than nothing. */
export function ratingsOf(match: Match): Rating[] {
  return rankPlayersByImpact(match).filter((p) => p.totalPoints > 0).map((p) => {
    const team = p.teamId === match.team2_id ? match.team2 : match.team1;
    const did = didOf(p, match);
    const figure = (p.totalPoints / 10).toFixed(1);
    return {
      id: p.playerId,
      name: p.playerName,
      url: p.avatarUrl ?? photoOf(match, p.playerId),
      team: { name: team.name, logo_url: team.logo_url ?? null },
      note: team.logo_url ? did : `${did} · ${team.short_name?.trim() || team.name}`,
      figure,
      spoken: `${p.playerName}, ${team.name}, rating ${figure}: ${did.replace("*", " not out").replace("/", " for ")}`,
    };
  });
}
