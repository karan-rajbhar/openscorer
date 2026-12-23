import { formatBowlerOvers, sidesInBattingOrder } from "~/lib/cricket";
import { performersOf, ref, scoreFigures, type MatchSide } from "~/lib/match-lines";
import type { BowlingPerformance, Match, UserRef } from "~/lib/match-types";
import { bpoOf } from "./match-words";

/** A player with one figure: "64*", and "off 38" below it. */
export interface BestRow { id: string; by: "bat" | "ball"; name: string; url: string | null; figure: string; under: string; spoken: string }

export interface BestSide { team: Match["team1"]; score: string | null; rows: BestRow[] }

/** Somebody of the match by id: a live scorecard has their names, only the squads their photos. */
export function personOf(match: Match, id: string, known?: UserRef | null): { name: string; url: string | null } {
  const squad = [...(match.team1.team_players ?? []), ...(match.team2.team_players ?? [])].find((p) => p.user_id === id)?.user;
  return { name: known?.full_name || squad?.full_name || "Player", url: known?.avatar_url ?? squad?.avatar_url ?? null };
}

/** "4 overs", "3.3 overs", "1 over". */
export function oversIn(bowl: BowlingPerformance, bpo: number): string {
  const overs = formatBowlerOvers(bowl, bpo).replace(/\.0$/, "");
  return `${overs} ${overs === "1" ? "over" : "overs"}`;
}

/** Each side with its best with the bat and its best with the ball; none for a side that has nobody yet. */
export function bestOf(match: Match): BestSide[] {
  return (sidesInBattingOrder(match) as MatchSide[]).flatMap(({ team, innings, earlier }) => {
    const { bat, bowl } = performersOf(match, team.id);
    const rows: BestRow[] = [];
    if (bat) {
      const under = `off ${bat.balls_faced}`;
      rows.push({ id: bat.user_id, by: "bat", ...personOf(match, bat.user_id, bat.user), figure: `${bat.runs_scored}${bat.is_out ? "" : "*"}`, under, spoken: `${bat.runs_scored}${bat.is_out ? "" : " not out"} ${under}` });
    }
    if (bowl) {
      const overs = oversIn(bowl, bpoOf(match));
      rows.push({ id: bowl.user_id, by: "ball", ...personOf(match, bowl.user_id, bowl.user), figure: `${bowl.wickets_taken}/${bowl.runs_conceded}`, under: `in ${overs.replace(/overs?$/, "ov")}`, spoken: `${bowl.wickets_taken} for ${bowl.runs_conceded} in ${overs}` });
    }
    if (rows.length === 0) return [];
    return { team: team as Match["team1"], score: innings ? scoreFigures(ref(innings, bpoOf(match), earlier)) : null, rows };
  });
}
