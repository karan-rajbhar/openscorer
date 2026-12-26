/**
 * Who left a squad, and when: `squad_leavers/{teamId}_{userId}` (server
 * only). A scorer's phone without a signal still has them in its squad, and
 * what it sends later was right when it was entered: whoever left since the
 * match was made may be named in it (`isOfSide`, rpc/scoring.ts). Written
 * as a squad's row is deleted (`DerivedFieldsDataSource`).
 */

import type { DataSource, Doc } from "./datasource";

export const SQUAD_LEAVERS = "squad_leavers";

/** Whoever is in no squad they played for before this may have left it unnoted. */
export const LEAVERS_NOTED_SINCE = "2026-12-26T00:00:00.000Z";

export interface SquadLeaver {
  team_id: string;
  user_id: string;
  left_at: string;
  /** They were a guest in it (`team_players.guest`). */
  guest?: true;
}

export const squadLeaverId = (teamId: string, userId: string) =>
  `${teamId}_${userId}`;

/** Notes that who `row` (of `team_players`) names is leaving that squad. */
export async function noteLeaver(ds: DataSource, row: Doc | null): Promise<void> {
  if (typeof row?.team_id !== "string" || typeof row.user_id !== "string") return;
  const left: SquadLeaver = {
    team_id: row.team_id,
    user_id: row.user_id,
    left_at: new Date().toISOString(),
    ...(row.guest === true && { guest: true }),
  };
  await ds.insert(SQUAD_LEAVERS, [
    { id: squadLeaverId(left.team_id, left.user_id), ...left },
  ]);
}
