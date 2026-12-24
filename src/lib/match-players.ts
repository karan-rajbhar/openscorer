/**
 * Who has a part in a match and what they did there, from the match as
 * the pages hold it (no reads): for "Replace a player", which lists them
 * and says what moves to the player who really played.
 */
import type {
  BattingPerformance,
  BowlingPerformance,
  Match,
  TeamPlayer,
} from "~/lib/match-types";

export interface MatchPart {
  id: string;
  name: string;
  username: string | null;
  /** The team they played for. */
  teamId: string;
  teamName: string;
  batted: boolean;
  runs: number;
  balls: number;
  out: boolean;
  bowled: boolean;
  wickets: number;
  runsConceded: number;
  catches: number;
  stumpings: number;
  runOuts: number;
}

type MatchLike = Pick<Match, "team1_id" | "team2_id" | "team1" | "team2" | "innings">;

/** The other team of the match. */
function opponent(match: MatchLike, teamId: string): string {
  return teamId === match.team1_id ? match.team2_id : match.team1_id;
}

/**
 * Everyone with a part in the match (batted, bowled, or took a catch,
 * stumping or run-out), in the order they first appear, with their figures
 * across its innings. Names come from the squads, else the scorecard.
 */
export function matchParts(match: MatchLike): MatchPart[] {
  const teamName = (id: string) =>
    (id === match.team1_id ? match.team1?.name : match.team2?.name) ?? "";
  const names = new Map<string, string>();
  const usernames = new Map<string, string>();
  for (const team of [match.team1, match.team2]) {
    for (const tp of team?.team_players ?? []) {
      if (tp.user?.full_name) names.set(tp.user_id, tp.user.full_name);
      if (tp.user?.username) usernames.set(tp.user_id, tp.user.username);
    }
  }
  const parts = new Map<string, MatchPart>();
  const partOf = (id: string, teamId: string, name?: string | null) => {
    let p = parts.get(id);
    if (!p) {
      p = {
        id,
        name: names.get(id) ?? name ?? "Player",
        username: usernames.get(id) ?? null,
        teamId,
        teamName: teamName(teamId),
        batted: false,
        runs: 0,
        balls: 0,
        out: false,
        bowled: false,
        wickets: 0,
        runsConceded: 0,
        catches: 0,
        stumpings: 0,
        runOuts: 0,
      };
      parts.set(id, p);
    }
    return p;
  };
  const innings = [...(match.innings ?? [])].sort(
    (a, b) => a.innings_number - b.innings_number,
  );
  for (const inn of innings) {
    const fielding = opponent(match, inn.team_id);
    for (const b of inn.batting_performances ?? []) {
      const p = partOf(b.user_id, inn.team_id, b.user?.full_name);
      p.batted = true;
      p.runs += b.runs_scored ?? 0;
      p.balls += b.balls_faced ?? 0;
      p.out ||= Boolean(b.is_out);
    }
    for (const b of inn.bowling_performances ?? []) {
      const p = partOf(b.user_id, fielding, b.user?.full_name);
      p.bowled = true;
      p.wickets += b.wickets_taken ?? 0;
      p.runsConceded += b.runs_conceded ?? 0;
    }
    for (const f of inn.fall_of_wickets ?? []) {
      if (!f.fielder_id) continue;
      const p = partOf(f.fielder_id, fielding);
      if (f.dismissal_type === "caught") p.catches += 1;
      else if (f.dismissal_type === "stumped") p.stumpings += 1;
      else if (f.dismissal_type === "run_out") p.runOuts += 1;
    }
  }
  return [...parts.values()];
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Their figures in a few characters, for a list: "34 (22) · 2/18 · 1 ct". */
export function partFigures(p: MatchPart): string {
  const bits: string[] = [];
  if (p.batted) bits.push(`${p.runs}${p.out ? "" : "*"} (${p.balls})`);
  if (p.bowled) bits.push(`${p.wickets}/${p.runsConceded}`);
  if (p.catches) bits.push(`${p.catches} ct`);
  if (p.stumpings) bits.push(`${p.stumpings} st`);
  if (p.runOuts) bits.push(`${p.runOuts} ro`);
  return bits.join(" · ");
}

/** What moves with them, in words: "34 runs, 2 wickets and 1 catch". */
export function partInWords(p: MatchPart): string {
  const bits: string[] = [];
  if (p.batted) bits.push(plural(p.runs, "run", "runs"));
  if (p.bowled) bits.push(plural(p.wickets, "wicket", "wickets"));
  if (p.catches) bits.push(plural(p.catches, "catch", "catches"));
  if (p.stumpings) bits.push(plural(p.stumpings, "stumping", "stumpings"));
  if (p.runOuts) bits.push(plural(p.runOuts, "run-out", "run-outs"));
  if (bits.length <= 1) return bits[0] ?? "everything they did";
  return `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}`;
}

/**
 * The team each player has played for in this match (batted, bowled, or
 * took a catch, stumping or run-out), by player id. Someone in both teams'
 * squads belongs to neither until they first have a part: then they are
 * that team's for the rest of the match.
 */
export function playedForTeams(match: MatchLike): Map<string, string> {
  return new Map(matchParts(match).map((p) => [p.id, p.teamId]));
}

/** The scorecard's rows of `teamId`: the batters of its innings and the bowlers of the other's. */
const cardRowsOf = (match: MatchLike, teamId: string) =>
  (match.innings ?? []).flatMap(
    (inn): Pick<BattingPerformance, "user_id" | "user">[] =>
      (inn.team_id === teamId
        ? inn.batting_performances
        : inn.bowling_performances) ?? [],
  );

/** Who is on the scorecard for `teamId`. */
export function onCardFor(match: MatchLike, teamId: string): Set<string> {
  return new Set(cardRowsOf(match, teamId).map((row) => row.user_id));
}

/**
 * A side as it plays: its squad, and whoever is on the scorecard for it
 * besides. Somebody taken out of the squad since, or whom it could not take
 * (`isTeamMate` in `rpc/scoring.ts`), still has their next over to bowl.
 */
export function withPlayed(
  squad: TeamPlayer[],
  match: MatchLike | null,
  teamId: string | undefined,
): TeamPlayer[] {
  if (!match || !teamId) return squad;
  const listed = new Set(squad.map((p) => p.user_id));
  const others = cardRowsOf(match, teamId).flatMap(({ user_id: id, user }) => {
    if (listed.has(id) || !user?.full_name) return [];
    listed.add(id);
    return [{ id, team_id: teamId, user_id: id, user }];
  });
  return others.length ? [...squad, ...others] : squad;
}

/** A bowler with a ball, or bowling now: not one picked and changed again before a ball. */
const hasBowled = (b: BowlingPerformance): boolean =>
  Boolean(
    b.is_current_bowler ||
      b.overs_bowled ||
      b.balls_bowled ||
      b.runs_conceded ||
      b.wides ||
      b.no_balls,
  );

/**
 * Whether a player may bat or bowl for `teamId` in this match, and if not,
 * why: anyone in that team's squad who has not batted or bowled for the
 * other side, and whoever is on the scorecard for this side already. A catch
 * for the other side binds nobody: a short side borrows its fielders. The
 * engine asks only for the squad or the scorecard (`isOfSide` in
 * `rpc/scoring.ts`); this also keeps one person from playing for both sides.
 */
export function sideRuleOf(
  match: MatchLike,
  teamId: string,
): (playerId: string) => string | null {
  const onCard = onCardFor(match, teamId);
  const other = opponent(match, teamId);
  const theirs = new Set(
    (match.innings ?? []).flatMap((inn) =>
      (inn.team_id === other
        ? (inn.batting_performances ?? [])
        : (inn.bowling_performances ?? []).filter(hasBowled)
      ).map((row) => row.user_id),
    ),
  );
  const otherName =
    (other === match.team1_id ? match.team1?.name : match.team2?.name) ??
    "the other side";
  return (playerId) =>
    theirs.has(playerId) && !onCard.has(playerId)
      ? `Played for ${otherName}`
      : null;
}
