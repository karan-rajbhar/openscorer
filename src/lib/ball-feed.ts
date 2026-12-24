import { outcomeOf } from "~/lib/ball-words";
import { deliveryKind, deliveryLabel, deliveryLabelKind, isCaughtAndBowled, isWicketFall, oversFromBalls } from "~/lib/cricket";
import { howOut } from "~/lib/dismissal-detail";
import { batterCreditOf, bowlerConcedes, isLegalDelivery, NON_BOWLER_DISMISSALS, type BallInput, type RecomputeInput } from "~/lib/firebase/scoring/recompute";
import { ballsPerOverOf, bySeq } from "~/lib/firebase/scorecard";
import { inningsBalls } from "~/lib/match-charts";
import { allInnings, countsForInnings } from "~/lib/match-report";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import { inningsHeading, isTwoInningsMatch, lastMainInningsOf } from "~/lib/multi-innings";
import { initialAndSurname } from "~/lib/surname";

/** One ball, or what happened between two, as a line of the feed. */
export interface FeedBall {
  id: string;
  /** "11.4"; null between balls. */
  place: string | null;
  kind: ReturnType<typeof deliveryKind>;
  label: string;
  /** "J Stone to A Mehta"; null when nobody bowled. */
  who: string | null;
  /** "Four", "Out, caught by Sam Field". */
  said: string;
  note: string | null;
  /** A batter is out: more than one ball among many. */
  wicket: boolean;
  /** Who left, with what they had: "A Mehta 37 off 29". */
  left: string | null;
  /** "A Mehta reached 50 off 31 balls". */
  reached: string | null;
  /** "87/3" once it was bowled; null when the log does not say for sure. */
  score: string | null;
  /** All of it in one sentence, for who does not see it. */
  spoken: string;
}

/** What an over is remembered for, in a line of its own. */
export interface OverEvent {
  /** What stands before it: "W", "50", "rh", "p5". */
  mark: string;
  kind: "wicket" | "milestone" | "quiet";
  /** "A Mehta 37 off 29, caught by S Field", "5 penalty runs". */
  text: string;
}

export interface FeedOver {
  /** The first is 1. */
  over: number;
  runs: number;
  /** "9 runs, 1 wicket", "Maiden". */
  sum: string;
  /** "87/3" at its end, or so far. */
  score: string | null;
  /** "J Stone 2/18 (3)": two when one left the over injured. */
  bowlers: string;
  /** The latest on top. */
  balls: FeedBall[];
  /** Who got out first, then a fifty or a hundred, then the rest. */
  events: OverEvent[];
  spoken: string;
}

const count = (n: number | string, one: string) => `${n} ${one}${Number(n) === 1 ? "" : "s"}`;
const outLoud = (score: string) => score.replace("/", " for ");
const short = (p: BallEvent["batsman"]) => initialAndSurname(p?.full_name) || "Batter";
const RANK = { wicket: 0, milestone: 1, quiet: 2 };

/** What an over brought, read out: `events` only where nothing else tells them. */
const overOutLoud = (o: Pick<FeedOver, "sum" | "score" | "bowlers">, events: OverEvent[] = []) =>
  [o.sum, o.score && outLoud(o.score), ...events.map((e) => e.text), o.bowlers.replace(/(\d)\/(\d)/g, "$1 for $2").replace(/ \((\d[\d.]*)\)/g, (_, n: string) => ` in ${count(n, "over")}`)].filter(Boolean).join(". ");

/** The reason a scorer gave, without the words the server puts around it: those are in `said`. */
function noteOf(b: BallEvent, between: boolean): string | null {
  const text = b.commentary?.trim() || null;
  if (!text || !between) return text;
  return (/^Player retired \w+(?:: (.*))?$/.exec(text) ?? /\((.*)\)$/.exec(text) ?? [text, text])[1]?.trim() || null;
}

/** The balls of each over, in the order they were bowled. */
function oversIn(balls: BallEvent[], done: boolean): BallEvent[][] {
  const by = new Map<number, BallEvent[]>();
  for (const b of balls) by.set(b.over_number, [...(by.get(b.over_number) ?? []), b]);
  const overs = [...by.entries()].sort(([a], [b]) => a - b).map(([, its]) => its);
  // Runs awarded after the last ball are not an over of their own.
  if (done && overs.length > 1 && !overs.at(-1)!.some(isBowled)) overs.splice(-2, 2, overs.slice(-2).flat());
  return overs;
}

const isBowled = (b: BallEvent) => deliveryLabelKind(deliveryLabel(b)) !== "event";

/** `whole`: every ball is there, so everybody's figures can be counted along. */
interface Start { runs: number; wickets: number; whole: boolean }

/**
 * What stood on the board before the first ball of the log. All of it logged:
 * nothing. Only its beginning is missing, and the innings is over: what the
 * innings' total leaves. Anything else is not known, and no score is better
 * than a wrong one.
 */
function startOf(match: Match, inn: Innings, overs: BallEvent[][]): Start | null {
  const bpo = ballsPerOverOf(match);
  const first = overs[0]?.find(isBowled);
  if (!first) return { runs: 0, wickets: 0, whole: true };
  const begins = first.over_number === 0 && first.ball_number <= 1;
  const full = (its: BallEvent[]) => {
    const legal = its.filter(isLegalDelivery).length;
    return legal === bpo || (!!match.max_balls_per_over && legal < bpo && its.filter(isBowled).length >= match.max_balls_per_over);
  };
  const numbers = overs.map((its) => its[0]!.over_number);
  const inARow = numbers.every((n, i) => n === numbers[0]! + i);
  const even = inARow && overs.slice(begins ? 0 : 1, -1).every(full);
  if (begins && even) return { runs: 0, wickets: 0, whole: true };
  if (!inn.is_completed) return null;
  const own = overs.flat().filter((b) => countsForInnings(b, inn));
  const runs = inn.total_runs - own.reduce((n, b) => n + b.runs_scored + (b.extras || 0), 0);
  const wickets = inn.total_wickets - own.filter(isWicketFall).length;
  const adds = runs === 0 && wickets === 0;
  const whole = adds && own.filter(isLegalDelivery).length === inn.total_balls;
  return adds || (!begins && even && runs >= 0 && wickets >= 0) ? { runs, wickets, whole } : null;
}

/** An innings as it is told: every over with its balls, the latest on top. */
export function feedOf(match: Match, inn: Innings, log: BallEvent[] | null | undefined): FeedOver[] {
  const bpo = ballsPerOverOf(match);
  const overs = oversIn([...inningsBalls(inn, log)].sort(bySeq), inn.is_completed);
  const start = startOf(match, inn, overs);
  const whole = start?.whole ?? false;
  const total = { runs: start?.runs ?? 0, wickets: start?.wickets ?? 0 };
  const batters = new Map<string, { runs: number; balls: number }>();
  const bowlers = new Map<string, { runs: number; balls: number; wickets: number }>();
  const batterOf = (id: string) => batters.get(id) ?? batters.set(id, { runs: 0, balls: 0 }).get(id)!;
  const bowlerOf = (id: string) => bowlers.get(id) ?? bowlers.set(id, { runs: 0, balls: 0, wickets: 0 }).get(id)!;

  /** "37 off 29", as it stood then; from the scorecard when the log cannot say. */
  const had = (id: string | null | undefined): string | null => {
    const card = inn.batting_performances?.find((p) => p.user_id === id && p.is_out);
    const of = id && whole ? batterOf(id) : card && { runs: card.runs_scored, balls: card.balls_faced };
    return of ? `${of.runs} off ${of.balls}` : null;
  };

  const ballOf = (b: BallEvent, events: OverEvent[]): FeedBall => {
    const ball = b as unknown as BallInput;
    const own = countsForInnings(b, inn);
    const bowled = isBowled(b);
    if (own) total.runs += b.runs_scored + (b.extras || 0);
    if (isWicketFall(b)) total.wickets += 1;
    let reached: string | null = null;
    if (b.batsman_id && b.bowler_id && bowled) {
      const credit = batterCreditOf(match as RecomputeInput["match"], ball);
      const at = batterOf(b.batsman_id);
      at.runs += credit.runs;
      at.balls += credit.faced ? 1 : 0;
      const mark = Math.floor(at.runs / 50) * 50;
      if (whole && mark > at.runs - credit.runs) {
        reached = `${short(b.batsman)} reached ${mark} off ${count(at.balls, "ball")}`;
        events.push({ mark: `${mark}`, kind: "milestone", text: reached });
      }
      const by = bowlerOf(b.bowler_id);
      by.runs += bowlerConcedes(b);
      by.balls += isLegalDelivery(b) ? 1 : 0;
      if (b.is_wicket && !NON_BOWLER_DISMISSALS.has(b.dismissal_type ?? "")) by.wickets += 1;
    }
    const gone = b.is_wicket ? (b.dismissed_player_id ?? b.batsman_id) : null;
    const figures = gone ? had(gone) : null;
    // `said` names whoever is not the batter facing, or left between balls.
    const facing = bowled && gone === b.batsman_id;
    const left = figures && (facing ? `${initialAndSurname(b.batsman?.full_name) || "Batter"} ${figures}` : figures);
    const score = start ? `${total.runs}/${total.wickets}` : null;
    const place = bowled ? `${b.over_number}.${b.ball_number}` : null;
    const said = own ? outcomeOf(b) : `${outcomeOf(b)} to ${inn.team_id === match.team1_id ? match.team2.name : match.team1.name}`;
    const note = noteOf(b, !bowled);
    const name = (p: BallEvent["batsman"], none: string) => p?.full_name || none;
    const wicket = isWicketFall(b);
    if (b.is_wicket) {
      const who = short(b.dismissed_player ?? (gone === b.batsman_id ? b.batsman : null));
      const how = howOut(b.dismissal_type, initialAndSurname(b.fielder?.full_name) || null, isCaughtAndBowled(b.dismissal_type, b.fielder_id, b.bowler_id));
      events.push({ mark: wicket ? "W" : deliveryLabel(b), kind: wicket ? "wicket" : "quiet", text: `${figures ? `${who} ${figures}` : who}, ${how}` });
    } else if (!bowled) events.push({ mark: deliveryLabel(b), kind: "quiet", text: said });
    return {
      id: b.id,
      place, kind: deliveryKind(b), label: deliveryLabel(b), said, note, wicket, left, reached, score,
      who: bowled ? `${initialAndSurname(b.bowler?.full_name) || "Bowler"} to ${initialAndSurname(b.batsman?.full_name) || "Batter"}` : null,
      spoken: [
        place && `Ball ${place}`,
        bowled && `${name(b.bowler, "Bowler")} to ${name(b.batsman, "Batter")}`,
        said, left, reached, wicket && score && outLoud(score), note,
      ].filter(Boolean).join(". "),
    };
  };

  return overs.map((its): FeedOver => {
    const over = its[0]!.over_number + 1;
    const before = { ...total };
    const events: OverEvent[] = [];
    const balls = its.map((b) => ballOf(b, events));
    const runs = total.runs - before.runs;
    const wickets = total.wickets - before.wickets;
    const legal = its.filter(isLegalDelivery).length;
    const names = new Map(its.filter(isBowled).flatMap((b) => (b.bowler_id ? [[b.bowler_id, initialAndSurname(b.bowler?.full_name) || "Bowler"] as const] : [])));
    // An over cut short at the most balls it may have counts as a whole one.
    const last = its.filter(isBowled).at(-1)?.bowler_id;
    if (last && match.max_balls_per_over && legal < bpo && its.filter(isBowled).length >= match.max_balls_per_over) bowlerOf(last).balls += bpo - legal;
    const said = [...names].map(([id, name]) => {
      const of = bowlerOf(id);
      return whole ? `${name} ${of.wickets}/${of.runs} (${oversFromBalls(of.balls, bpo).replace(".0", "")})` : name;
    }).join(", ");
    const sum = runs === 0 && legal >= bpo && names.size === 1
      ? `Maiden${wickets ? `, ${count(wickets, "wicket")}` : ""}`
      : [count(runs, "run"), wickets && count(wickets, "wicket")].filter(Boolean).join(", ");
    const score = start ? `${total.runs}/${total.wickets}` : null;
    return {
      over, runs, sum, score, bowlers: said, balls: balls.reverse(),
      events: events.sort((a, b) => RANK[a.kind] - RANK[b.kind]),
      spoken: `Over ${over}. ${overOutLoud({ sum, score, bowlers: said })}`,
    };
  }).reverse();
}

/** An innings by the number of its over: what a chart tells of one at a touch. */
export type OverStories = ReadonlyMap<number, FeedOver>;

export const storiesOf = (match: Match, inn: Innings, log: BallEvent[] | null | undefined): OverStories =>
  new Map(feedOf(match, inn, log).map((o) => [o.over, o]));

/** An over of a chart read out, every side that batted in it: there nothing else tells its balls. */
export const spokenOver = (over: number, sides: readonly { name: string; stories: OverStories }[]): string =>
  [`Over ${over}`, ...sides.flatMap(({ name, stories }) => {
    const o = stories.get(over);
    return o ? [`${name}: ${overOutLoud(o, o.events)}. Balls: ${o.balls.map((b) => b.label).reverse().join(", ")}`] : [];
  })].join(". ");

export type FeedFilter = "all" | "boundaries" | "wickets";

/** The balls a filter leaves, the latest on top. */
export const chosenBalls = (feed: FeedOver[], filter: Exclude<FeedFilter, "all">): FeedBall[] =>
  feed.flatMap((o) => o.balls).filter((b) => (filter === "wickets" ? b.wicket : b.kind === "four" || b.kind === "six"));

export interface InningsChoice { id: string; label: string }

/** The innings side by side: "RTG 156/7", "RTG 2nd 180/4" in a Test, "RTG super over 12/1". */
export function inningsChoices(match: Match): InningsChoice[] {
  const numbers = new Map((match.innings ?? []).map((i) => [i.id, i]));
  return allInnings(match).map((i) => {
    const inn = numbers.get(i.id)!;
    const extra = inn.innings_number - lastMainInningsOf(match);
    const which = extra > 2 ? `super over ${Math.ceil(extra / 2)}` : extra > 0 ? inningsHeading(match, inn).toLowerCase() : isTwoInningsMatch(match) && inn.innings_number > 2 ? "2nd" : null;
    return { id: i.id, label: [i.team.shortName?.trim() || i.team.name, which, i.score].filter(Boolean).join(" ") };
  });
}
