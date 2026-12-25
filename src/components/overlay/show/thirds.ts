/**
 * What a lower third says when nothing has just happened: between two overs,
 * and while the match stands still. It follows from the over's number and the
 * figures alone, so every page says the same. Pure.
 */

import { strapAvailable } from "~/lib/overlay/strap-text";
import { winPredictorFromLive } from "~/lib/win-predictor";
import type { LiveMatchState } from "../types";
import type { Put } from "./types";

/** From so many runs on a stand, or a batter's innings, is worth a line. */
const STAND = 20;
const INNINGS = 15;

/** `odds`: both sides' chances in a chase, the projected score before it. */
type Saying = "target" | "odds" | "stand" | "batter" | "bowler";

const chasing = (s: LiveMatchState) => strapAvailable("target", s) && (s.runs_needed ?? 0) > 0;

/** What there is to say, the most telling first. */
function sayings(s: LiveMatchState, ballsPerOver: number): Saying[] {
  const best = Math.max(s.striker_runs ?? 0, s.non_striker_runs ?? 0);
  const can: Array<[Saying, boolean]> = [
    ["target", chasing(s)],
    ["odds", winPredictorFromLive(s, { ballsPerOver }) !== null],
    ["stand", (s.partnership_runs ?? 0) >= STAND && strapAvailable("partnership", s)],
    ["batter", best >= INNINGS],
    ["bowler", !!s.current_bowler_name && (s.bowler_balls ?? 0) >= ballsPerOver],
  ];
  return can.flatMap(([saying, says]) => (says ? [saying] : []));
}

/** Without a title the look draws it from the live row, richer than a line of words. */
const strap = (type: "target" | "win_predictor" | "partnership"): Put => ({
  kind: "strap",
  strap: { id: type, type, title: "", durationMs: -1 },
});

function putOf(saying: Saying, s: LiveMatchState): Put {
  switch (saying) {
    case "target":
      return strap("target");
    case "odds":
      return strap("win_predictor");
    case "stand":
      return strap("partnership");
    case "batter":
      return { kind: "view", view: (s.striker_runs ?? 0) >= (s.non_striker_runs ?? 0) ? "16" : "17" };
    case "bowler":
      return { kind: "view", view: "18" };
  }
}

/** Odd overs and even ones have nothing in common: never the same twice running. */
function betweenOvers(s: LiveMatchState, ballsPerOver: number): Saying | undefined {
  const odd = ((s.total_balls ?? 0) / ballsPerOver) % 2 === 1;
  const wanted: Saying[] = chasing(s)
    ? odd ? ["target"] : ["odds", "stand", "batter"]
    : odd ? ["stand", "odds"] : ["batter"];
  const can = sayings(s, ballsPerOver);
  return wanted.find((saying) => can.includes(saying));
}

export function thirdBetweenOvers(s: LiveMatchState, ballsPerOver: number): Put | null {
  const saying = betweenOvers(s, ballsPerOver);
  return saying ? putOf(saying, s) : null;
}

/** Another first after every ball, and last what was just said between the overs. */
export function quietThirds(s: LiveMatchState, ballsPerOver: number): Put[] {
  const balls = s.total_balls ?? 0;
  const said = balls % ballsPerOver === 0 ? betweenOvers(s, ballsPerOver) : undefined;
  const others = sayings(s, ballsPerOver).filter((saying) => saying !== said);
  const first = others.length ? balls % others.length : 0;
  return [...others.slice(first), ...others.slice(0, first), ...(said ? [said] : [])]
    .slice(0, 3)
    .map((saying) => putOf(saying, s));
}
