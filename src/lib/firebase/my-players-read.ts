/**
 * The people the signed-in user's teams are made of (`myPlayersOf`), for
 * `GET /api/players/mine`: from the roster copies on the teams they made,
 * lead or play in. Team documents only, no profile reads; a device asks at
 * most every few hours (`MY_PLAYERS_FRESH_MS`).
 */

import { MY_PLAYER_TEAMS, myPlayersOf, type MyPlayer } from "~/lib/my-players";
import type { QueryBuilder } from "./query-builder";
import type { TableName } from "./types";

interface ReadClient {
  from<T extends TableName>(table: T): QueryBuilder<T>;
}

const TEAM_FIELDS = "id, name, created_at, roster";
type TeamRow = Parameters<typeof myPlayersOf>[0][number] & { id: string };
type Answer = { data: unknown; error: { message: string } | null };

export async function readMyPlayers(
  db: ReadClient,
  uid: string,
): Promise<{ data: MyPlayer[] | null; error: string | null }> {
  const [member, ...own] = (await Promise.all([
    db.from("team_players").select("team_id, created_at").eq("user_id", uid),
    db.from("teams").select(TEAM_FIELDS).eq("created_by", uid),
    db.from("teams").select(TEAM_FIELDS).eq("captain_id", uid),
    db.from("teams").select(TEAM_FIELDS).eq("vice_captain_id", uid),
  ])) as Answer[];
  const failed = [member!, ...own].find((r) => r.error);
  if (failed?.error) return { data: null, error: failed.error.message };

  const teams = new Map<string, TeamRow>();
  for (const r of own) {
    for (const t of (r.data ?? []) as TeamRow[]) teams.set(t.id, t);
  }
  // The latest teams they play in, beyond those: no more than count anyway.
  const playsIn = (
    (member!.data ?? []) as {
      team_id: string | null;
      created_at?: string | null;
    }[]
  )
    .filter((m) => m.team_id && !teams.has(m.team_id))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .slice(0, MY_PLAYER_TEAMS)
    .map((m) => m.team_id!);
  if (playsIn.length > 0) {
    const res = (await db
      .from("teams")
      .select(TEAM_FIELDS)
      .in("id", playsIn)) as Answer;
    if (res.error) return { data: null, error: res.error.message };
    for (const t of (res.data ?? []) as TeamRow[]) teams.set(t.id, t);
  }
  return { data: myPlayersOf([...teams.values()]), error: null };
}
