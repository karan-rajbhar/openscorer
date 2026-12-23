import { formatFowOvers, inningsInPlay, teamName } from "~/lib/cricket";
import type { Innings, Match } from "~/lib/match-types";
import { inningsHeading, isTwoInningsMatch, lastMainInningsOf } from "~/lib/multi-innings";
import { ordinal, standDataOf } from "~/lib/stands";
import { initialAndSurname } from "~/lib/surname";
import { oversIn, personOf } from "./best";
import { bpoOf } from "./match-words";

/** Something a match turned on. */
export interface Turn {
  id: string;
  kind: "stand" | "collapse" | "bat" | "ball";
  title: string;
  note: string;
  /** Whose it is, when it is one player's. */
  playerId?: string;
}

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

/**
 * What decided a match, in the order it was played: each innings' best stand,
 * where a side fell apart, and the fifties and hauls. `told`: the figures the
 * page has already ("bat" or "ball" and the player's id). Every wicket by
 * itself is under Balls.
 */
export function turnsOf(match: Match, told: readonly string[] = []): Turn[] {
  const bpo = bpoOf(match);
  const innings = (match.innings ?? []).filter((i) => i.innings_number <= lastMainInningsOf(match)).sort((a, b) => a.innings_number - b.innings_number);
  return innings.flatMap((inn) => {
    const team = teamName(match, inn.team_id);
    const side = isTwoInningsMatch(match) ? `${team}, ${inningsHeading(match, inn).toLowerCase()}` : team;
    const turns: (Turn & { at: number })[] = [];
    const stand = standDataOf(inn, inningsInPlay(match, inn)).find((s) => s.best);
    if (stand && stand.runs >= Math.max(30, inn.total_runs / 4)) {
      turns.push({ id: `stand${inn.id}`, kind: "stand", at: stand.wicket, title: `${stand.names.map(initialAndSurname).join(" and ")} put on ${stand.runs}`, note: `${ordinal(stand.wicket)} wicket, off ${stand.balls} balls, for ${side}` });
    }
    const fall = collapseOf(inn);
    if (fall) {
      const { first, last, wickets, runs } = fall;
      const over = (f: typeof first) => formatFowOvers(f.overs_at_fall, bpo);
      turns.push({ id: `fall${inn.id}`, kind: "collapse", at: first.wicket_number, title: `${team} lost ${wickets} for ${runs}`, note: `From ${first.runs_at_fall}/${first.wicket_number - 1} to ${last.runs_at_fall}/${last.wicket_number}, overs ${over(first)} to ${over(last)}` });
    }
    for (const b of inn.batting_performances ?? []) {
      if (b.runs_scored < 50 || told.includes(`bat${b.user_id}`)) continue;
      turns.push({ id: `bat${inn.id}${b.user_id}`, kind: "bat", at: 20, playerId: b.user_id, title: `${personOf(match, b.user_id, b.user).name} ${b.runs_scored}${b.is_out ? "" : "*"} off ${b.balls_faced}`, note: `For ${side}` });
    }
    for (const b of inn.bowling_performances ?? []) {
      if (b.wickets_taken < 3 || told.includes(`ball${b.user_id}`)) continue;
      turns.push({ id: `ball${inn.id}${b.user_id}`, kind: "ball", at: 21, playerId: b.user_id, title: `${personOf(match, b.user_id, b.user).name} ${b.wickets_taken}/${b.runs_conceded} in ${oversIn(b, bpo)}`, note: `Against ${side}` });
    }
    return turns.sort((a, b) => a.at - b.at).map(({ at: _, ...turn }) => turn);
  });
}
