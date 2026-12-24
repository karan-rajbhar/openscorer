import { ballsFromOvers, economyRate, formatMatchResult, strikeRate } from "~/lib/cricket";
import { shortDate } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import { playerAwardOf, type PlayerAward } from "~/lib/player-award";
import { bpoOf, oversSaid } from "./match-words";

/** What they did with the bat, or the ball. */
export interface AwardFigures {
  key: "bat" | "ball";
  big: string;
  /** Beside it on the page, in one line: "off 38 · 5 fours · SR 168.4". */
  row: string;
  /** On the picture: this below it, and the rest beside it by name. */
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

/** "1 four", "5 fours"; nothing for none. */
const some = (n: number, one: string) => (n > 0 ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
/** Where one line does not hold them, each stays whole: no "SR" at the end of one and "152.9" on the next. */
const inOneLine = (...parts: string[]) => parts.filter(Boolean).map((part) => part.replace(/ /g, "\u00a0")).join(" · ");

function battingOf(b: NonNullable<PlayerAward["batting"]>): AwardFigures {
  const under = `off ${b.balls}`;
  const rate = b.balls > 0 ? strikeRate(b.runs, b.balls) : "";
  const rest: AwardFigures["rest"] = [["Fours", `${b.fours}`], ["Sixes", `${b.sixes}`]];
  if (rate) rest.push(["Strike rate", rate]);
  return {
    key: "bat", big: `${b.runs}${b.notOut ? "*" : ""}`, under, rest,
    row: inOneLine(under, some(b.fours, "four"), b.sixes === 1 ? "1 six" : b.sixes > 0 ? `${b.sixes} sixes` : "", rate && `SR ${rate}`),
  };
}

function bowlingOf(b: NonNullable<PlayerAward["bowling"]>, bpo: number): AwardFigures {
  const balls = ballsFromOvers(Number(b.overs), bpo);
  const under = `in ${oversSaid(b.overs)}`;
  const economy = balls > 0 ? economyRate(b.runs, balls, bpo) : "";
  const rest: AwardFigures["rest"] = [];
  if (economy) rest.push(["Economy", economy]);
  if (b.maidens > 0) rest.push([b.maidens === 1 ? "Maiden" : "Maidens", `${b.maidens}`]);
  return { key: "ball", big: `${b.wickets}/${b.runs}`, under, rest, row: inOneLine(under, some(b.maidens, "maiden"), economy && `Econ ${economy}`) };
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
