import { formatFowOvers, inningsInPlay } from "~/lib/cricket";
import { allInnings, type ReportBatter, type ReportBowler, type ReportInnings } from "~/lib/match-report";
import type { Innings, Match } from "~/lib/match-types";
import { bestStandOf, ordinal, standDataOf } from "~/lib/stands";
import { initialAndSurname } from "~/lib/surname";
import { scoreSaid } from "./card-words";
import { bpoOf, oversSaid, nameOf, plainOvers } from "./match-words";
import { decides } from "./turns";

/** Captain or keeper: " (c)" stands behind the name, "captain" is for who hears the row. */
export interface Role { mark: string; said: string }

/** A batter's row: on a scorecard how they got out, at the crease who faces. */
export type BatterRow = Pick<ReportBatter, "userId" | "name" | "runs" | "balls" | "fours" | "sixes" | "strikeRate">
  & Partial<Pick<ReportBatter, "notOut" | "dismissal" | "dismissalShort" | "detail">> & { facing?: boolean; role?: Role };

/** A bowler's row; while an innings is played, whether they bowl or wait at the other end. */
export type BowlerRow = Pick<ReportBowler, "userId" | "name" | "overs" | "maidens" | "runs" | "wickets" | "economy"> & { bowling?: boolean; role?: Role };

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

/**
 * The innings to open first: the one in play (at a break the one just over, which has something in it), or a finished match from its start.
 * `watched`: it was in play when it was opened, and keeps the innings it ended with.
 */
export function openInnings(match: Match, watched = false): ReportInnings | undefined {
  const all = allInnings(match);
  if (!watched && (match.status === "completed" || match.status === "abandoned")) return all[0];
  return all.filter((i) => i.batters.length > 0 || i.runs > 0).at(-1) ?? all[0];
}

/** Under the score: "20 ov · RR 7.39". A super over's rate says nothing. */
export const paceOf = (inn: ReportInnings, extra = false): string | null =>
  inn.forfeited ? null : [`${plainOvers(inn.overs)} ov`, !extra && inn.overs !== "0.0" && `RR ${inn.runRate}`].filter(Boolean).join(" · ");

/** The top of an innings' card in one sentence. */
export const inningsSaid = (inn: ReportInnings, note: string | null, won = false): string =>
  [inn.team.name, inn.forfeited ? inn.score : `${scoreSaid(inn.score)} in ${oversSaid(inn.overs)}`, note, won && "won"].filter(Boolean).join(", ");

/** Below an innings' best: "Extras 12 · Best stand 22 (18)". A stand that decided something is among the key moments, and not told twice. */
export function restOf(match: Match, inn: Innings, extras: number): string {
  const stand = bestStandOf(inn, inningsInPlay(match, inn));
  return [`Extras ${extras}`, stand && !decides(stand, inn) && `Best stand ${stand.runs} (${stand.balls})`].filter(Boolean).join(" · ");
}

/** A batter's row in one sentence, with how they were out in whole names. */
export const batterSaid = (b: BatterRow): string =>
  [
    b.name, b.role?.said, b.facing && "on strike", `${b.runs} off ${b.balls}`, count(b.fours, "four"), count(b.sixes, "six", "sixes"),
    b.balls > 0 && `strike rate ${b.strikeRate}`, b.detail?.outcome ?? b.dismissal,
  ].filter(Boolean).join(", ");

export const bowlerSaid = (b: BowlerRow): string =>
  [
    b.name, b.role?.said, b.bowling && "bowling", b.bowling === false && "from the other end", `${b.wickets} for ${b.runs} in ${oversSaid(b.overs)}`,
    b.maidens > 0 && count(b.maidens, "maiden"), b.overs !== "0.0" && `economy ${b.economy}`,
  ].filter(Boolean).join(", ");

/** The wickets as they fell, each leading to who was out. */
export function fallenOf(match: Match, inn: Innings): FallenRow[] {
  return [...(inn.fall_of_wickets ?? [])].sort((a, b) => a.wicket_number - b.wicket_number).map((f) => {
    const name = nameOf(match, f.batsman_out_id, f.batsman);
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
