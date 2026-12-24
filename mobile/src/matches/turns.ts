import type { StandData } from "~/components/ds/partnership";
import { formatBowlerOvers, formatFowOvers, inningsInPlay, teamName } from "~/lib/cricket";
import { inningsBestOf } from "~/lib/innings-best";
import type { Innings, Match } from "~/lib/match-types";
import { inningsHeading, isTwoInningsMatch, lastMainInningsOf } from "~/lib/multi-innings";
import { bestStandOf, ordinal } from "~/lib/stands";
import { initialAndSurname } from "~/lib/surname";
import { bpoOf, oversSaid, nameOf } from "./match-words";

/** Something a match turned on. */
export interface Turn {
  id: string;
  kind: "stand" | "collapse" | "bat" | "ball";
  title: string;
  note: string;
  /** How much it decided, in runs or what a wicket is worth. */
  weight: number;
  /** Whose it is, when it is one player's. */
  playerId?: string;
}

const PER_WICKET = 20;

/** The most wickets a side lost for few runs, three at the least: 5 for 18, from 88/2 to 106/7. */
export function collapseOf(inn: Innings) {
  const fell = [...(inn.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number);
  let worst: { wickets: number; runs: number; first: (typeof fell)[number]; last: (typeof fell)[number] } | null = null;
  for (const [i, first] of fell.entries()) {
    for (const [k, last] of fell.slice(i + 2).entries()) {
      const wickets = k + 3;
      const runs = last.runs_at_fall - first.runs_at_fall;
      if (runs > 6 * (wickets - 1)) continue;
      if (!worst || wickets > worst.wickets || (wickets === worst.wickets && runs < worst.runs)) worst = { wickets, runs, first, last };
    }
  }
  return worst;
}

/** A stand that made much of an innings. */
export const decides = (stand: StandData, inn: Innings) => stand.runs >= Math.max(30, inn.total_runs / 4);

/**
 * What decided a match, in the order it was played: each innings' best stand,
 * and where a side fell apart. A fifty or a haul only of somebody who is not
 * among the innings' best, whose figures the page has already. Every wicket by
 * itself is under Balls.
 */
export function turnsOf(match: Match): Turn[] {
  const bpo = bpoOf(match);
  const named = new Map(inningsBestOf(match).map((b) => [b.inn.id, new Set([...b.batters, ...b.bowlers].map((p) => p.userId))]));
  const innings = (match.innings ?? []).filter((i) => i.innings_number <= lastMainInningsOf(match)).sort((a, b) => a.innings_number - b.innings_number);
  return innings.flatMap((inn) => {
    const team = teamName(match, inn.team_id);
    const which = isTwoInningsMatch(match) ? `, ${inningsHeading(match, inn).toLowerCase()}` : "";
    const side = `${team}${which}`;
    const playing = inningsInPlay(match, inn);
    const news = (id: string, inPlay?: boolean | null) => !(playing && inPlay) && !named.get(inn.id)?.has(id);
    const turns: (Turn & { at: number })[] = [];
    const stand = bestStandOf(inn, playing);
    // The two still in are told above, with their runs so far.
    if (stand && !stand.live && decides(stand, inn)) {
      turns.push({ id: `stand${inn.id}`, kind: "stand", at: stand.wicket, weight: stand.runs, title: `${stand.names.map(initialAndSurname).join(" and ")} put on ${stand.runs}`, note: `${ordinal(stand.wicket)} wicket, off ${stand.balls} balls, for ${side}` });
    }
    const fall = collapseOf(inn);
    if (fall) {
      const { first, last, wickets, runs } = fall;
      const over = (f: typeof first) => formatFowOvers(f.overs_at_fall, bpo);
      turns.push({ id: `fall${inn.id}`, kind: "collapse", at: first.wicket_number, weight: wickets * PER_WICKET, title: `${team} lost ${wickets} for ${runs}`, note: `From ${first.runs_at_fall}/${first.wicket_number - 1} to ${last.runs_at_fall}/${last.wicket_number}, overs ${over(first)} to ${over(last)}${which}` });
    }
    for (const b of inn.batting_performances ?? []) {
      if (b.runs_scored < 50 || !news(b.user_id, b.is_current_batsman)) continue;
      turns.push({ id: `bat${inn.id}${b.user_id}`, kind: "bat", at: 20, weight: b.runs_scored, playerId: b.user_id, title: `${nameOf(match, b.user_id, b.user)} ${b.runs_scored}${b.is_out ? "" : "*"} off ${b.balls_faced}`, note: `For ${side}` });
    }
    for (const b of inn.bowling_performances ?? []) {
      if (b.wickets_taken < 3 || !news(b.user_id, b.is_current_bowler)) continue;
      turns.push({ id: `ball${inn.id}${b.user_id}`, kind: "ball", at: 21, weight: b.wickets_taken * PER_WICKET, playerId: b.user_id, title: `${nameOf(match, b.user_id, b.user)} ${b.wickets_taken}/${b.runs_conceded} in ${oversSaid(formatBowlerOvers(b, bpo))}`, note: `Against ${side}` });
    }
    return turns.sort((a, b) => a.at - b.at).map(({ at: _, ...turn }) => turn);
  });
}

/** Those that decided most, still in the order they came. */
export function chiefTurns(turns: Turn[], most = 5): Turn[] {
  const chief = new Set([...turns].sort((a, b) => b.weight - a.weight).slice(0, most));
  return turns.filter((t) => chief.has(t));
}
