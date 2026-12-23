import { ballsFromOvers, economyRate, formatMatchResult, strikeRate } from "~/lib/cricket";
import { shortDate } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import { playerAwardOf, type PlayerAward } from "~/lib/player-award";
import { bpoOf } from "./match-words";

/** What they did with the bat, or the ball: one figure large, the rest beside it by name. */
export interface AwardFigures {
  key: "bat" | "ball";
  big: string;
  under: string;
  rest: [label: string, value: string][];
}

export interface Award extends PlayerAward {
  side: Match["team1"] | null;
  figures: AwardFigures[];
  /** "64* off 38 and 3/18 in 4 overs". */
  line: string;
  /** The same for a voice: "64 not out off 38 and 3 for 18 in 4 overs". */
  spoken: string;
}

/** "4.0" overs are 4. */
const plain = (overs: string) => overs.replace(/\.0$/, "");

function battingOf(b: NonNullable<PlayerAward["batting"]>): AwardFigures {
  const rest: AwardFigures["rest"] = [["Fours", `${b.fours}`], ["Sixes", `${b.sixes}`]];
  if (b.balls > 0) rest.push(["Strike rate", strikeRate(b.runs, b.balls)]);
  return { key: "bat", big: `${b.runs}${b.notOut ? "*" : ""}`, under: `off ${b.balls}`, rest };
}

function bowlingOf(b: NonNullable<PlayerAward["bowling"]>, bpo: number): AwardFigures {
  const overs = plain(b.overs);
  const balls = ballsFromOvers(Number(b.overs), bpo);
  const rest: AwardFigures["rest"] = [];
  if (balls > 0) rest.push(["Economy", economyRate(b.runs, balls, bpo)]);
  if (b.maidens > 0) rest.push([b.maidens === 1 ? "Maiden" : "Maidens", `${b.maidens}`]);
  return { key: "ball", big: `${b.wickets}/${b.runs}`, under: `in ${overs} ${overs === "1" ? "over" : "overs"}`, rest };
}

/** The player of a finished match; null without one. */
export function awardOf(match: Match): Award | null {
  const award = match.status === "completed" ? playerAwardOf(match) : null;
  if (!award) return null;
  const figures = [award.batting && battingOf(award.batting), award.bowling && bowlingOf(award.bowling, bpoOf(match))].filter((f) => f !== null);
  const line = figures.map((f) => `${f.big} ${f.under}`).join(" and ");
  return {
    ...award,
    side: [match.team1, match.team2].find((t) => t.name === award.team) ?? null,
    figures,
    line,
    spoken: line.replace("*", " not out").replace("/", " for "),
  };
}

/** What goes below the player on their picture: the match, how it ended, when and where. */
export const awardMatch = (match: Match): { teams: string; result: string; foot: string } => ({
  teams: `${match.team1.name} v ${match.team2.name}`,
  result: formatMatchResult(match),
  foot: [shortDate(match.scheduled_at ?? match.actual_start_time), match.venue?.trim()].filter(Boolean).join(" · "),
});

/** Sent with the link when there is no picture. */
export const awardMessage = (award: Award): string => `Player of the match: ${award.name}${award.line ? `, ${award.line}` : ""}`;
