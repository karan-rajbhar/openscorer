/**
 * A team's results in a tournament, counted from its matches: what the
 * points table's rows hold (`rpc/standings.ts`), and how the tournament's
 * page tells that the stored table missed a result (its update failed after
 * the match was saved).
 */

interface ResultMatch {
  status?: string | null;
  team1_id?: string | null;
  team2_id?: string | null;
  winning_team_id?: string | null;
  result_type?: string | null;
}

export interface TeamResults {
  played: number;
  wins: number;
  losses: number;
  ties: number;
  draws: number;
  noResults: number;
  /** Before any adjustment by the organisers. */
  points: number;
}

const isOver = (match: ResultMatch): boolean =>
  match.status === "completed" || match.status === "abandoned";

export function resultsOf(
  teamId: string,
  matches: readonly ResultMatch[],
): TeamResults {
  const played = matches.filter(
    (m) => isOver(m) && (m.team1_id === teamId || m.team2_id === teamId),
  );
  const count = (test: (m: ResultMatch) => boolean) =>
    played.filter(test).length;
  const wins = count((m) => m.winning_team_id === teamId);
  const losses = count(
    (m) =>
      Boolean(m.winning_team_id) &&
      m.winning_team_id !== teamId &&
      m.result_type === "win",
  );
  const ties = count((m) => m.result_type === "tie");
  // A drawn two-innings match shares the points, as a tie does.
  const draws = count((m) => m.result_type === "draw");
  const noResults = count(
    (m) => m.result_type === "no_result" || m.result_type === "abandoned",
  );
  return {
    played: played.length,
    wins,
    losses,
    ties,
    draws,
    noResults,
    points: wins * 2 + ties + draws + noResults,
  };
}

interface TableRow {
  team_id?: string | null;
  matches_played?: number | null;
  /** ISO timestamp of the row's last change. */
  updated_at?: string | null;
}

/**
 * Whether the stored table missed a match: one that ended after its team's
 * row last changed, with fewer matches in the row than the team has played
 * (its update always changes the row). Nothing else counts, however the
 * table differs: an older one may hold matches that were never scored here,
 * and opening its page must not rewrite it.
 */
export function hasMissedResult(
  rows: readonly TableRow[],
  matches: readonly (ResultMatch & { actual_end_time?: string | null })[],
): boolean {
  const byTeam = new Map(rows.map((r) => [r.team_id, r]));
  const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);
  // For a team not in the table yet: when the table last changed at all.
  const newest = Math.max(0, ...rows.map((r) => time(r.updated_at)));
  return matches.some((m) => {
    if (!isOver(m) || !m.actual_end_time) return false;
    const ended = time(m.actual_end_time);
    return [m.team1_id, m.team2_id].some((teamId) => {
      if (!teamId) return false;
      const row = byTeam.get(teamId);
      return (
        ended > (row ? time(row.updated_at) : newest) &&
        (row?.matches_played ?? 0) < resultsOf(teamId, matches).played
      );
    });
  });
}
