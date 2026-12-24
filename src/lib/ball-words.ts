/**
 * One ball in words, for the match page's Balls tab on the site and in the
 * phone app: "Four", "Out, caught by Smith".
 */
import { formatDismissalType, formatExtraType } from "~/lib/cricket";
import { howOut } from "~/lib/dismissal-detail";
import { noBallByesOf } from "~/lib/firebase/scoring/recompute";
import type { BallEvent } from "~/lib/match-types";

const runsOf = (b: BallEvent) => b.runs_scored + (b.extras || 0);

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "No ball, four off the bat", "No ball, 2 byes": more than the one run. */
function noBallInWords(b: BallEvent): string {
  const byes = noBallByesOf(b);
  if (byes?.runs) return `No ball, ${count(byes.runs, byes.kind === "bye" ? "bye" : "leg bye")}`;
  const off = b.runs_scored;
  if (!off) return "No ball";
  return `No ball, ${off === 4 ? "four" : off === 6 ? "six" : count(off, "run")} off the bat`;
}

/** "Four", "2 runs", "1 run, wide", "2 leg byes": what the ball brought. */
function runsInWords(b: BallEvent): string {
  switch (b.extra_type) {
    case "no_ball":
      return noBallInWords(b);
    case "bye":
      return count(runsOf(b), "bye");
    case "leg_bye":
      return count(runsOf(b), "leg bye");
    case "penalty":
    case "bonus":
      return count(runsOf(b), `${b.extra_type} run`);
  }
  if (!b.extra_type && b.runs_scored === 4) return "Four";
  if (!b.extra_type && b.runs_scored === 6) return "Six";
  const runs = runsOf(b);
  const words = runs === 0 ? "No run" : count(runs, "run");
  return b.extra_type ? `${words}, ${formatExtraType(b.extra_type).toLowerCase()}` : words;
}

/**
 * "Out, caught by Smith"; when the batter out is not the one facing (a run
 * out at the other end), by name: "Rohit run out (Smith)".
 */
function outInWords(b: BallEvent): string {
  const how = howOut(
    b.dismissal_type,
    b.fielder?.full_name ?? null,
    Boolean(b.fielder_id) && b.fielder_id === b.bowler_id,
  );
  return b.dismissed_player_id && b.dismissed_player_id !== b.batsman_id
    ? `${b.dismissed_player?.full_name ?? "The non-striker"} ${how}`
    : `Out, ${how}`;
}

/**
 * What happened, in words: "Four", "Out, caught by Smith", "3 runs. Out, run
 * out (Smith)". A retirement is not a dismissal: "Rohit retired hurt".
 */
export function outcomeOf(b: BallEvent): string {
  if (b.dismissal_type === "retired_hurt" || b.dismissal_type === "retired_out") {
    const who = b.dismissed_player?.full_name ?? b.batsman?.full_name ?? "Batter";
    return `${who} ${formatDismissalType(b.dismissal_type).toLowerCase()}`;
  }
  if (!b.is_wicket) return runsInWords(b);
  return runsOf(b) > 0
    ? `${runsInWords(b)}. ${outInWords(b)}`
    : outInWords(b);
}
