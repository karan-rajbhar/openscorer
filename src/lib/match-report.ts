import { isDecidingInnings } from "~/lib/firebase/scoring/result";
import {
  dayLine,
  daysOf,
  inningsHeading,
  inningsScoreText,
  isForfeited,
  isTwoInningsMatch,
  sideScoreText,
  standingLine,
} from "~/lib/multi-innings";
import type { Match } from "./match-types";
import { shortDate, timeOfDay } from "~/lib/dates";
import {
  ballFaced,
  bowlerConcedes,
  isLegalDelivery,
  NON_BOWLER_DISMISSALS,
  penaltyCountsFor,
} from "./firebase/scoring/recompute";

/** The match's balls-faced rules (null: the Laws' convention). */
type FacedRules = Parameters<typeof ballFaced>[0];
import { dismissalDetailOf, type DismissalDetail } from "./dismissal-detail";
import { playerAwardOf, type PlayerAward } from "./player-award";
import { initialAndSurname } from "./surname";
import {
  bowlerEconomy,
  byBattingOrder,
  chaseLine,
  deliveryKind,
  deliveryLabel,
  dismissalText,
  displayStatusOf,
  formatBowlerOvers,
  formatDecimalOvers,
  formatFowOvers,
  formatMatchResult,
  goingOn,
  inningsBalls,
  isWicketFall,
  oversFromBalls,
  runRate,
  scoreLine,
  sidesInBattingOrder,
  strikeRate,
  teamName,
  topBatters,
  topBowlers,
  matchFormatLabel,
  overWord,
  namedFormat,
  rankPlayersByImpact,
  type PlayerImpactScore,
  tossSentence,
} from "./cricket";

// ---------------------------------------------------------------------------
// Shareable summary image
// ---------------------------------------------------------------------------

export interface ExportBatter {
  name: string;
  userId?: string | null;
  runs: number;
  balls: number;
  notOut: boolean;
  sr: string;
}

export interface ExportBowler {
  name: string;
  userId?: string | null;
  /** Cricket overs notation, e.g. "3.4". */
  overs: string;
  runs: number;
  wickets: number;
  econ: string;
}

/**
 * One side's innings, as a scorecard pairs them: its score, its top batters
 * and the bowlers who bowled at them, who play for the other side.
 */
export interface ExportTeamStats {
  name: string;
  shortName: string;
  scoreLine: string;
  batters: ExportBatter[];
  bowlers: ExportBowler[];
  /** The side `bowlers` play for. */
  bowlingSide: string;
  /** The other side won: two sides of one club may have the same name. */
  lost: boolean;
}

export interface MatchExportSummary {
  title: string;
  format: string;
  venue?: string | null;
  playedAt?: string | null;
  /** Being played: the image says "Live" and where it stands, not a result. */
  live: boolean;
  /** The result; while live, where the match stands (see `matchSituation`). */
  result: string;
  /** Who goes through from a match nobody won: apart, as a long result is cut. */
  on: string | null;
  matchUrl: string;
  team1: ExportTeamStats;
  team2: ExportTeamStats;
  playerOfTheMatch?: string | null;
}

export function buildExportSummary(
  match: Match,
  matchUrl: string,
): MatchExportSummary {
  // In batting order: the side that batted first is shown first.
  const [first, second] = sidesInBattingOrder(match);
  const bpo = match.balls_per_over || 6;
  const inningsStats = (
    { team, innings: latest, earlier }: typeof first,
    bowling: typeof first,
  ): ExportTeamStats => {
    // A Test: the side's figures from both its innings, each player once
    // with their best innings; its score "245 & 180/4 (52.3)".
    const both = latest ? [...earlier, latest] : [];
    const innings =
      latest && earlier.length
        ? {
            ...latest,
            batting_performances: bestOfEach(
              both.flatMap((i) => i.batting_performances ?? []),
              (a, b) => (b.runs_scored ?? 0) - (a.runs_scored ?? 0),
            ),
            bowling_performances: bestOfEach(
              both.flatMap((i) => i.bowling_performances ?? []),
              (a, b) =>
                (b.wickets_taken ?? 0) - (a.wickets_taken ?? 0) ||
                (a.runs_conceded ?? 0) - (b.runs_conceded ?? 0),
            ),
          }
        : latest;
    return {
    name: team.name,
    shortName: team.short_name ?? team.name.slice(0, 3).toUpperCase(),
    scoreLine: [
      ...earlier.map((i) => `${inningsScoreText(i)} & `),
      // "450/7d (98.2)" for a declaration.
      scoreLine(latest, bpo).replace(/^(\d+\/\d+)/, (s) =>
        latest?.declared && !isForfeited(latest) ? `${s}d` : s,
      ),
    ].join(""),
    batters: topBatters(innings).map((b) => ({
      name: b.user?.full_name ?? "—",
      userId: b.user_id ?? null,
      runs: b.runs_scored ?? 0,
      balls: b.balls_faced ?? 0,
      notOut: !b.is_out,
      sr: strikeRate(b.runs_scored, b.balls_faced),
    })),
    bowlers: topBowlers(innings).map((b) => ({
      name: b.user?.full_name ?? "—",
      userId: b.user_id ?? null,
      overs: formatBowlerOvers(b, bpo),
      runs: b.runs_conceded ?? 0,
      wickets: b.wickets_taken ?? 0,
      econ: bowlerEconomy(b, bpo),
    })),
    bowlingSide: bowling.team.name,
    lost: Boolean(match.winning_team_id) && match.winning_team_id !== team.id,
    };
  };

  return {
    title: match.title,
    format: matchFormatLabel(match, "ov"),
    venue: match.venue,
    playedAt: match.scheduled_at
      ? `${shortDate(match.scheduled_at)}, ${timeOfDay(match.scheduled_at)}`
      : null,
    live: isLive(match),
    result: matchSituation({ ...match, through: null }),
    on: goingOn(match),
    matchUrl,
    team1: inningsStats(first, second),
    team2: inningsStats(second, first),
    playerOfTheMatch: match.player_of_the_match?.full_name ?? null,
  };
}


/** Each player's best row by `order` (a Test side's two innings). */
function bestOfEach<T extends { user_id: string }>(
  rows: T[],
  order: (a: T, b: T) => number,
): T[] {
  const seen = new Set<string>();
  return [...rows].sort(order).filter((r) => {
    if (seen.has(r.user_id)) return false;
    seen.add(r.user_id);
    return true;
  });
}

const isLive = (match: Pick<Match, "status">) =>
  match.status === "live" || match.status === "innings_break";

/**
 * Where a match stands, in a line: the result once it is over; while it is
 * live, the chase ("Warriors need 40 runs from 30 balls") or who is batting
 * and at what rate.
 */
export function matchSituation(match: Match): string {
  if (!isLive(match)) {
    return (
      formatMatchResult(match) ||
      (match.status === "abandoned" ? "Match abandoned" : "Match completed")
    );
  }
  const inn =
    match.innings?.find((i) => i.innings_number === match.current_innings) ??
    match.innings?.at(-1);
  if (!inn) return "Live";
  const bpo = match.balls_per_over || 6;
  const batting = teamName(match, inn.team_id);
  const balls = inningsBalls(inn, bpo);
  // A Test: the day, then the lead, deficit or chase.
  if (isTwoInningsMatch(match) && (balls > 0 || inn.innings_number > 1)) {
    const where = inn.target_runs
      ? chaseLine(match, inn, batting, bpo)
      : standingLine(match.innings ?? [], inn, batting);
    return [dayLine(match), where].filter(Boolean).join(" · ") || "Live";
  }
  // The chase over the overs it has (a DLS revision's included).
  const chase = chaseLine(match, inn, batting, bpo);
  if (displayStatusOf(match) === "innings_break") {
    return chase ? `Innings break. ${chase}` : "Innings break";
  }
  if (chase) return chase;
  if (balls === 0 && inn.total_runs === 0) return `${batting} bat first`;
  return `${batting} batting · run rate ${runRate(inn.total_runs, balls, bpo)}`;
}

/**
 * The 1st and 2nd innings in batting order (the side that batted first,
 * then the chase), whichever of team 1 / team 2 batted first.
 */
function mainInningsInOrder(
  match: Match,
): [InningsRow | undefined, InningsRow | undefined] {
  const main = (match.innings ?? []).filter((i) => i.innings_number <= 2);
  return [
    main.find((i) => i.innings_number === 1),
    main.find((i) => i.innings_number === 2),
  ];
}


type InningsRow = NonNullable<Match["innings"]>[number];

/**
 * Whether a ball-log entry's runs belong to `inn`: all but a penalty
 * awarded to the side yet to bat, which is logged here and carried into its
 * own innings (the engine's `penaltyCountsFor`).
 */
export function countsForInnings(
  entry: object,
  inn: Pick<InningsRow, "team_id">,
): boolean {
  const ball = entry as { penalty_team_id?: string | null };
  return !ball.penalty_team_id || penaltyCountsFor(ball, inn);
}

/** Batted in the innings (a not-out batter who has not faced yet too). */
export function hasBatted(
  b: NonNullable<InningsRow["batting_performances"]>[number],
): boolean {
  return (
    (b.balls_faced ?? 0) > 0 ||
    b.is_out ||
    (b.runs_scored ?? 0) > 0 ||
    Boolean(b.is_current_batsman) ||
    Boolean(b.dismissal_type)
  );
}


export interface Partnership {
  wicketNumber: number;
  runs: number;
  balls: number;
  batter1: { name: string; runs: number; balls: number };
  batter2: { name: string; runs: number; balls: number };
  isUnbroken?: boolean;
}


/**
 * The innings' partnerships from its ball log, in the order the balls were
 * bowled (`seq`): a partnership is the pair at the crease, ended by a
 * wicket or by either batter leaving (a retirement, a change); each
 * batter's share is the runs and balls he faced in it. Runs include extras
 * and penalty runs to this side. Without a ball log there is nothing to
 * tell who batted together: none.
 */
function getInningsPartnerships(
  inn: InningsRow,
  rules: FacedRules = {},
): Partnership[] {
  const deliveries = (inn.ball_by_ball ?? []).slice().sort((a, b) => {
    const sa = (a as { seq?: number | null }).seq;
    const sb = (b as { seq?: number | null }).seq;
    if (typeof sa === "number" && typeof sb === "number") return sa - sb;
    const overDiff = (a.over_number ?? 0) - (b.over_number ?? 0);
    if (overDiff !== 0) return overDiff;
    return (a.ball_number ?? 0) - (b.ball_number ?? 0);
  });
  const nameOf = (id: string, fromBall?: { full_name?: string | null } | null) =>
    fromBall?.full_name ??
    inn.batting_performances?.find((bp) => bp.user_id === id)?.user
      ?.full_name ??
    "Batter";

  const partnerships: Partnership[] = [];
  let wicketsDown = 0;
  let current: {
    ids: [string, string];
    runs: number;
    balls: number;
    share: Map<string, { name: string; runs: number; balls: number }>;
  } | null = null;

  const close = (isUnbroken: boolean) => {
    if (!current) return;
    if (current.runs > 0 || current.balls > 0 || !isUnbroken) {
      const [a, b] = current.ids;
      partnerships.push({
        wicketNumber: wicketsDown + 1,
        runs: current.runs,
        balls: current.balls,
        batter1: { ...current.share.get(a)! },
        batter2: { ...current.share.get(b)! },
        isUnbroken,
      });
    }
    current = null;
  };

  for (const d of deliveries) {
    // Penalty runs logged for the other side are not this pair's.
    if (!countsForInnings(d, inn)) continue;
    const penaltyTeam = (d as { penalty_team_id?: string | null }).penalty_team_id;
    const striker = d.batsman_id;
    const other = d.non_striker_id;
    if (striker && other) {
      const samePair =
        current !== null &&
        current.ids.includes(striker) &&
        current.ids.includes(other);
      if (!samePair) {
        // A new pair without a wicket in between: a retirement or a change.
        close(false);
        current = {
          ids: [striker, other],
          runs: 0,
          balls: 0,
          share: new Map([
            [striker, { name: nameOf(striker, d.batsman), runs: 0, balls: 0 }],
            [other, { name: nameOf(other, d.non_striker), runs: 0, balls: 0 }],
          ]),
        };
      }
    } else if (d.alone) close(false);
    if (!current) continue;
    const runs = d.runs_scored ?? 0;
    const extras = d.extras ?? 0;
    current.runs += runs + extras;
    // The balls the pair faced: their shares add up to the stand's.
    const faced = !penaltyTeam && ballFaced(rules, d);
    if (faced) current.balls += 1;
    const facing = striker ? current.share.get(striker) : undefined;
    if (facing && !penaltyTeam) {
      facing.runs += runs;
      if (faced) facing.balls += 1;
    }
    if (d.is_wicket) {
      // Retired hurt ends the stand but is not a wicket.
      const isWicket = d.dismissal_type !== "retired_hurt";
      close(false);
      if (isWicket) wicketsDown += 1;
    }
  }
  close(true);
  return partnerships;
}


export interface OverData {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  cumulativeWickets: number;
  balls: Array<{
    text: string;
    type: "dot" | "single" | "four" | "six" | "wicket" | "extra";
  }>;
  batters: Array<{ name: string; runs: number; balls: number }>;
  bowlerName: string;
  bowlerOvers: string;
  bowlerMaidens: number;
  bowlerRuns: number;
  bowlerWickets: number;
}

function getInningsOverComparison(
  inn: InningsRow,
  rules: FacedRules & { balls_per_over?: number | null } = {},
): OverData[] {
  const bpo = rules.balls_per_over || 6;
  const deliveries = (inn.ball_by_ball ?? [])
    .filter((d) => countsForInnings(d, inn))
    .sort((a, b) => {
      const overDiff = (a.over_number ?? 0) - (b.over_number ?? 0);
      if (overDiff !== 0) return overDiff;
      return (a.ball_number ?? 0) - (b.ball_number ?? 0);
    });

  if (!deliveries.length) return [];

  const oversMap = new Map<number, typeof deliveries>();
  for (const d of deliveries) {
    const ov = d.over_number ?? 0;
    const list = oversMap.get(ov) ?? [];
    list.push(d);
    oversMap.set(ov, list);
  }

  const sortedOverNumbers = Array.from(oversMap.keys()).sort((a, b) => a - b);

  let cumulativeRuns = 0;
  let cumulativeWickets = 0;

  const bowlerStats = new Map<
    string,
    { balls: number; runs: number; wickets: number; maidens: number }
  >();
  const batterStats = new Map<string, { runs: number; balls: number }>();

  const result: OverData[] = [];

  for (const ovNum of sortedOverNumbers) {
    const overDeliveries = oversMap.get(ovNum) ?? [];
    let overRuns = 0;
    let overBowlerRuns = 0;
    let overWickets = 0;
    let overLegalBalls = 0;
    const overBattersSet = new Set<string>();
    let overBowlerId = "";

    const ballsList: OverData["balls"] = [];

    for (const d of overDeliveries) {
      const runsScored = d.runs_scored ?? 0;
      const extras = d.extras ?? 0;
      const totalBallRuns = runsScored + extras;
      overRuns += totalBallRuns;

      const isWkt = isWicketFall(d);
      if (isWkt) overWickets++;

      const isLegal = isLegalDelivery(d);
      if (isLegal) overLegalBalls++;
      // As the engine charges it (not byes, leg byes or penalties).
      const bowlerRuns = bowlerConcedes(d);
      overBowlerRuns += bowlerRuns;

      if (d.batsman_id) {
        overBattersSet.add(d.batsman_id);
        const bStat = batterStats.get(d.batsman_id) ?? { runs: 0, balls: 0 };
        bStat.runs += runsScored;
        if (ballFaced(rules, d)) bStat.balls++;
        batterStats.set(d.batsman_id, bStat);
      }

      if (d.bowler_id) {
        overBowlerId = d.bowler_id;
        const bwStat = bowlerStats.get(d.bowler_id) ?? {
          balls: 0,
          runs: 0,
          wickets: 0,
          maidens: 0,
        };
        bwStat.runs += bowlerRuns;
        if (isWkt && !NON_BOWLER_DISMISSALS.has(d.dismissal_type ?? ""))
          bwStat.wickets++;
        if (isLegal) bwStat.balls++;
        bowlerStats.set(d.bowler_id, bwStat);
      }

      const kind = deliveryKind(d);
      ballsList.push({
        text: deliveryLabel(d),
        type: kind === "run" ? "single" : kind,
      });
    }

    cumulativeRuns += overRuns;
    cumulativeWickets += overWickets;

    if (overBowlerRuns === 0 && overLegalBalls >= bpo && overBowlerId) {
      const bwStat = bowlerStats.get(overBowlerId);
      if (bwStat) bwStat.maidens++;
    }

    const currentBowlerProg = overBowlerId ? bowlerStats.get(overBowlerId) : null;
    const bowlerOversStr = currentBowlerProg
      ? oversFromBalls(currentBowlerProg.balls, bpo)
      : "1.0";

    const bowlerPerf = inn.bowling_performances?.find(
      (bp) => bp.user_id === overBowlerId,
    );
    const bowlerName =
      bowlerPerf?.user?.full_name ??
      (overDeliveries[0] as unknown as { bowler?: { full_name?: string } })
        ?.bowler?.full_name ??
      "Bowler";

    const battersInOver: OverData["batters"] = [];
    for (const bId of overBattersSet) {
      const bPerf = inn.batting_performances?.find((bp) => bp.user_id === bId);
      const bName =
        bPerf?.user?.full_name ??
        (overDeliveries.find((d) => d.batsman_id === bId) as unknown as {
          batsman?: { full_name?: string };
        })?.batsman?.full_name ??
        "Batter";
      const bStat = batterStats.get(bId) ?? { runs: 0, balls: 0 };
      battersInOver.push({
        name: bName,
        runs: bStat.runs,
        balls: bStat.balls,
      });
    }

    result.push({
      overNumber: ovNum + 1,
      runs: overRuns,
      wickets: overWickets,
      cumulativeRuns,
      cumulativeWickets,
      balls: ballsList,
      batters: battersInOver,
      bowlerName,
      bowlerOvers: bowlerOversStr,
      bowlerMaidens: currentBowlerProg?.maidens ?? 0,
      bowlerRuns: currentBowlerProg?.runs ?? overRuns,
      bowlerWickets: currentBowlerProg?.wickets ?? overWickets,
    });
  }

  return result;
}


interface PhaseStat {
  phaseName: string;
  oversLabel: string;
  runs: number;
  wickets: number;
  balls: number;
  rr: string;
  /** Batted to its end: its overs are bowled, or the innings ended in it. */
  through: boolean;
}

/**
 * Powerplay / middle / death overs for an innings of `maxOvers`: the
 * usual 1-6 / 7-15 / 16-20 for T20, 1-10 / 11-40 / 41-50 for 50 overs,
 * and in proportion for other lengths (null when too short to split).
 */
export function phaseBoundaries(
  maxOvers: number,
): { ppEnd: number; midEnd: number } | null {
  if (maxOvers < 4) return null;
  const ppEnd = maxOvers >= 40 ? 10 : Math.max(1, Math.round(maxOvers * 0.3));
  const deathOvers =
    maxOvers >= 40 ? 10 : Math.max(1, Math.round(maxOvers * 0.25));
  const midEnd = Math.max(ppEnd + 1, maxOvers - deathOvers);
  return midEnd < maxOvers ? { ppEnd, midEnd } : null;
}

function getPhaseStatsForInnings(
  inn: InningsRow | undefined,
  maxOvers = 20,
  ballsPerOver = 6,
): PhaseStat[] {
  if (!inn) return [];
  const bounds = phaseBoundaries(maxOvers);
  if (!bounds) return [];
  const { ppEnd, midEnd } = bounds;

  const phasesDef = [
    { name: "Powerplay", start: 1, end: ppEnd, label: `Overs 1-${ppEnd}` },
    {
      name: "Middle overs",
      start: ppEnd + 1,
      end: midEnd,
      label: `Overs ${ppEnd + 1}-${midEnd}`,
    },
    {
      name: "Death overs",
      start: midEnd + 1,
      end: maxOvers,
      label: `Overs ${midEnd + 1}-${maxOvers}`,
    },
  ];

  const deliveries = (inn.ball_by_ball ?? []).filter((d) =>
    countsForInnings(d, inn),
  );

  if (deliveries.length > 0) {
    return phasesDef.map((ph) => {
      let pRuns = 0;
      let pWkts = 0;
      let pBalls = 0;

      for (const d of deliveries) {
        const ov = (d.over_number ?? 0) + 1; // 1-indexed over number
        if (ov >= ph.start && ov <= ph.end) {
          pRuns += (d.runs_scored ?? 0) + (d.extras ?? 0);
          if (isWicketFall(d)) pWkts++;
          if (isLegalDelivery(d)) pBalls++;
        }
      }

      const bpo = ballsPerOver > 0 ? ballsPerOver : 6;
      const oversDec = pBalls / bpo;
      const rr = oversDec > 0 ? (pRuns / oversDec).toFixed(2) : "0.00";

      return {
        phaseName: ph.name,
        oversLabel: ph.label,
        runs: pRuns,
        wickets: pWkts,
        balls: pBalls,
        rr,
        through:
          inn.is_completed ||
          pBalls >= (ph.end - ph.start + 1) * bpo ||
          deliveries.some((d) => (d.over_number ?? 0) + 1 > ph.end),
      };
    });
  }

  return [];
}


export interface ImpactLeader {
  id: string;
  name: string;
  teamName: string;
  teamTag: string;
  points: number;
  highlight: string;
}

/**
 * The report's "Match impact": the top five by the match page's points
 * (`rankPlayersByImpact`: the rules its "How points work" dialog lists, which
 * the automatic player of the match follows too), so the report and the
 * page never give a player different points.
 */
function calculateMatchImpactLeaders(match: Match): ImpactLeader[] {
  const tagOf = (teamId: string) => {
    const team = teamId === match.team1_id ? match.team1 : match.team2;
    return team.short_name ?? team.name.slice(0, 3).toUpperCase();
  };
  return rankPlayersByImpact(match)
    .filter((p) => p.totalPoints > 0)
    .slice(0, 5)
    .map((p) => ({
      id: p.playerId,
      name: p.playerName,
      teamName: p.teamName,
      teamTag: tagOf(p.teamId),
      points: p.totalPoints,
      highlight: impactHighlight(p) || "All-round contribution",
    }));
}

const counted = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** What earned the points: "16 runs (7b) · 2/7 (1.0 ov) · 1 run out". */
function impactHighlight({ stats: s, breakdown }: PlayerImpactScore): string {
  const parts: string[] = [];
  if (s.runs > 0 || breakdown.batting > 0) {
    parts.push(`${counted(s.runs, "run", "runs")} (${s.balls}b)`);
  }
  if (s.wickets > 0 || breakdown.bowling > 0) {
    parts.push(
      `${s.wickets}/${s.runsConceded} (${formatDecimalOvers(s.overs)} ov)`,
    );
  }
  if (s.catches > 0) parts.push(counted(s.catches, "catch", "catches"));
  if (s.stumpings > 0) {
    parts.push(counted(s.stumpings, "stumping", "stumpings"));
  }
  if (s.runOuts > 0) parts.push(counted(s.runOuts, "run out", "run outs"));
  return parts.join(" · ");
}


// ---------------------------------------------------------------------------
// Full match report: what the PDF (/matches/[id]/report.pdf) says, built from
// the match and its ball log. `~/lib/pdf/match-report` draws it.
// ---------------------------------------------------------------------------

export interface ReportTeam {
  name: string;
  shortName: string | null;
  logoUrl: string | null;
}

export interface ReportBatter {
  name: string;
  userId: string | null;
  /** "c Sam Field b Max Stone". */
  dismissal: string;
  /** "c S Field b M Stone", under a name in a narrow table. */
  dismissalShort: string;
  /** How the wicket fell, for the scorecard's dropdown (null: not out). */
  detail: DismissalDetail | null;
  notOut: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
}

export interface ReportBowler {
  name: string;
  userId: string | null;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
  /** From the ball log; null without one. */
  dots: number | null;
  fours: number | null;
  sixes: number | null;
  wides: number;
  noBalls: number;
}

export interface ReportInnings {
  id: string;
  /** "1st innings", "2nd innings", "Super over". */
  heading: string;
  team: ReportTeam;
  /** "178/5", "450/7d" declared, "forfeited". */
  score: string;
  runs: number;
  wickets: number;
  /** Closed by a declaration (two-innings matches). */
  declared: boolean;
  /** Declared before a ball (Law 15.2). */
  forfeited: boolean;
  overs: string;
  runRate: string;
  /** The chase's target, on the second innings of a pair. */
  target: number | null;
  inProgress: boolean;
  batters: ReportBatter[];
  extras: { total: number; detail: string };
  /** "12 fours and 3 sixes: 66 runs, 37% of the total". */
  boundaries: string | null;
  didNotBat: string[];
  fallOfWickets: { score: string; name: string; over: string }[];
  /** From the ball log: empty without one. */
  partnerships: Partnership[];
  bowlers: ReportBowler[];
}

interface PhaseFigures {
  score: string;
  runRate: string;
}

export interface ReportPhaseRow {
  name: string;
  overs: string;
  /** Each side's runs/wickets and run rate in the phase, batting order; null: not begun. */
  sides: [PhaseFigures | null, PhaseFigures | null];
  /** The side that scored more than 4 runs more (index); null until both have batted it. */
  ahead: 0 | 1 | "even" | null;
}

export interface ReportChartSide {
  key: string;
  /** Which side it is, in batting order: its colour. */
  side: 0 | 1;
  label: string;
  score: string;
  overs: { over: number; runs: number; wickets: number; total: number; totalWickets: number }[];
}

export interface ReportCharts {
  maxOvers: number;
  sides: ReportChartSide[];
}

export interface MatchReportModel {
  title: string;
  /** When the report was made (ISO, as every time in it: whoever draws it knows the reader's zone). */
  generatedAt: string;
  /** When the match was due to start, or null. */
  scheduledAt: string | null;
  tournament: string | null;
  club: string | null;
  /** The two sides in batting order (the side that batted first first). */
  teams: [ReportTeam, ReportTeam];
  /** `time`: `value` is an ISO timestamp. */
  info: { label: string; value: string; time?: boolean }[];
  playerOfTheMatch: PlayerAward | null;
  /**
   * The first page, as on the share-summary image: each side's score with
   * its top batters beside the bowlers who bowled at them, in `teams` order.
   */
  summary: [ExportTeamStats, ExportTeamStats];
  innings: ReportInnings[];
  phases: { teams: [string, string]; rows: ReportPhaseRow[] } | null;
  impact: ImpactLeader[];
  charts: ReportCharts | null;
  /** The second innings of both, in a match of two innings a side. */
  laterCharts: ReportCharts | null;
  /** Over N of each innings side by side (null: that innings had none). */
  overs: { teams: [string, string]; rows: [OverData | null, OverData | null][] } | null;
  signoff: { role: string; name: string | null }[];
}

const teamRef = (t: Match["team1"]): ReportTeam => ({
  name: t.name,
  shortName: t.short_name ?? null,
  logoUrl: t.logo_url ?? null,
});

const tagOf = (t: Match["team1"]) =>
  t.short_name ?? t.name.slice(0, 3).toUpperCase();

function reportBatters(inn: InningsRow, ballsPerOver = 6): ReportBatter[] {
  // The order they came in, as on a scorecard.
  return (inn.batting_performances ?? [])
    .filter(hasBatted)
    .sort(byBattingOrder)
    .map((b) => ({
      name: b.user?.full_name ?? "—",
      userId: b.user_id ?? null,
      dismissal: dismissalText(b, inn.fall_of_wickets ?? []),
      dismissalShort: dismissalText(b, inn.fall_of_wickets ?? [], initialAndSurname),
      detail: b.is_out
        ? dismissalDetailOf(
            b.user?.full_name ?? "Batter",
            (inn.fall_of_wickets ?? []).find(
              (f) => f.batsman_out_id === b.user_id,
            ),
            b.dismissal_type,
            ballsPerOver,
          )
        : null,
      notOut: !b.is_out && b.dismissal_type !== "retired_hurt",
      runs: b.runs_scored ?? 0,
      balls: b.balls_faced ?? 0,
      fours: b.fours ?? 0,
      sixes: b.sixes ?? 0,
      strikeRate: strikeRate(b.runs_scored, b.balls_faced),
    }));
}

function extrasOf(inn: InningsRow): ReportInnings["extras"] {
  const parts = (
    [
      ["b", inn.extras_byes],
      ["lb", inn.extras_leg_byes],
      ["wd", inn.extras_wides],
      ["nb", inn.extras_no_balls],
      ["p", inn.extras_penalties],
      ["bonus", inn.extras_bonuses],
    ] as const
  )
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k} ${v}`);
  return {
    total: inn.extras_total ?? 0,
    detail: parts.length ? `(${parts.join(", ")})` : "",
  };
}

function boundariesOf(inn: InningsRow): string | null {
  const bats = inn.batting_performances ?? [];
  const fours = bats.reduce((n, b) => n + (b.fours ?? 0), 0);
  const sixes = bats.reduce((n, b) => n + (b.sixes ?? 0), 0);
  const runs = fours * 4 + sixes * 6;
  const total = inn.total_runs ?? 0;
  if (runs === 0 || total === 0) return null;
  const count = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  return `${count(fours, "four", "fours")} and ${count(sixes, "six", "sixes")}: ${runs} runs, ${Math.round((runs / total) * 100)}% of the total`;
}

function didNotBatOf(
  inn: InningsRow,
  team: Match["team1"] | Match["team2"] | undefined,
): string[] {
  if (!team?.team_players?.length) return [];
  const batted = new Set(
    (inn.batting_performances ?? []).filter(hasBatted).map((b) => b.user_id),
  );
  return team.team_players
    .filter((p) => p.user?.id && !batted.has(p.user.id))
    .map((p) => p.user?.full_name)
    .filter((n): n is string => Boolean(n));
}

function fallOfWicketsOf(
  inn: InningsRow,
  ballsPerOver = 6,
): ReportInnings["fallOfWickets"] {
  return [...(inn.fall_of_wickets ?? [])]
    .sort((a, b) => a.wicket_number - b.wicket_number)
    .map((f) => ({
      score: `${f.wicket_number}-${f.runs_at_fall}`,
      name: f.batsman?.full_name ?? "Batter",
      over: formatFowOvers(f.overs_at_fall, ballsPerOver),
    }));
}

function reportBowlers(inn: InningsRow, ballsPerOver = 6): ReportBowler[] {
  // In the order they came on (the stored order), as on a scorecard.
  const log = inn.ball_by_ball ?? [];
  return (inn.bowling_performances ?? [])
    .filter(
      (b) =>
        (b.balls_bowled ?? 0) > 0 ||
        (b.overs_bowled ?? 0) > 0 ||
        (b.runs_conceded ?? 0) > 0,
    )
    .map((b) => {
      const mine = log.filter((d) => d.bowler_id === b.user_id);
      const count = (pred: (d: (typeof log)[number]) => boolean) =>
        log.length > 0 ? mine.filter(pred).length : null;
      return {
        name: b.user?.full_name ?? "—",
        userId: b.user_id ?? null,
        overs: formatBowlerOvers(b, ballsPerOver),
        maidens: b.maidens ?? 0,
        runs: b.runs_conceded ?? 0,
        wickets: b.wickets_taken ?? 0,
        economy: bowlerEconomy(b, ballsPerOver),
        dots: count((d) => (d.runs_scored ?? 0) === 0 && (d.extras ?? 0) === 0),
        fours: count((d) => (d.runs_scored ?? 0) === 4),
        sixes: count((d) => (d.runs_scored ?? 0) === 6),
        wides: b.wides ?? 0,
        noBalls: b.no_balls ?? 0,
      };
    });
}

function reportInnings(
  inn: InningsRow,
  heading: string,
  team: Match["team1"] | Match["team2"],
  rules: FacedRules & {
    balls_per_over?: number | null;
    innings_per_side?: number | null;
  } = {},
): ReportInnings {
  const bpo = rules.balls_per_over || 6;
  const balls = inningsBalls(inn, bpo);
  return {
    id: inn.id,
    heading,
    team: teamRef(team),
    score: isForfeited(inn)
      ? "forfeited"
      : `${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}${inn.declared ? "d" : ""}`,
    runs: inn.total_runs ?? 0,
    wickets: inn.total_wickets ?? 0,
    declared: Boolean(inn.declared),
    forfeited: isForfeited(inn),
    overs: oversFromBalls(balls, bpo),
    runRate: runRate(inn.total_runs, balls, bpo),
    // The chase's (a two-innings match's fourth innings; a pair's second).
    target:
      inn.target_runs && isDecidingInnings(rules, inn.innings_number)
        ? inn.target_runs
        : null,
    inProgress: !inn.is_completed,
    batters: reportBatters(inn, bpo),
    extras: extrasOf(inn),
    boundaries: boundariesOf(inn),
    didNotBat: didNotBatOf(inn, team),
    fallOfWickets: fallOfWicketsOf(inn, bpo),
    partnerships: getInningsPartnerships(inn, rules),
    bowlers: reportBowlers(inn, bpo),
  };
}

/**
 * Every innings in order (the match's two, or a Test's four, then any super
 * overs) as the report and the match page's Scorecard tab show them.
 */
export function allInnings(match: Match): ReportInnings[] {
  const teamOf = (inn: InningsRow) =>
    inn.team_id === match.team2_id ? match.team2 : match.team1;
  return (match.innings ?? [])
    .slice()
    .sort((a, b) => a.innings_number - b.innings_number)
    .map((inn) =>
      reportInnings(inn, inningsHeading(match, inn), teamOf(inn), match),
    );
}

/**
 * The innings a scorecard opens at: the one in play (at a break the one just
 * over, which has something in it), or a finished match from its start.
 * `watched`: it was in play when it was opened, and keeps the innings it
 * ended with.
 */
export function openInnings(
  match: Match,
  watched = false,
): ReportInnings | undefined {
  const all = allInnings(match);
  if (!watched && (match.status === "completed" || match.status === "abandoned"))
    return all[0];
  return all.filter((i) => i.batters.length > 0 || i.runs > 0).at(-1) ?? all[0];
}

/** One way all through a report: with two innings a side "213" all out, "450/7d", "180/4"; with one as on the match page, "120/10". */
const reportScore = (match: Match, inn: InningsRow) =>
  inningsScoreText(inn, isTwoInningsMatch(match) ? (match.wickets_per_innings ?? 10) : Infinity);

function phasesOf(match: Match): MatchReportModel["phases"] {
  // Powerplay and death overs need an overs limit: none in a Test.
  if (isTwoInningsMatch(match) && !match.overs_per_innings) return null;
  const [inn1, inn2] = mainInningsInOrder(match);
  const maxOvers = match.overs_per_innings || 20;
  const bpo = match.balls_per_over || 6;
  const p1 = getPhaseStatsForInnings(inn1, maxOvers, bpo);
  const p2 = getPhaseStatsForInnings(inn2, maxOvers, bpo);
  if (p1.length === 0) return null;
  const [{ team: first }, { team: second }] = sidesInBattingOrder(match);
  const begun = (p: PhaseStat | undefined): p is PhaseStat =>
    Boolean(p && p.balls + p.runs + p.wickets > 0);
  const fig = (p: PhaseStat | undefined) =>
    begun(p) ? { score: `${p.runs}/${p.wickets}`, runRate: p.rr } : null;
  const aheadOf = (a: PhaseStat, b: PhaseStat | undefined) => {
    if (!begun(a) || !begun(b) || !a.through || !b.through) return null;
    if (Math.abs(a.runs - b.runs) <= 4) return "even";
    return a.runs > b.runs ? 0 : 1;
  };
  return {
    teams: [tagOf(first), tagOf(second)],
    rows: p1.map((a, i) => ({
      name: a.phaseName,
      overs: a.oversLabel,
      sides: [fig(a), fig(p2[i])],
      ahead: aheadOf(a, p2[i]),
    })),
  };
}

/** An innings of each side, `from` on: with two innings a side the first of both or, from the third, the second, and says which. */
function chartsOf(match: Match, from: 1 | 3 = 1): ReportCharts | null {
  const [{ team: first }] = sidesInBattingOrder(match);
  const which = isTwoInningsMatch(match) ? ` ${from === 1 ? "1st" : "2nd"} innings` : "";
  const sides = (match.innings ?? [])
    .filter((inn) => inn.innings_number === from || inn.innings_number === from + 1)
    .map((inn): ReportChartSide => {
      const team = inn.team_id === match.team2_id ? match.team2 : match.team1;
      return {
        key: inn.id,
        side: team.id === first.id ? 0 : 1,
        label: `${tagOf(team)}${which}`,
        score: reportScore(match, inn),
        overs: getInningsOverComparison(inn, match).map((o) => ({
          over: o.overNumber,
          runs: o.runs,
          wickets: o.wickets,
          total: o.cumulativeRuns,
          totalWickets: o.cumulativeWickets,
        })),
      };
    })
    .filter((s) => s.overs.length > 0)
    .sort((a, b) => a.side - b.side);
  if (sides.length === 0) return null;
  return {
    maxOvers: Math.max(
      match.overs_per_innings || 20,
      ...sides.map((s) => s.overs.length),
      1,
    ),
    sides,
  };
}

function oversOf(match: Match): MatchReportModel["overs"] {
  // Over by over side by side is a limited-overs comparison; a Test's
  // innings run to a hundred overs and more (pages of rows).
  if (isTwoInningsMatch(match)) return null;
  const inn1 =
    match.innings?.find((i) => i.innings_number === 1) ?? match.innings?.[0];
  const inn2 =
    match.innings?.find((i) => i.innings_number === 2) ?? match.innings?.[1];
  if (!inn1) return null;
  const o1 = getInningsOverComparison(inn1, match);
  const o2 = inn2 ? getInningsOverComparison(inn2, match) : [];
  if (o1.length === 0 && o2.length === 0) return null;
  const nameOf = (inn: InningsRow | undefined, fallback: Match["team1"]) =>
    inn
      ? inn.team_id === match.team1_id
        ? match.team1.name
        : match.team2.name
      : fallback.name;
  return {
    teams: [nameOf(inn1, match.team1), nameOf(inn2, match.team2)],
    rows: Array.from({ length: Math.max(o1.length, o2.length) }, (_, i) => [
      o1[i] ?? null,
      o2[i] ?? null,
    ]),
  };
}

/**
 * The overs, and a two-innings match's days: "20 overs a side"; a Test
 * "2 days" and "No overs limit" (or its limit "80 overs an innings").
 */
function oversRowsOf(match: Match): [string, string][] {
  const overs = match.overs_per_innings;
  if (!isTwoInningsMatch(match)) {
    return [["Overs", `${overs ?? 20} ${overWord(overs)} a side`]];
  }
  const days = daysOf(match) ?? 1;
  return [
    ["Innings", "Two a side"],
    ["Days", `${days} ${days === 1 ? "day" : "days"}`],
    ["Overs", overs ? `${overs} ${overWord(overs)} an innings` : "No overs limit"],
  ];
}

function infoOf(match: Match): MatchReportModel["info"] {
  const toss = match.toss_winner_team_id
    ? tossSentence(
        match.toss_winner_team_id === match.team2.id ? match.team2.name : match.team1.name,
        match.toss_decision,
      )
    : null;
  const umpires = [
    match.umpire1_name,
    match.umpire2_name,
    match.third_umpire_name,
  ]
    .filter(Boolean)
    .join(", ");
  const conditions = [match.pitch_conditions, match.weather_conditions]
    .filter(Boolean)
    .join(" · ");
  const rules = [
    match.wickets_per_innings && match.wickets_per_innings < 10
      ? `${match.wickets_per_innings} wickets a side`
      : null,
    match.last_man_stands ? "The last batter bats on alone" : null,
    match.golden_ball ? "Golden ball tiebreak" : null,
  ].filter(Boolean);
  // Only what the match holds: a missing fact gets no row, not a filler.
  const rows: [string, string | null | undefined, boolean?][] = [
    ["Organiser", match.tournament?.name ?? match.club?.name ?? null],
    ["Match", match.title],
    ["Format", namedFormat(match)],
    ...oversRowsOf(match),
    ["Venue", match.venue ?? null],
    ["Date and time", match.scheduled_at, true],
    ["Toss", toss],
    ["Umpires", umpires || null],
    ["Scorer", match.scorer_name ?? null],
    ["Ball", match.ball_type ?? null],
    ["Pitch and weather", conditions || null],
    ["Special rules", rules.join(", ") || null],
    ["Match ID", `#${match.id.slice(0, 8)}`],
  ];
  return rows
    .filter((r): r is [string, string, boolean?] => Boolean(r[1]))
    .map(([label, value, time]) => ({
      label,
      value,
      ...(time ? { time } : {}),
    }));
}

function signoffOf(match: Match): MatchReportModel["signoff"] {
  // Names only when the match holds them; otherwise a blank line to write
  // the name on (never the role repeated as a name).
  return [
    ...[match.team1, match.team2].map((team) => ({
      role: `${team.short_name ?? team.name} captain`,
      name:
        team.captain?.full_name ??
        team.team_players?.find((p) => p.role_in_team === "captain")?.user?.full_name ??
        null,
    })),
    { role: "Lead match umpire", name: match.umpire1_name ?? null },
    { role: "Official scorer / referee", name: match.scorer_name ?? null },
  ];
}

/** Everything the report says. */
export function buildMatchReport(match: Match, now: Date = new Date()): MatchReportModel {
  // Batting order: the side that batted first, then the chase.
  const [{ team: first }, { team: second }] = sidesInBattingOrder(match);
  const two = isTwoInningsMatch(match);
  const rows = match.innings ?? [];
  const { team1, team2 } = buildExportSummary(match, "");
  // Its innings have their overs where they are shown: beside "213 & 306" they would be anybody's.
  const inBoth = (stats: ExportTeamStats, team: { id: string }) =>
    two ? { ...stats, scoreLine: sideScoreText(match, rows, team.id) || stats.scoreLine } : stats;
  return {
    title: match.title,
    generatedAt: now.toISOString(),
    scheduledAt: match.scheduled_at ?? null,
    tournament: match.tournament?.name ?? null,
    club: match.club?.name ?? null,
    teams: [teamRef(first), teamRef(second)],
    info: infoOf(match),
    playerOfTheMatch: playerAwardOf(match),
    summary: [inBoth(team1, first), inBoth(team2, second)],
    innings: allInnings(match).map((i) => ({ ...i, score: reportScore(match, rows.find((r) => r.id === i.id)!) })),
    phases: phasesOf(match),
    impact: calculateMatchImpactLeaders(match),
    charts: chartsOf(match),
    laterCharts: two ? chartsOf(match, 3) : null,
    overs: oversOf(match),
    signoff: signoffOf(match),
  };
}
