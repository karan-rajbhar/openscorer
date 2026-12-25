import { formatPlayerRole, oversFromBalls, roleMark } from "~/lib/cricket";
import { isLegalDelivery } from "~/lib/firebase/scoring/recompute";
import { inningsBalls } from "~/lib/match-charts";
import { allInnings, type ReportInnings } from "~/lib/match-report";
import type { BallEvent, Innings, Match, MatchTeam } from "~/lib/match-types";
import type { BowlerRow, Role } from "./innings-card";
import { bpoOf } from "./match-words";

const MARKED = ["captain", "wicket_keeper"];

/** A side's captain and keeper, by who they are in its squad. */
export const rolesOf = (team: MatchTeam): Map<string, Role> =>
  new Map((team.team_players ?? []).flatMap(({ user_id, role_in_team: role }) => (role && MARKED.includes(role) ? [[user_id, { mark: roleMark(role), said: formatPlayerRole(role).toLowerCase() }]] : [])));

/** Rows of a side, its captain and keeper marked. */
export function marked<R extends { userId: string | null }>(rows: readonly R[], team: MatchTeam): (R & { role?: Role })[] {
  const roles = rolesOf(team);
  return rows.map((r) => ({ ...r, role: roles.get(r.userId ?? "") }));
}

/** Who did not bat, or not yet, in the squad's order as the report has them. */
export function waitingOf(inn: ReportInnings, team: MatchTeam): string[] {
  const roles = rolesOf(team);
  const batted = new Set(inn.batters.map((b) => b.userId));
  return (team.team_players ?? []).flatMap((p) => (p.user?.full_name && !batted.has(p.user_id) ? [`${p.user.full_name}${roles.get(p.user_id)?.mark ?? ""}`] : []));
}

const count = (n: number | null, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "14 dots, 3 fours, 1 six, 2 wides, 0 no-balls"; null where nobody logged the balls, or not all of them. */
export function ballsSaid(match: Match, inn: Innings, log: BallEvent[] | null | undefined, { userId, overs }: BowlerRow): string | null {
  const all = inningsBalls(inn, log);
  const theirs = all.filter((b) => b.bowler_id === userId);
  const missing = inn.is_completed && oversFromBalls(theirs.filter(isLegalDelivery).length, bpoOf(match)) !== overs;
  const told = allInnings({ ...match, innings: [{ ...inn, ball_by_ball: all }] })[0]?.bowlers.find((b) => b.userId === userId);
  if (!theirs.length || missing || !told) return null;
  return [count(told.dots, "dot"), count(told.fours, "four"), count(told.sixes, "six", "sixes"), count(told.wides, "wide"), count(told.noBalls, "no-ball")].join(", ");
}
