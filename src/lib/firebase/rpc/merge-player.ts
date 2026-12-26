/**
 * Cleaning up a duplicate player from the app.
 *
 * `moveSome` turns a placeholder profile into another player: match by
 * match it runs the scoring engine's own move (`movePlayer`, the same as
 * Replace a player, so scorecards, ball logs, records, statistics, live
 * documents and archives all follow), then repoints the profile's squads and
 * memberships and removes it. It reads only the documents of those matches,
 * unlike `scripts/lib/merge-players.mjs`, which reads every collection and
 * remains the tool for bulk clean-ups. Two ways lead here, which differ in
 * who may: a captain's merge by hand (`mergePlayer`) and "This is me"
 * (`claims.ts`).
 *
 * It cannot be undone, so by hand it refuses what it cannot be sure of: an
 * account or an invited player (only a placeholder is merged away), two
 * players who played together (they are different people), and anyone who
 * does not run every team the placeholder is from (`whose-player.ts`: a squad
 * anyone can add it to gives no say over it). Each match is its own
 * transaction, so a batch that fails leaves every match whole, and running
 * it again carries on. Who went into whom, and what was moved, is kept
 * (`player_merges`).
 */

import { AUCTION_POOL, AUCTIONS } from "~/lib/auction/types";
import { CANNOT_BE_ADDED } from "~/lib/blocks/store";
import type { NamedTeam } from "~/lib/claims/types";
import { isHere } from "~/lib/former-player";
import { DbQueryError } from "../query-builder";
import { USER_REFERENCES } from "../schema";
import { CAREER_COLLECTION } from "../stats.mjs";
import { PLAYER_MATCHES_COLLECTION } from "../scorecard";
import type { DataSource, Doc } from "../datasource";
import { LIVE_STATE_COLLECTION, liveMatchesOf, type LiveStateDoc } from "../live-state";
import type { UsersRow } from "../types";
import { getUserPrivate, USERS_PRIVATE } from "../user-private";
import { runScoringTransaction, type ScoringTx } from "../scoring/tx";
import {
  closeClaims,
  holderOf,
  mergeOf,
  PLAYER_GONE,
  PLAYER_MERGES,
  profileKept,
  underWay,
  type PlayerMerge,
} from "./claim-docs";
import { assertMayAddPlayers, rewriteUserReferences } from "./profiles";
import { movePlayer, type ScoringContext } from "./scoring";
import {
  assertHasSay,
  forGood,
  keptFrom,
  named,
  noLongerLeads,
  othersAmong,
  runBy,
  runsTeam,
  settleWhose,
  squadTeamsOf,
  teamsWithSay,
  whoseAre,
} from "./whose-player";

/** A name and the squad entry it was typed for, which a weak signal can bring later. */
const TYPED_WITHIN = 10 * 60_000;

/** Matches moved per call: the browser calls again until none are left. */
export const MERGE_BATCH = 10;

const PLACEHOLDER_EMAIL_SUFFIX = "@players.local";

/** A player without an account; one invited by email too. */
export async function withoutAccount(ds: DataSource, userId: string): Promise<UsersRow> {
  const user = (await ds.getById("users", userId)) as unknown as UsersRow | null;
  if (!user) throw new DbQueryError("player_not_found", "22000");
  if (user.is_placeholder !== true) throw new DbQueryError("player_has_account", "22000");
  return user;
}

const isInvited = (email: unknown) =>
  typeof email === "string" && !!email && !email.endsWith(PLACEHOLDER_EMAIL_SUFFIX);

async function placeholderOf(ds: DataSource, userId: string): Promise<UsersRow> {
  const user = await withoutAccount(ds, userId);
  if (isInvited((await getUserPrivate(ds, userId))?.email)) {
    throw new DbQueryError("player_has_account", "22000");
  }
  return user;
}

async function squadRow(ds: DataSource, teamId: string, userId: string) {
  const rows = await ds.query(
    "team_players",
    [
      { field: "team_id", op: "==", value: teamId },
      { field: "user_id", op: "==", value: userId },
    ],
    { limit: 1 },
  );
  return rows[0] ?? null;
}

/** The matches a player has records in. */
export async function recordedMatches(ds: DataSource, userId: string): Promise<string[]> {
  const rows = await ds.query(PLAYER_MATCHES_COLLECTION, [
    { field: "user_id", op: "==", value: userId },
  ]);
  return Array.from(new Set(rows.map((r) => String(r.match_id))));
}

interface MergeArgs {
  teamId: string;
  from: string;
  to: string;
}

const NOT_IN_TEAM = "player_not_in_team";

async function checkMerge(
  ds: DataSource,
  uid: string | null,
  { teamId, from, to }: MergeArgs,
) {
  if (!uid) throw new DbQueryError("Authentication required", "42501");
  if (!from || !to || from === to) {
    throw new DbQueryError("invalid_input", "22000");
  }
  await assertMayAddPlayers(ds, uid, teamId, null);
  await placeholderOf(ds, from);
  if (!(await squadRow(ds, teamId, from))) throw new DbQueryError(NOT_IN_TEAM, "22000");
  const merge = await mergeOf(ds, from);
  // Some of it has moved: it was allowed when it began, and can only be finished.
  const begun = merge?.to === to && underWay(merge);
  // Not a squad the caller put them in: every team they are from.
  if (!begun) await assertHasSay(ds, uid, from, { every: true });
  const keeper = await ds.getById("users", to);
  if (!isHere(keeper)) throw new DbQueryError("player_not_found", "22000");
  const whose = await whoseAre(ds, begun ? [] : [keeper]);
  const others = await othersAmong(ds, whose, { people: [uid], teams: [teamId] });
  // It puts them in the squad.
  if (
    !begun &&
    (await keptFrom(ds, uid, [to], async () => others)).size > 0 &&
    !(await squadRow(ds, teamId, to))
  ) {
    throw new DbQueryError(CANNOT_BE_ADDED, "42501");
  }
  const [fromMatches, toMatches] = await Promise.all([
    recordedMatches(ds, from),
    recordedMatches(ds, to),
  ]);
  const theirs = new Set(toMatches);
  return {
    /** The teams the one who stays is from, where that is not for the caller to say. */
    others: others.get(to),
    whose,
    fromMatches,
    together: fromMatches.filter((id) => theirs.has(id)).length,
  };
}

/**
 * What a merge would do, before anyone confirms it. `from`: the one who stays
 * is another team's, and so is the say over the two of them from then on.
 */
export async function previewPlayerMerge(
  ds: DataSource,
  uid: string | null,
  args: MergeArgs,
): Promise<{ matches: number; together: number; from?: NamedTeam }> {
  const { others, fromMatches, together } = await checkMerge(ds, uid, args);
  return {
    matches: fromMatches.length,
    together,
    ...(others?.[0] && { from: named(others[0]) }),
  };
}

/**
 * One batch of the merge. `done` false: call again. Live matches come first
 * every time; a match the player has no part in is left alone.
 */
export async function mergePlayer(
  ctx: ScoringContext,
  args: MergeArgs,
): Promise<{ moved: number; remaining: number; done: boolean }> {
  const { from, to } = args;
  const checked = await checkMerge(ctx.ds, ctx.uid, args).catch(
    async (err: unknown) => {
      // Stopped in its last steps, when their place in the squad and perhaps
      // the profile had gone: it was allowed when it began.
      const gone =
        err instanceof DbQueryError &&
        [NOT_IN_TEAM, "player_not_found"].includes(err.message);
      const begun = gone ? await mergeOf(ctx.ds, from) : null;
      if (begun?.to === to && begun.squads) return null;
      throw err;
    },
  );
  if (checked) {
    if (checked.together > 0) {
      throw new DbQueryError("players_played_together", "22000");
    }
    // Whose the one who stays is stays so, whatever comes across.
    await settleWhose(ctx.ds, checked.others ? checked.whose : forGood(checked.whose), args.teamId);
    await runScoringTransaction(ctx, (t) =>
      giveTo(t, { from, to, how: "hand", by: [ctx.uid!] }),
    );
  }
  return moveSome(ctx, from, to, { recorded: checked?.fromMatches });
}

/**
 * Settles in a transaction, before anything moves, that `from` goes to `to`:
 * every step after it looks here again. Refused when somebody else has them
 * (`holderOf`); a captain's own hand overrules a yes that still waits.
 */
export async function giveTo(
  t: ScoringTx,
  { from, to, how, by }: Pick<PlayerMerge, "to" | "how" | "by"> & { from: string },
): Promise<void> {
  const [holder, profile, contact] = await Promise.all([
    holderOf(t, from),
    t.getById("users", from),
    t.getById(USERS_PRIVATE, from),
  ]);
  if (holder?.to === to) return;
  if (holder && (holder.moved || how !== "hand")) {
    throw new DbQueryError(PLAYER_GONE, "22000");
  }
  if (!profile) throw new DbQueryError("player_not_found", "22000");
  if (profile.is_placeholder !== true) throw new DbQueryError("player_has_account", "22000");
  const merge: PlayerMerge = {
    to,
    how,
    by,
    begun_at: new Date().toISOString(),
    done_at: null,
    matches: [],
    squads: null,
    ...profileKept(profile),
  };
  t.put(PLAYER_MERGES, from, merge);
  // An invitation by email is void now: whoever signed in with it would take
  // the player away in the middle.
  if (isInvited(contact?.email)) t.patch(USERS_PRIVATE, from, { email: null });
}

/** For a step's own transaction: it is still `to` who has them, and what moves is written down. */
const writtenDown =
  (from: string, to: string, what: (merge: PlayerMerge) => Partial<PlayerMerge>) =>
  async (t: ScoringTx) => {
    const merge = await t.doc<PlayerMerge>(PLAYER_MERGES, from);
    if (merge?.to !== to) throw new DbQueryError(PLAYER_GONE, "22000");
    const patch = what(merge);
    t.patch(PLAYER_MERGES, from, patch);
    return { ...merge, ...patch };
  };

/**
 * Moves a batch of `from`'s matches to `to` once that is settled (`giveTo`),
 * and with the last of them the squads and the profile. Stopped anywhere, it
 * carries on when called again. `known`: the live matches of their teams and
 * the matches they have records in, where read already.
 */
export async function moveSome(
  ctx: ScoringContext,
  from: string,
  to: string,
  known: { live?: Doc[]; recorded?: string[] } = {},
): Promise<{ moved: number; remaining: number; done: boolean }> {
  const { ds } = ctx;
  const move = async (live: Doc[], recorded: string[]) => {
    for (const matchId of new Set([...live.map((m) => m.id), ...recorded])) {
      await movePlayer(ctx, matchId, from, to, {
        asScorer: false,
        along: writtenDown(from, to, ({ matches }) => ({
          matches: [...new Set([...matches, matchId])],
        })),
      });
    }
  };
  const live = known.live ?? (await liveMatchesOf(ds, await squadTeamsOf(ds, from)));
  const all = known.recorded ?? (await recordedMatches(ds, from));
  const batch = all.slice(0, MERGE_BATCH);
  await move(live, batch);
  const remaining = all.length - batch.length;
  if (remaining > 0) return { moved: batch.length, remaining, done: false };

  const rows = await ds.query("team_players", [
    { field: "user_id", op: "==", value: from },
  ]);
  const { squads } = await runScoringTransaction(
    ctx,
    writtenDown(from, to, ({ squads }) => ({
      // Those that moved before it stopped here are written down already.
      squads: [...(squads ?? []), ...rows.filter((r) => !squads?.some((s) => s.id === r.id))],
    })),
  );
  const keeper = await ds.getById("users", to);
  const unsigned = keeper?.is_placeholder === true;
  await rewriteUserReferences(ds, from, to, { merge: true, unsigned });
  // One may have begun with them since the first look; now none takes them by this id any more.
  const teams = squads!.map((s) => String(s.team_id));
  await move(await liveMatchesOf(ds, teams), await recordedMatches(ds, from));
  await removeProfile(ds, from);
  // Two without an account put together: nobody has them yet.
  await closeClaims(ds, from, unsigned ? null : to, { done: true });
  const now = new Date().toISOString();
  await ds.update(PLAYER_MERGES, from, { done_at: now });
  // For the pages that keep a player's figures for a while.
  await ds.update("users", to, { updated_at: now });
  return { moved: batch.length, remaining: 0, done: true };
}

/** Where a player without an account is kept, in the order it goes. */
export const PROFILE_TABLES = [USERS_PRIVATE, CAREER_COLLECTION, "users"];

export async function removeProfile(ds: DataSource, userId: string): Promise<void> {
  for (const table of PROFILE_TABLES) await ds.delete(table, userId);
}

/**
 * Whether somebody may take a replaced player off a squad: who runs the team
 * may, and who put them there. Any scorer of a match adds whom it needs, but
 * takes none of a team's own players away.
 */
async function mayTakeOff(ds: DataSource, uid: string, row: Doc): Promise<boolean> {
  if (row.added_by === uid) return true;
  const team = await ds.getById("teams", String(row.team_id));
  return team !== null && runsTeam(ds, team, uid);
}

/**
 * After Replace: can the player replaced simply go? They can when they never
 * signed in and have no other match; otherwise `otherMatches` says what a
 * merge would have to move. `stays`: neither is for `uid`, who replaced them
 * in `matchId`: they may not take them off the squad, or the matches are of
 * another team's player (`whose-player.ts`), whom neither side could merge.
 */
export async function playerLeftover(
  ds: DataSource,
  userId: string,
  matchId?: string | null,
  uid?: string | null,
): Promise<{ placeholder: boolean; otherMatches: number; stays: boolean }> {
  let placeholder = true;
  try {
    await placeholderOf(ds, userId);
  } catch {
    placeholder = false;
  }
  const otherMatches = (await recordedMatches(ds, userId)).length;
  if (!placeholder || !matchId) return { placeholder, otherMatches, stays: false };
  const match = await ds.getById("matches", matchId);
  const isSide = (teamId: unknown) => teamId === match?.team1_id || teamId === match?.team2_id;
  if (otherMatches) {
    const say = await teamsWithSay(ds, userId);
    return { placeholder, otherMatches, stays: !say.some((team) => isSide(team.id)) };
  }
  const rows = await ds.query("team_players", [{ field: "user_id", op: "==", value: userId }]);
  // They can be in both squads now, and only one of them is asked about.
  const theirs = rows.filter((r) => isSide(r.team_id));
  const may = await Promise.all(theirs.map((row) => uid && mayTakeOff(ds, uid, row)));
  return { placeholder, otherMatches, stays: !may.length || !may.every(Boolean) };
}

/**
 * Everybody a match in play names. It has no records yet, and somebody can be
 * a guest in it, in neither of its squads. `but`: a match that was looked at
 * itself, as it goes on naming whoever was replaced in it.
 */
export async function beingPlayedBy(ds: DataSource, but?: string): Promise<Set<string>> {
  const live = await ds.query("matches", [{ field: "status", op: "==", value: "live" }]);
  const boards = await ds.getByIds(
    LIVE_STATE_COLLECTION,
    live.map((match) => match.id).filter((id) => id !== but),
  );
  return new Set(boards.flatMap((board) => Object.keys((board as unknown as LiveStateDoc).refs?.names ?? {})));
}

/** Whether an auction names the player: in its pool, or as one who bids for a team from the day they sign in. */
export async function inAuction(ds: DataSource, userId: string): Promise<boolean> {
  const listed = await Promise.all(
    [[AUCTION_POOL, "player_ids"] as const, [AUCTIONS, "owner_ids"] as const].map(([table, field]) =>
      ds.query(table, [{ field, op: "array-contains", value: userId }], { limit: 1 }),
    ),
  );
  return listed.flat().length > 0;
}

/** Whether anything but squads still names the player. `but`: a team that is about to go. */
export async function stillReferenced(ds: DataSource, userId: string, but?: string): Promise<boolean> {
  for (const ref of USER_REFERENCES) {
    if (ref.table === "team_players" && ref.column === "user_id") continue;
    const rows = await ds.query(
      ref.table,
      [
        {
          field: ref.column,
          op: ref.array ? "array-contains" : "==",
          value: userId,
        },
      ],
      { limit: 2 },
    );
    if (rows.some((row) => row.id !== but)) return true;
  }
  return false;
}

/**
 * Takes a replaced duplicate off a squad, for whoever scores the match and may
 * (`mayTakeOff`). Their profile goes too once nothing names it, so they stop
 * turning up in searches: that of a player the caller has the say over, or whose
 * name they typed for this side. Typed for the wrong one, it goes along to the
 * other side of the match. Only a placeholder with no matches recorded, and no
 * part in one that is being played.
 */
export async function removeLeftoverPlayer(
  ds: DataSource,
  uid: string | null,
  args: { matchId: string; teamId: string; userId: string },
): Promise<{ profile_removed: boolean }> {
  const { matchId, teamId, userId } = args;
  if (!uid) throw new DbQueryError("Authentication required", "42501");
  await assertMayAddPlayers(ds, uid, teamId, matchId);
  // Asked again after an answer that was lost, or another scorer was first.
  const profile = await ds.getById("users", userId);
  if (!profile) return { profile_removed: true };
  await placeholderOf(ds, userId);
  if ((await recordedMatches(ds, userId)).length > 0) {
    throw new DbQueryError("player_has_records", "22000");
  }
  const needle = JSON.stringify(userId);
  const [innings, overs] = await Promise.all([
    ds.query("innings", [{ field: "match_id", op: "==", value: matchId }]),
    ds.query("overs", [{ field: "match_id", op: "==", value: matchId }]),
  ]);
  if ([...innings, ...overs].some((d) => JSON.stringify(d).includes(needle))) {
    throw new DbQueryError("player_in_match", "22000");
  }

  const row = await squadRow(ds, teamId, userId);
  // Another scorer was first, and somebody else has them still.
  if (!row) return { profile_removed: false };
  if (!(await mayTakeOff(ds, uid, row))) throw new DbQueryError("not_authorized", "42501");
  const [say, playing, match, squads] = await Promise.all([
    teamsWithSay(ds, userId),
    beingPlayedBy(ds, matchId),
    ds.getById("matches", matchId),
    squadTeamsOf(ds, userId),
  ]);
  // Whoever typed the name put them in there with it, not somebody later on.
  const typed =
    row.added_by === uid &&
    Date.parse(String(row.created_at)) - Date.parse(String(profile.created_at)) < TYPED_WITHIN &&
    say.every((team) => team.id === teamId) &&
    !playing.has(userId);
  const theirs = typed || (await runBy(ds, say, uid)).length === say.length;
  const right = [match?.team1_id, match?.team2_id].find((id) => id !== teamId && squads.includes(String(id)));
  if (typed && right) await ds.update("users", userId, { home_ids: [right] });
  await noLongerLeads(ds, teamId, userId);
  await ds.delete("team_players", row.id);
  if (
    !theirs ||
    (await squadTeamsOf(ds, userId)).length > 0 ||
    // Looked at again: a match can have begun with them.
    (await beingPlayedBy(ds, matchId)).has(userId) ||
    (await inAuction(ds, userId)) ||
    (await stillReferenced(ds, userId))
  ) {
    return { profile_removed: false };
  }
  await removeProfile(ds, userId);
  await closeClaims(ds, userId, null, { done: true });
  return { profile_removed: true };
}
