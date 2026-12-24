import type { Firestore } from "firebase-admin/firestore";
import { MemoryDataSource, type Doc } from "../../datasource";
import { derivedFieldsDataSource } from "../../derived-fields";
import { runScoringTransaction } from "../../scoring/tx";
import { syncMatchRecords } from "../../stats-sync";
import type { InningsRow, MatchesRow } from "../../types";
import type { ClaimContext } from "../claims";
import { serializableFirestore } from "~/test/serializable-firestore";

/** The player a scorer added by name, and who they really are. */
export const PLAYER = "edvin";
export const ME = "me";

/**
 * Two teams run by two people (`cap1` for `t1`, `cap2` for `t2`), a third
 * that is always the other side, and `edvin`, added by name to `t1`.
 */
export async function world({ squads = ["t1"] }: { squads?: string[] } = {}) {
  const raw = new MemoryDataSource();
  const ds = derivedFieldsDataSource(raw);
  const db = serializableFirestore(raw) as unknown as Firestore;
  const blocked = new Set<string>();
  const as = (uid: string | null): ClaimContext => ({
    ds,
    db,
    uid,
    isBlocked: async (who) => blocked.has(who),
  });

  const person = (id: string, full_name: string, more: object = {}) =>
    ds.insert("users", [{ id, full_name, username: id, is_placeholder: false, ...more }]);
  const added = (id: string, full_name: string) => person(id, full_name, { is_placeholder: true });
  const team = (id: string, name: string, created_by: string, more: object = {}) =>
    ds.insert("teams", [{ id, name, created_by, captain_id: null, vice_captain_id: null, club_id: null, ...more }]);
  const inSquad = (team_id: string, user_id: string) =>
    ds.insert("team_players", [{ id: `${team_id}-${user_id}`, team_id, user_id }]);

  /**
   * A match of `t1` (or `side`) in which `batted` made ten each, over or
   * still `live`; `touched`: when it last had a ball.
   */
  async function match(
    id: string,
    batted: string[],
    { side = "t1", live = false, touched = new Date().toISOString(), days = 1 } = {},
  ) {
    const row = {
      id,
      team1_id: side,
      team2_id: "tx",
      status: live ? "live" : "completed",
      current_innings: 1,
      created_by: "scorer",
      created_at: "2026-12-01T09:00:00.000Z",
      scheduled_at: `2026-12-01T10:00:00.${id.replace(/\D/g, "").padStart(3, "0")}Z`,
      days,
    };
    const innings = {
      id: `${id}-1`,
      match_id: id,
      innings_number: 1,
      team_id: side,
      is_completed: !live,
      total_runs: 10 * batted.length,
      total_wickets: 0,
      batting: batted.map((user_id, i) => ({
        user_id,
        batting_position: i + 1,
        runs_scored: 10,
        balls_faced: 8,
        fours: 1,
        sixes: 0,
        is_out: false,
      })),
      bowling: [],
      fall_of_wickets: [],
      partnerships: [],
    };
    await ds.insert("matches", [row]);
    await ds.insert("innings", [innings]);
    const last_change = { uid: "scorer", name: "Scorer", at: touched };
    await ds.insert("live_state", [{ id, version: 1, updated_at: touched, last_change }]);
    await runScoringTransaction({ ds: raw, db }, (t) =>
      syncMatchRecords(t, id, row as unknown as MatchesRow, [innings as unknown as InningsRow], touched),
    );
  }

  /** The last ball of a live match: everybody has a record now. */
  async function over(id: string) {
    await ds.update("matches", id, { status: "completed" });
    await ds.update("innings", `${id}-1`, { is_completed: true });
    const row = (await ds.getById("matches", id)) as unknown as MatchesRow;
    const innings = (await ds.getById("innings", `${id}-1`)) as unknown as InningsRow;
    await runScoringTransaction({ ds: raw, db }, (t) =>
      syncMatchRecords(t, id, row, [innings], new Date().toISOString()),
    );
  }

  await person("cap1", "Ravi Shinde");
  await person("cap2", "Asha More");
  await person("scorer", "Scorer");
  await person(ME, "Edvin Norling");
  await added(PLAYER, "edvin");
  await team("t1", "Lakeside Juniors", "cap1");
  await team("t2", "Hilltop", "cap2");
  await team("tx", "Visitors", "scorer");
  for (const id of squads) await inSquad(id, PLAYER);

  /** In which matches somebody is named, by their scorecards. */
  const matchesOf = (id: string) =>
    raw
      .all("innings")
      .filter((i) => JSON.stringify(i).includes(JSON.stringify(id)))
      .map((i) => String(i.match_id))
      .sort();
  const squadsOf = (id: string) =>
    raw.all("team_players").filter((r) => r.user_id === id).map((r) => String(r.team_id)).sort();
  const career = (id: string) => raw.all("player_career_stats").find((c) => c.id === id);
  const all = (table: string): Doc[] => raw.all(table);

  return { raw, ds, db, as, blocked, person, added, team, inSquad, match, over, matchesOf, squadsOf, career, all };
}
