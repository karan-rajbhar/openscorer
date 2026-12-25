/**
 * Who was captain and keeper in a match. The squads on its page are the
 * teams' own, which go on changing: since when somebody has their part is
 * on their row.
 */

interface SquadRow {
  role_in_team?: string | null;
  /** Null for a part they have had since they joined, or since before this was kept. */
  role_since?: string | null;
  created_at?: string | null;
}
type Side = { team_players?: SquadRow[] | null } | null | undefined;

const time = (at: string | null | undefined): number => Date.parse(at ?? "");

/** `match`, and once it is over nobody has a part in it that they were given afterwards. */
export function withRolesOfTheDay<M extends object>(match: M): M {
  const { actual_end_time, team1, team2 } = match as {
    actual_end_time?: string | null;
    team1?: Side;
    team2?: Side;
  };
  const end = time(actual_end_time);
  if (Number.isNaN(end)) return match;
  const then = (side: Side) =>
    side && {
      ...side,
      team_players: side.team_players?.map((p) =>
        time(p.role_since ?? p.created_at) > end
          ? { ...p, role_in_team: "player" }
          : p,
      ),
    };
  return { ...match, team1: then(team1), team2: then(team2) };
}
