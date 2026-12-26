/**
 * Deleting a team, for good: one made twice by mistake, or for a day that
 * never came. Only while nothing needs it: a team that is in a match, a
 * tournament or an auction stays, and why is said in words (`whyTeamStays`).
 *
 * With it goes what was only there for it: the squad, its photos, who follows
 * it, a place it had asked for in a tournament, and players without an account
 * who are nowhere else, with the questions and links about who they are.
 *
 * Every step looks for what is still there, and the team's own document goes
 * with the last one: whoever deletes it again finishes what was held up.
 */

import type { Firestore } from "firebase-admin/firestore";
import { AUCTIONS } from "~/lib/auction/types";
import { forgetMetadata } from "~/lib/metadata-cache";
import { teamStays } from "~/lib/team-way-out";
import { syncClubTeamCounts } from "../club-team-count";
import type { DataSource, Doc } from "../datasource";
import { DbQueryError } from "../query-builder";
import { CASCADE_RULES } from "../schema";
import { runScoringTransaction, type DocReader } from "../scoring/tx";
import { SQUAD_LEAVERS } from "../squad-leavers";
import type { TeamsRow } from "../types";
import { mayDeleteTeam } from "../who-may";
import { isClubAdmin } from "./auth-helpers";
import { closeClaims } from "./claim-docs";
import { PLAYER_LINKS } from "./claims";
import { allOf, deleteWhere, idsIn, unfollow, where } from "./delete-account";
import { beingPlayedBy, inAuction, PROFILE_TABLES, recordedMatches, stillReferenced } from "./merge-player";
import { heirsOf, homeOf, runBy, squadTeamsOf, teamsWithSay } from "./whose-player";

interface Asking {
  ds: DataSource;
  uid: string | null;
}

export interface TeamDeletionContext extends Asking {
  /** Admin Firestore; without it `ds` is changed directly (tests). */
  db?: Firestore | null;
  /** Every photo that was uploaded for that team. */
  deletePhotos: (teamId: string) => Promise<void>;
}

/** Rows that say no more than that it is in something; none of them is needed without it. */
const ITS_ROWS = [...CASCADE_RULES.teams!.map(({ table }) => table), SQUAD_LEAVERS];

const NOT_PLAYED: unknown[] = ["scheduled", "cancelled"];
/** A place asked for, refused or given back. */
const NOT_ENTERED: unknown[] = ["pending", "rejected", "withdrawn"];

/** What needs the team, in words. */
async function neededBy(read: Pick<DocReader, "getByIds" | "query">, teamId: string): Promise<string | null> {
  const naming = (table: string, field: string) => read.query(table, [{ field, op: "==", value: teamId }]);
  const [home, away, places] = await Promise.all([naming("matches", "team1_id"), naming("matches", "team2_id"), naming("tournament_registrations", "team_id")]);
  const ids = idsIn(places, "tournament_id");
  // Out of the tournament again, it can still be among the teams of its auction.
  const [tournaments, auctions] = await Promise.all([read.getByIds("tournaments", ids), read.getByIds(AUCTIONS, ids)]);
  const matches = [...home, ...away];
  return teamStays({
    matches: matches.length,
    played: matches.some((m) => !NOT_PLAYED.includes(m.status)),
    cups: tournaments
      .map(({ id, name }) => ({
        name: String(name),
        entered: places.some((p) => p.tournament_id === id && !NOT_ENTERED.includes(p.status)),
        auction: auctions.some((a) => a.id === id && ((a.teams ?? []) as Doc[]).some((team) => team.id === teamId)),
      }))
      .filter((cup) => cup.entered || cup.auction),
  });
}

/** The team, for whoever may delete it, and what needs it. Gone already: there is nothing left to do. */
async function look({ ds, uid }: Asking, teamId: string): Promise<{ team: Doc | null; why: string | null }> {
  const team = await ds.getById("teams", teamId);
  if (!team) return { team, why: null };
  if (!uid || !(await mayDeleteTeam(team as unknown as TeamsRow, uid, (clubId) => isClubAdmin(ds, clubId, uid)))) {
    throw new DbQueryError("not_authorized", "42501");
  }
  return { team, why: await neededBy(ds, teamId) };
}

/** Why the team cannot be deleted, before anybody is asked whether to; null: nothing needs it. */
export const whyTeamStays = async (ctx: Asking, teamId: string): Promise<string | null> => (await look(ctx, teamId)).why;

/** Which of these players without an account are nowhere but in this team: without it nobody would find them again. */
async function onlyInIt(ds: DataSource, teamId: string, named: string[]): Promise<string[]> {
  if (named.length === 0) return [];
  const playing = await beingPlayedBy(ds);
  const elsewhere = await Promise.all(
    named.map(
      async (id) =>
        playing.has(id) ||
        // Another team's, whose they stay.
        (await teamsWithSay(ds, id)).some((team) => team.id !== teamId) ||
        (await squadTeamsOf(ds, id)).some((team) => team !== teamId) ||
        (await recordedMatches(ds, id)).length > 0 ||
        (await inAuction(ds, id)) ||
        (await stillReferenced(ds, id, teamId)),
    ),
  );
  return named.filter((_, i) => !elsewhere[i]);
}

/** What is about a player who goes with it. They themselves go with the team: one that stays after all has its players. */
async function forgetPlayer(ds: DataSource, id: string): Promise<void> {
  await closeClaims(ds, id, null, { done: true });
  await deleteWhere(ds, PLAYER_LINKS, "player_id", id);
  await unfollow(ds, "player", id);
}

export interface TeamDeletion {
  /** Why it was not deleted; null: it is gone. */
  stays: string | null;
  /** The players who went with it. */
  gone: string[];
}

/** Deletes the team, or says why it stays. */
export async function deleteTeam(ctx: TeamDeletionContext, teamId: string): Promise<TeamDeletion> {
  const { ds } = ctx;
  const { team, why } = await look(ctx, teamId);
  if (!team || why) return { stays: why, gone: [] };
  const squad = idsIn(await where(ds, "team_players", "team_id", teamId), "user_id");
  const profiles = await ds.getByIds("users", squad);
  const gone = await onlyInIt(ds, teamId, idsIn(profiles.filter((who) => who.is_placeholder === true), "id"));
  await allOf([
    ...gone.map((id) => () => forgetPlayer(ds, id)),
    () => unfollow(ds, "team", teamId),
    () => ctx.deletePhotos(teamId),
  ]);
  // The side of next season, say, before anybody who only took them along.
  const heirs = await heirsOf(ds, teamId, (_, has) => runBy(ds, has, String(ctx.uid)));
  const needed = await runScoringTransaction(ctx, async (t) => {
    // A match with it may have been made in the meantime.
    const now = await neededBy(t, teamId);
    if (now) return now;
    for (const player of await t.getByIds("users", [...heirs.keys()])) {
      const home_ids = homeOf(player).includes(teamId) && !gone.includes(player.id) && heirs.get(player.id);
      if (home_ids) t.patch("users", player.id, { home_ids });
    }
    for (const id of gone) for (const table of PROFILE_TABLES) t.delete(table, id);
    for (const table of ITS_ROWS) {
      for (const row of await t.where(table, [["team_id", "==", teamId]])) t.delete(table, row.id);
    }
    t.delete("teams", teamId);
    return null;
  });
  if (needed) return { stays: needed, gone: [] };
  forgetMetadata(teamId);
  await syncClubTeamCounts(ds, { table: "teams", op: "delete", before: team, after: null });
  return { stays: null, gone };
}
