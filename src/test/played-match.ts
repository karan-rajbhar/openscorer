import { rankPlayersByImpact } from "~/lib/cricket";
import { recomputeInnings, type BallInput } from "~/lib/firebase/scoring/recompute";
import { advanceAfterInnings, inningsLimits } from "~/lib/firebase/scoring/result";
import type { InningsRow, MatchesRow } from "~/lib/firebase/types";
import type { BallEvent, Innings, Match, MatchTeam, UserRef } from "~/lib/match-types";
import { makeInnings, makeMatch } from "./factories";

export interface PlayOptions {
  /** What the match is; whatever is not said is the factory's T20. */
  match?: Partial<Match>;
  /** How many are in each side. */
  players?: number;
  /** Their names in the order they bat; the others are "Home Seven", "Away Seven". */
  names?: readonly [readonly string[], readonly string[]];
  /** Another number plays another match. */
  dice?: number;
  /** What the first entries of the log bring, before the dice are thrown. */
  begin?: readonly Partial<BallInput>[];
  /** Ends it here: so many innings whole, then so many balls of the next. */
  stop?: { innings: number; balls: number };
  /** Tied: a super over follows. */
  superOver?: boolean;
  /** Entered by its totals: nobody logged the balls. */
  noLog?: boolean;
}

const NUMBERS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];

/** The third to bat is the captain, the fifth keeps wicket. */
const ROLES: Record<number, string> = { 2: "captain", 4: "wicket_keeper" };

/** What a ball brings, and up to which throw of the dice. */
const BALLS: readonly (readonly [number, Partial<BallInput>])[] = [
  [0.36, {}],
  [0.68, { runs_scored: 1 }],
  [0.76, { runs_scored: 2 }],
  [0.77, { runs_scored: 3 }],
  [0.87, { runs_scored: 4 }],
  [0.91, { runs_scored: 6 }],
  [0.955, { is_wicket: true }],
  [0.98, { extras: 1, extra_type: "wide" }],
  [0.985, { extras: 1, extra_type: "no_ball" }],
  [0.992, { extras: 1, extra_type: "bye" }],
  [1, { extras: 1, extra_type: "leg_bye" }],
];
const OUT = ["caught", "bowled", "caught", "lbw", "caught", "run_out", "stumped"];

/**
 * A made-up match, played ball by ball with dice that always fall alike; the
 * scoring engine makes the figures, the next innings and the result of it, as
 * the pages get them.
 */
export function playedMatch({ match: about, players = 11, names = [[], []], dice = 1, begin = [], stop, superOver, noLog }: PlayOptions = {}): Match {
  let seed = dice;
  const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const squads = (["Home", "Away"] as const).map((side, t) =>
    Array.from({ length: players }, (_, i): UserRef => ({ id: `${side}-${i + 1}`, full_name: names[t]?.[i] ?? `${side} ${NUMBERS[i]}` })));
  const everyone = new Map(squads.flat().map((p) => [p.id, p]));
  const who = (id: string | null | undefined) => (id ? everyone.get(id) : null) ?? null;
  const base = makeMatch({ status: "completed", wickets_per_innings: players - 1, ...about });
  const withSquad = (team: MatchTeam, t: number): MatchTeam => ({ ...team, team_players: squads[t]!.map((user, i) => ({ user_id: user.id, user, role_in_team: ROLES[i] ?? "player" })) as never });
  const match: Match = { ...base, team1: withSquad(base.team1, 0), team2: withSquad(base.team2, 1) };

  const played: Innings[] = [];
  let next: Innings | null = makeInnings({ id: "inn-1", team_id: match.team1_id });
  while (next) {
    const side = next.team_id === match.team1_id ? 0 : 1;
    const { maxBalls, wicketsCap, ballsPerOver } = inningsLimits(match as unknown as MatchesRow, next.innings_number);
    const cut = stop && played.length === stop.innings ? stop.balls : Number.POSITIVE_INFINITY;
    const { balls, legal } = bowl(next, { batters: squads[side]!, fielders: squads[1 - side]!, ballsPerOver, maxBalls: Math.min(maxBalls, cut), wicketsCap, roll, begin: played.length === 0 ? begin : [] });
    const figures = recomputeInnings({ match: match as unknown as MatchesRow, innings: next as InningsRow, balls, existingBatting: [], existingBowling: [], now: "2026-07-20T12:00:00.000Z" });
    const done: Innings = {
      ...next,
      ...(figures.inningsPatch as Partial<Innings>),
      is_completed: legal < cut,
      batting_performances: figures.batting.map((b) => ({ ...b, user: who(b.user_id) })) as never,
      bowling_performances: figures.bowling.map((b) => ({ ...b, user: who(b.user_id) })) as never,
      fall_of_wickets: figures.fallOfWickets.map((f) => ({ ...f, batsman: who(f.batsman_out_id), bowler: who(f.bowler_id), fielder: who(f.fielder_id) })) as never,
      partnerships: noLog ? [] : figures.partnerships as never,
      ball_by_ball: noLog ? [] : balls.map((b): BallEvent => ({ ...b, batsman: who(b.batsman_id), bowler: who(b.bowler_id), non_striker: who(b.non_striker_id) }) as never),
    };
    played.push(done);
    if (!done.is_completed) break;
    const { matchPatch, nextInnings } = advanceAfterInnings({
      match: match as unknown as MatchesRow, completed: done as InningsRow, allInnings: played as InningsRow[],
      teamNames: { [match.team1_id]: match.team1.name, [match.team2_id]: match.team2.name }, now: "2026-07-20T16:00:00.000Z",
    }, `inn-${played.length + 1}`);
    // What was said of the match stays: abandoned, or who goes through.
    Object.assign(match, matchPatch, about, { team1: match.team1, team2: match.team2 });
    next = nextInnings as Innings | null;
    // The side that batted second bats first in it.
    if (!next && superOver && match.result_type === "tie") next = makeInnings({ id: `inn-${played.length + 1}`, team_id: done.team_id, innings_number: played.length + 1 });
  }
  match.innings = played;
  const best = match.status === "completed" ? rankPlayersByImpact(match)[0] : undefined;
  return { player_of_the_match_id: best?.playerId, player_of_the_match: who(best?.playerId), ...match };
}

interface Bowl { batters: UserRef[]; fielders: UserRef[]; ballsPerOver: number; maxBalls: number; wicketsCap: number; roll: () => number; begin: readonly Partial<BallInput>[] }

/** One innings' balls, until its overs, its wickets or its target are through. */
function bowl(innings: Innings, { batters, fielders, ballsPerOver, maxBalls, wicketsCap, roll, begin }: Bowl): { balls: BallInput[]; legal: number } {
  const balls: BallInput[] = [];
  let [striker, other, coming] = [0, 1, 2];
  let [legal, runs, wickets, inOver] = [0, 0, 0, 0];
  // Whoever retired hurt comes back at the next wicket.
  const hurt: number[] = [];
  const target = innings.target_runs ?? Number.POSITIVE_INFINITY;
  const bowlers = fielders.slice(-Math.min(5, fielders.length));
  while (legal < maxBalls && wickets < wicketsCap && runs < target) {
    const thrown = roll();
    const ball = begin[balls.length] ?? BALLS.find(([upTo]) => thrown <= upTo)![1];
    const over = Math.floor(legal / ballsPerOver);
    const how = ball.dismissal_type ?? OUT[Math.floor(roll() * OUT.length)]!;
    const alone = ["bowled", "lbw", "retired_hurt"].includes(how);
    balls.push({
      id: `${innings.id}-${balls.length}`, match_id: innings.match_id, innings_id: innings.id, over_number: over, ball_number: ++inOver,
      batsman_id: batters[striker]!.id, non_striker_id: batters[other]!.id, bowler_id: bowlers[over % bowlers.length]!.id,
      runs_scored: 0, extras: 0, extra_type: null, is_wicket: false, dismissed_player_id: null, fielder_id: null, commentary: null, shot_zone: null,
      seq: balls.length + 1, ...ball,
      dismissal_type: ball.is_wicket ? how : null,
      ...(ball.is_wicket && { dismissed_player_id: batters[striker]!.id, fielder_id: alone ? null : fielders[Math.floor(roll() * fielders.length)]!.id }),
    });
    const isEvent = ball.bowler_id === null;
    const took = (ball.runs_scored ?? 0) + (ball.extras ?? 0);
    runs += took;
    if (ball.is_wicket) {
      const back = how === "retired_hurt" ? undefined : hurt.shift();
      if (how === "retired_hurt") hurt.push(striker);
      else wickets += 1;
      striker = back ?? coming++;
    }
    if (isEvent || ball.extra_type === "wide" || ball.extra_type === "no_ball") continue;
    if (!ball.is_wicket && took % 2 === 1) [striker, other] = [other, striker];
    legal += 1;
    if (legal % ballsPerOver === 0) {
      [striker, other] = [other, striker];
      inOver = 0;
    }
  }
  return { balls, legal };
}
