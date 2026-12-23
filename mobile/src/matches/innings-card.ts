import { formatFowOvers, inningsInPlay } from "~/lib/cricket";
import { allInnings, type ReportBatter, type ReportInnings } from "~/lib/match-report";
import type { Innings, Match } from "~/lib/match-types";
import { ordinal, standDataOf } from "~/lib/stands";
import { initialAndSurname } from "~/lib/surname";
import { personOf } from "./best";
import { bpoOf } from "./match-words";

export interface FallenRow { id: string; name: string; score: string; over: string; spoken: string }

export interface StandRow {
  key: string;
  /** "1st": the wicket it was for. */
  wicket: string;
  /** "A Mehta 20 · L Brook 12". */
  names: string;
  /** "34", or "34*" when neither got out. */
  runs: string;
  balls: number;
  /** Runs of the one, the other, and extras: how the bar is split. */
  parts: number[];
  /** Of the best stand's length, from 0 to 1. */
  length: number;
  spoken: string;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The innings to open first: the one in play (at a break the one just over, which has something in it), or a finished match from its start. */
export function openInnings(match: Match): ReportInnings | undefined {
  const all = allInnings(match);
  if (match.status === "completed" || match.status === "abandoned") return all[0];
  return all.filter((i) => i.batters.length > 0 || i.runs > 0).at(-1) ?? all[0];
}

/** Under the team's name: "2nd innings · Run rate 7.39 · Target 156". */
export const paceOf = (inn: ReportInnings, many: boolean): string =>
  [many && inn.heading, !inn.forfeited && `Run rate ${inn.runRate}`, inn.target && `Target ${inn.target}`].filter(Boolean).join(" · ");

/** A batter's row in one sentence, with how they were out in whole names. */
export const batterSaid = (b: ReportBatter): string =>
  [b.name, `${b.runs} off ${b.balls}`, count(b.fours, "four"), count(b.sixes, "six", "sixes"), b.detail?.outcome ?? b.dismissal].join(", ");

/** The wickets as they fell, each leading to who was out. */
export function fallenOf(match: Match, inn: Innings): FallenRow[] {
  return [...(inn.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number).map((f) => {
    const { name } = personOf(match, f.batsman_out_id, f.batsman);
    const over = formatFowOvers(f.overs_at_fall, bpoOf(match));
    return { id: f.batsman_out_id, name, score: `${f.runs_at_fall}/${f.wicket_number}`, over, spoken: `Wicket ${f.wicket_number}, ${name}, at ${f.runs_at_fall}, over ${over}` };
  });
}

/** Who batted together, and what each of them made of it. */
export function standsOf(match: Match, inn: Innings): StandRow[] {
  const stands = standDataOf(inn, inningsInPlay(match, inn));
  const best = Math.max(1, ...stands.map((s) => s.runs));
  return stands.map((s) => {
    const own = s.shares?.map((x) => x.runs);
    const open = s.live || s.unbroken;
    const both = s.names.map((n, i) => (own ? `${n} ${own[i]}` : n));
    return {
      key: s.key,
      wicket: ordinal(s.wicket),
      names: s.names.map((n, i) => [initialAndSurname(n), own?.[i]].filter((x) => x !== undefined).join(" ")).join(" · "),
      runs: `${s.runs}${open ? "*" : ""}`,
      balls: s.balls,
      parts: own ? [...own, Math.max(0, s.runs - own[0]! - own[1]!)] : [s.runs],
      length: s.runs / best,
      spoken: [`${ordinal(s.wicket)} wicket`, `${s.runs} off ${s.balls}`, ...both, s.live ? "still in" : s.unbroken ? "unbroken" : s.ending].filter(Boolean).join(", "),
    };
  });
}
