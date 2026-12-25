/**
 * Profile / username routines, ported from the SQL functions
 * `generate_unique_username`, `check_username_available`,
 * `update_own_username`, `ensure_own_profile` and `create_team_player`.
 */

import type { AppUser } from "../auth-types";
import type { DataSource, Doc } from "../datasource";
import { refreshPlayerIdentity } from "../denorm";
import { DbQueryError, newId } from "../query-builder";
import { USER_REFERENCES, TABLE_DEFAULTS, TABLE_COLUMNS } from "../schema";
import type { MatchesRow, TeamsRow, UsersRow } from "../types";
import {
  getUserPrivate,
  moveUserPrivate,
  upsertUserPrivate,
  userIdsByEmail,
  userIdsByPhone,
} from "../user-private";
import { withoutContact } from "~/lib/auction/names";
import {
  MAX_NEW_AT_ONCE,
  namesSent,
  sortNewNames,
  type HeldNames,
} from "~/lib/auction/new-names";
import { remapAuctionUser } from "~/lib/auction/remap";
import {
  blockersOf,
  CANNOT_BE_ADDED,
  hasBlocked,
  renameInBlocks,
} from "~/lib/blocks/store";
import { followKey, renameFollowTarget } from "~/lib/follows/store";
import { isHere } from "~/lib/former-player";
import { sameNamePlayer } from "~/lib/player-search";
import {
  SQUAD_REQUEST_ID,
  squadEntryIdOf,
  squadPlayerIdOf,
} from "~/lib/squad-player-id";
import { PLAYER_MATCHES_COLLECTION, type PlayerMatchesRow } from "../scorecard";
import { refreshLiveScorecards, remapScorecardUserId } from "../scorecard-sync";
import { runScoringTransaction } from "../scoring/tx";
import { leadsTeam } from "../who-may";
import { isClubAdmin, isMatchAdmin } from "./auth-helpers";
import {
  closeClaims,
  holderOf,
  PLAYER_MERGES,
  playersNow,
  profileKept,
  type PlayerMerge,
} from "./claim-docs";

export const RESERVED_USERNAMES = new Set([
  "about",
  "account",
  "admin",
  "administrator",
  "api",
  "app",
  "auth",
  "billing",
  "blog",
  "bot",
  "broadcast",
  "club",
  "clubs",
  "contact",
  "cricscore",
  "dashboard",
  "dev",
  "developer",
  "docs",
  "edit",
  "explore",
  "faq",
  "graphql",
  "help",
  "home",
  "inbox",
  "info",
  "jobs",
  "join",
  "legal",
  "live",
  "login",
  "logout",
  "match",
  "matches",
  "media",
  "message",
  "moderator",
  "news",
  "notifications",
  "openscorer",
  "official",
  "overlay",
  "overview",
  "player",
  "players",
  "privacy",
  "profile",
  "root",
  "score",
  "search",
  "security",
  "settings",
  "signin",
  "signup",
  "squad",
  "squads",
  "status",
  "stumps",
  "super",
  "support",
  "system",
  "team",
  "teams",
  "terms",
  "tournament",
  "tournaments",
  "user",
  "users",
  "verify",
]);

const USERNAME_RE = /^[a-z0-9][a-z0-9_]{1,28}[a-z0-9]$/;

async function usernameTaken(
  ds: DataSource,
  candidate: string,
  excludeUserId?: string | null,
) {
  const rows = await ds.query("users", [
    { field: "username", op: "==", value: candidate },
  ]);
  return rows.some((r) => r.id !== excludeUserId);
}

/** Numbers tried after a taken name, before random endings. */
const NUMBERED_TRIES = 4;

/**
 * What follows a taken name: 1, 2, ... for the first few people who share
 * it, then random (at most 7 letters: 30 in all). Each try is a query, and
 * every name in another script starts as "player": counting on would take
 * one for each of them.
 */
const handleEnding = (tries: number) =>
  tries <= NUMBERED_TRIES
    ? String(tries)
    : newId().replace(/-/g, "").slice(0, 7);

/**
 * A free handle made from the player's name. Never from their email: handles
 * are public, and the part before "@gmail.com" is most of the address.
 */
export async function generateUniqueUsername(
  ds: DataSource,
  fullName: string | null | undefined,
  userId?: string | null,
): Promise<string> {
  let clean = (fullName?.trim() || "player").toLowerCase();
  clean = clean.replace(/[^a-z0-9_]+/g, "_");
  clean = clean.replace(/^_+|_+$/g, "");
  clean = clean.replace(/_{2,}/g, "_");

  if (clean.length === 0) clean = "player";
  else if (clean.length < 3) clean = `user_${clean}`;

  if (clean.startsWith("_")) clean = `u${clean}`;
  if (clean.endsWith("_")) clean = `${clean}0`;

  if (clean.length > 22) {
    clean = clean.slice(0, 22).replace(/_+$/, "");
    if (clean.length < 3) clean = "player";
  }

  for (let tries = 0; ; tries += 1) {
    const candidate = tries === 0 ? clean : `${clean}_${handleEnding(tries)}`;
    if (RESERVED_USERNAMES.has(candidate)) continue;
    if (!(await usernameTaken(ds, candidate, userId))) return candidate;
  }
}

export async function checkUsernameAvailable(
  ds: DataSource,
  username: string | null | undefined,
  targetUserId: string | null | undefined,
): Promise<{ available: boolean; error?: string; username?: string }> {
  const norm = (username ?? "").trim().toLowerCase();
  if (norm.length < 3) {
    return {
      available: false,
      error: "Username must be at least 3 characters",
    };
  }
  if (norm.length > 30) {
    return { available: false, error: "Username cannot exceed 30 characters" };
  }
  if (!USERNAME_RE.test(norm)) {
    return {
      available: false,
      error:
        "Username can only contain letters, numbers, and underscores, and cannot start or end with an underscore",
    };
  }
  if (RESERVED_USERNAMES.has(norm)) {
    return { available: false, error: "This username is reserved" };
  }
  if (await usernameTaken(ds, norm, targetUserId ?? null)) {
    return { available: false, error: "This username is already taken" };
  }
  return { available: true, username: norm };
}

/**
 * `usernames/{handle}`: the document a username save claims, in the same
 * transaction as the profile write, so two saves of one handle contend on
 * it and only one commits. Whether a handle is taken is still decided by
 * the profiles holding it (handles from before claims have none).
 */
export const USERNAMES_COLLECTION = "usernames";

export async function updateOwnUsername(
  ds: DataSource,
  uid: string | null,
  username: string,
): Promise<{ ok: boolean; error?: string; username?: string }> {
  if (!uid) throw new DbQueryError("not_authenticated", "42501");
  const norm = (username ?? "").trim().toLowerCase();
  const check = await checkUsernameAvailable(ds, norm, uid);
  if (!check.available) return { ok: false, error: check.error };
  const now = new Date().toISOString();
  const claimed = await runScoringTransaction({ ds }, async (t) => {
    const [me, , holders] = await Promise.all([
      t.getById("users", uid),
      t.getById(USERNAMES_COLLECTION, norm),
      t.query("users", [{ field: "username", op: "==", value: norm }]),
    ]);
    if (!isHere(me)) throw new DbQueryError("player_not_found", "22000");
    if (holders.some((u) => u.id !== uid)) return false;
    if (typeof me.username === "string" && me.username !== norm) {
      t.delete(USERNAMES_COLLECTION, me.username);
    }
    t.put(USERNAMES_COLLECTION, norm, { user_id: uid, created_at: now });
    t.patch("users", uid, { username: norm, updated_at: now });
    return true;
  });
  if (!claimed) return { ok: false, error: "This username is already taken" };
  // Through the data source too: search keys follow it.
  await ds.update("users", uid, { username: norm, updated_at: now });
  // The copies of the handle (squad rosters, club memberships, leaderboard
  // names) explicitly: on Firestore the transaction above has stored it
  // already, so the update sees no change and skipped them (squads kept
  // showing the old @handle). Saving the same handle again repairs them.
  await refreshPlayerIdentity(ds, uid);
  return { ok: true, username: norm };
}

/**
 * Rewrites every reference to `oldId` so an existing profile (seeded,
 * invited or created inline) is owned by the authenticated account.
 */
export async function remapUserId(
  ds: DataSource,
  oldId: string,
  newId: string,
): Promise<void> {
  if (oldId === newId) return;
  // Nested ids first: it finds the matches through the old team_players.
  const matches = await remapScorecardUserId(ds, oldId, newId);
  await rewriteUserReferences(ds, oldId, newId);
  const old = await ds.getById("users", oldId);
  if (old) {
    const copy: Record<string, unknown> = { ...old };
    delete copy.id;
    await ds.insert("users", [{ ...copy, id: newId }]);
    await ds.delete("users", oldId);
    // For what still has the old id: a link to them, a ball on a scorer's phone.
    const now = new Date().toISOString();
    const gone: PlayerMerge = {
      to: newId,
      how: "invited",
      by: [],
      begun_at: now,
      done_at: now,
      matches,
      squads: [],
      ...profileKept(old),
    };
    await ds.insert(PLAYER_MERGES, [{ id: oldId, ...gone }]);
  }
  await moveUserPrivate(ds, oldId, newId);
  await closeClaims(ds, oldId, newId, { done: true });
  // Once the profile has its new id, so the scorecards name the player.
  await refreshLiveScorecards(ds, matches);
}

/** Rows naming a person once per group (a squad, a club's members). */
const ONE_ROW_PER_USER: Partial<Record<string, string>> = {
  team_players: "team_id",
  club_memberships: "club_id",
};

const hasRole = (row: Doc) => !!row.role_in_team && row.role_in_team !== "player";

/**
 * Points everything in `USER_REFERENCES`, and follows and blocks of the
 * player, at `newId`. `merge`: `newId` is an existing player, so a squad or club
 * holding both keeps one row.
 */
export async function rewriteUserReferences(
  ds: DataSource,
  oldId: string,
  newId: string,
  { merge = false }: { merge?: boolean } = {},
): Promise<void> {
  for (const ref of USER_REFERENCES) {
    if (ref.array) {
      const rows = await ds.query(ref.table, [
        { field: ref.column, op: "array-contains", value: oldId },
      ]);
      for (const row of rows) {
        const arr = row[ref.column];
        if (Array.isArray(arr) && arr.includes(oldId)) {
          // Once, where both were on it.
          await ds.update(ref.table, row.id, {
            [ref.column]: [...new Set(arr.map((v) => (v === oldId ? newId : v)))],
          });
        }
      }
      continue;
    }
    const rows = await ds.query(ref.table, [
      { field: ref.column, op: "==", value: oldId },
    ]);
    const group = merge ? ONE_ROW_PER_USER[ref.table] : undefined;
    for (const row of rows) {
      if (group && ref.column === "user_id") {
        const held = await ds.query(
          ref.table,
          [
            { field: group, op: "==", value: row[group] },
            { field: "user_id", op: "==", value: newId },
          ],
          { limit: 2 },
        );
        // Not this row itself: two phones may be finishing one merge.
        const own = held.find((h) => h.id !== row.id);
        if (own) {
          // Whichever of the two was the captain or the keeper, they still are.
          if (hasRole(row) && !hasRole(own)) {
            await ds.update(ref.table, own.id, { role_in_team: row.role_in_team, role_since: row.role_since ?? row.created_at ?? null });
          }
          await ds.delete(ref.table, row.id);
          continue;
        }
      }
      await ds.update(ref.table, row.id, { [ref.column]: newId });
    }
  }
  await renameFollowTarget(
    ds,
    followKey("player", oldId),
    followKey("player", newId),
  );
  await renameInBlocks(ds, oldId, newId);
  // Auctions name their players and owners inside lists.
  await remapAuctionUser(ds, oldId, newId);
  // Whoever went into them before is the new one too: one step leads there.
  for (const { id } of await ds.query(PLAYER_MERGES, [{ field: "to", op: "==", value: oldId }])) {
    await ds.update(PLAYER_MERGES, id, { to: newId });
  }
}

function buildUserDoc(values: Partial<UsersRow> & { id: string }): Doc {
  const now = new Date().toISOString();
  const doc: Doc = { id: values.id };
  const defaults = TABLE_DEFAULTS.users ?? {};
  for (const col of TABLE_COLUMNS.users) {
    if (col === "id") continue;
    if (
      col in values &&
      (values as Record<string, unknown>)[col] !== undefined
    ) {
      doc[col] = (values as Record<string, unknown>)[col];
    } else if (col === "created_at" || col === "updated_at") {
      doc[col] = now;
    } else if (col in defaults) {
      doc[col] = defaults[col];
    } else {
      doc[col] = null;
    }
  }
  return doc;
}

const faceOf = ({ full_name, avatar_url }: UsersRow) => ({
  full_name,
  avatar_url: avatar_url ?? null,
});

/** Profile fields to patch, or null when nothing changed (saves a write). */
function profilePatch(
  row: UsersRow,
  values: { fullName: string; avatarUrl: string | null; username: string },
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (
    (!row.full_name || row.full_name === "Player") &&
    values.fullName !== row.full_name
  ) {
    patch.full_name = values.fullName;
  }
  // Google's picture, unless the player chose their own photo or none.
  if (
    !row.avatar_source &&
    values.avatarUrl &&
    values.avatarUrl !== row.avatar_url
  ) {
    patch.avatar_url = values.avatarUrl;
  }
  if (values.username !== row.username) patch.username = values.username;
  return Object.keys(patch).length ? patch : null;
}

/**
 * Guarantees a `users` profile (and its `users_private` contact details)
 * exists for the signed-in account, re-mapping a pre-existing profile with
 * the same email/phone onto the auth uid. Runs before most mutations, so
 * it only writes when something actually changed.
 */
export async function ensureOwnProfile(
  ds: DataSource,
  user: AppUser | null,
  /** The account's `users` document, when the caller has just read it. */
  known?: UsersRow | null,
): Promise<{
  ok: boolean;
  user_id: string;
  username: string | null;
  action: string;
  /** As the profile has them now. */
  full_name: string;
  avatar_url: string | null;
}> {
  if (!user?.id) throw new DbQueryError("not_authenticated", "42501");
  const uid = user.id;
  const meta = user.user_metadata ?? {};
  let email = user.email ? user.email.toLowerCase() : null;
  const phone = user.phone || null;
  const fullName =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    // Never an email or a phone number: names are public.
    "Player";
  const avatarUrl =
    typeof meta.avatar_url === "string" && meta.avatar_url
      ? meta.avatar_url
      : null;
  const now = new Date().toISOString();
  // `undefined` keeps the stored value when the token has none.
  const contact = { email: email ?? undefined, phone: phone ?? undefined };

  // A: profile already keyed by the auth uid.
  const [existing, existingPrivate] = (await Promise.all([
    known === undefined ? ds.getById("users", uid) : known,
    getUserPrivate(ds, uid),
  ])) as [UsersRow | null, Awaited<ReturnType<typeof getUserPrivate>>];
  // A sign-in from before they deleted their account does not bring it back.
  if (existing && !isHere(existing)) throw new DbQueryError("account_deleted", "42501");
  if (existing) {
    const username =
      existing.username ??
      (await generateUniqueUsername(ds, fullName, uid));
    const patch = profilePatch(existing, { fullName, avatarUrl, username });
    if (patch) await ds.update("users", uid, { ...patch, updated_at: now });
    await upsertUserPrivate(ds, uid, contact, existingPrivate);
    return { ok: true, user_id: uid, username, action: "updated", ...faceOf({ ...existing, ...patch }) };
  }

  // B: profile exists under a different id with the same email / phone.
  const firstProfile = async (ids: string[]) => {
    for (const id of ids) {
      if (id === uid) continue;
      const row = (await ds.getById("users", id)) as unknown as UsersRow | null;
      // Invited, but half of their matches are somebody else's by now.
      const gone = row?.is_placeholder === true && (await holderOf(ds, id))?.moved;
      // (Nor the emptied profile of an account they deleted.)
      if (isHere(row) && !gone) return row;
    }
    return null;
  };
  let match = await firstProfile(await userIdsByEmail(ds, email));
  if (!match && phone)
    match = await firstProfile(await userIdsByPhone(ds, phone));
  if (match) {
    const username =
      match.username ??
      (await generateUniqueUsername(ds, fullName, uid));
    const patch = profilePatch(match, { fullName, avatarUrl, username });
    // A squad player claimed by the person signing in has an account now.
    if (match.is_placeholder) {
      await ds.update("users", match.id, {
        ...patch,
        is_placeholder: false,
        updated_at: now,
      });
    } else if (patch) {
      await ds.update("users", match.id, { ...patch, updated_at: now });
    }
    await upsertUserPrivate(ds, match.id, contact);
    await remapUserId(ds, match.id, uid);
    return { ok: true, user_id: uid, username, action: "remapped", ...faceOf({ ...match, ...patch }) };
  }

  // C: brand new profile.
  if (!email && !phone) {
    email = `player-${uid.slice(0, 8)}@players.local`;
  }
  const username = await generateUniqueUsername(ds, fullName, uid);
  await ds.insert("users", [
    buildUserDoc({
      id: uid,
      full_name: fullName,
      avatar_url: avatarUrl,
      username,
    }),
  ]);
  await upsertUserPrivate(ds, uid, { email, phone }, existingPrivate);
  return { ok: true, user_id: uid, username, action: "created", full_name: fullName, avatar_url: avatarUrl };
}

/**
 * Whether `userId` scores `matchId`, a match `teamId` plays in, before or
 * after it ends: a finished match's scorers may still correct it (a wrong
 * player replaced by the one who played, `replace_player`), which can mean
 * adding that player to the squad.
 */
async function scoresMatchOf(
  ds: DataSource,
  matchId: string | null | undefined,
  teamId: string,
  userId: string,
): Promise<boolean> {
  if (!matchId) return false;
  const match = (await ds.getById(
    "matches",
    matchId,
  )) as unknown as MatchesRow | null;
  if (!match) return false;
  if (match.team1_id !== teamId && match.team2_id !== teamId) return false;
  return isMatchAdmin(ds, matchId, userId, match);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether the caller adds somebody for a match they are scoring, or have
 * scored: play is never held up by who blocked whom, or somebody could keep
 * out of a squad that is playing now. A fixture for another day waits.
 */
async function forScoring(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null | undefined,
): Promise<boolean> {
  if (!(await scoresMatchOf(ds, matchId, teamId, callerId))) return false;
  const match = await ds.getById("matches", matchId!);
  const start = Date.parse(String(match?.scheduled_at));
  return match?.status !== "scheduled" || !(start > Date.now() + DAY_MS);
}

/**
 * Who may add players to a team: its creator, captain or vice-captain, a
 * club admin, or (with `matchId`) a scorer of a match it plays. Null: no
 * such team.
 */
async function mayAddPlayers(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null | undefined,
): Promise<boolean | null> {
  const team = (await ds.getById(
    "teams",
    teamId,
  )) as unknown as TeamsRow | null;
  if (!team) return null;
  return (
    leadsTeam(team, callerId) ||
    // Before the club: from the scoring screen this is the usual answer.
    (await scoresMatchOf(ds, matchId, teamId, callerId)) ||
    (await isClubAdmin(ds, team.club_id, callerId))
  );
}

export async function assertMayAddPlayers(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null | undefined,
): Promise<void> {
  const may = await mayAddPlayers(ds, callerId, teamId, matchId);
  if (may === null) throw new DbQueryError("team_not_found", "22000");
  if (!may) {
    throw new DbQueryError(
      "not_authorized: Not authorized to add players to this team",
      "42501",
    );
  }
}

/** Refusals of `assertMayActForPlaceholder`, for the actions to word. */
export const PLACEHOLDER_OF_OTHER_TEAM = "placeholder_of_other_team";
export const PLACEHOLDER_IN_OTHER_TEAMS = "placeholder_in_other_teams";

/** The teams whose squads have the player. */
export async function squadTeamsOf(ds: DataSource, userId: string): Promise<string[]> {
  const rows = await ds.query("team_players", [
    { field: "user_id", op: "==", value: userId },
  ]);
  return Array.from(new Set(rows.map((r) => String(r.team_id))));
}

/**
 * The teams a player has played for, from their match records: the
 * batting side of each innings they batted in, the other side of each they
 * bowled in (fielding alone names no innings). Reads their records (or takes
 * those `known`), then those innings and matches.
 */
export async function teamsPlayedFor(
  ds: DataSource,
  userId: string,
  known?: Doc[],
): Promise<string[]> {
  const records = (known ??
    (await ds.query(PLAYER_MATCHES_COLLECTION, [
      { field: "user_id", op: "==", value: userId },
    ]))) as unknown as PlayerMatchesRow[];
  const batted = new Set(records.flatMap((r) => r.batting ?? []).map((b) => b.innings_id));
  const bowled = new Set(records.flatMap((r) => r.bowling ?? []).map((b) => b.innings_id));
  if (!batted.size && !bowled.size) return [];
  const [innings, matches] = await Promise.all([
    ds.getByIds("innings", [...new Set([...batted, ...bowled])]),
    ds.getByIds("matches", [...new Set(records.map((r) => r.match_id))]),
  ]);
  const sides = new Map(matches.map((m) => [m.id, [m.team1_id, m.team2_id]]));
  const teams = new Set<unknown>();
  for (const inn of innings) {
    if (batted.has(inn.id)) teams.add(inn.team_id);
    if (bowled.has(inn.id)) {
      teams.add(sides.get(String(inn.match_id))?.find((t) => t !== inn.team_id));
    }
  }
  return [...teams].filter((t): t is string => typeof t === "string" && !!t);
}

/** Whether one of `people` may add players to any of `teams`. */
async function runsAnyOf(
  ds: DataSource,
  people: string[],
  teams: string[],
  matchId: string | null,
): Promise<boolean> {
  const say = await Promise.all(
    people.flatMap((person) =>
      teams.map((teamId) => mayAddPlayers(ds, person, teamId, matchId)),
    ),
  );
  return say.includes(true);
}

/**
 * Whose say over other teams the caller acts with when adding a player to
 * `teamId`: their own and, for a scorer the creator of `matchId` invited
 * (`match_admins`, a match `teamId` plays in), the creator's too: such a
 * co-scorer may bring in a regular from the creator's other squads, as the
 * creator could from the same screen. Before, they were told only an admin
 * could add them, and made a second profile instead.
 */
async function actingFor(
  ds: DataSource,
  callerId: string,
  teamId: string,
  matchId: string | null,
): Promise<string[]> {
  if (!matchId) return [callerId];
  const match = (await ds.getById(
    "matches",
    matchId,
  )) as unknown as MatchesRow | null;
  const creator = match?.created_by;
  if (!match || !creator || creator === callerId) return [callerId];
  if (match.team1_id !== teamId && match.team2_id !== teamId) return [callerId];
  // Only the scorers the creator invited (`match_admins`): club admins and
  // tournament organisers who may also score keep their own say.
  return (match.match_admins ?? []).includes(callerId)
    ? [callerId, creator]
    : [callerId];
}

/**
 * Authority over a placeholder (a player with no account) comes from the
 * teams that already have it, never from a squad anyone may add it to:
 * handing its records or identity to someone (a merge) takes every team
 * whose squad has it (`every`); adding it to another squad takes one of
 * them, or else a team it has played for (one that took it out of the
 * squad by mistake, say); a match's scorer adding it to one of the match's
 * teams also has the match creator's say ({@link actingFor}). `known`: a
 * team the caller is known to run.
 */
export async function assertMayActForPlaceholder(
  ds: DataSource,
  callerId: string,
  userId: string,
  {
    every,
    known,
    matchId = null,
  }: { every: boolean; known: string; matchId?: string | null },
): Promise<void> {
  const teams = await squadTeamsOf(ds, userId);
  const others = teams.filter((teamId) => teamId !== known);
  if (every) {
    const say = await Promise.all(
      others.map((teamId) => mayAddPlayers(ds, callerId, teamId, null)),
    );
    // A team since deleted (null) takes no say.
    if (!say.includes(false)) return;
    throw new DbQueryError(
      `not_authorized: ${PLACEHOLDER_IN_OTHER_TEAMS}`,
      "42501",
    );
  }
  if (teams.includes(known)) return;
  const people = await actingFor(ds, callerId, known, matchId);
  if (await runsAnyOf(ds, people, teams, matchId)) return;
  const played = (await teamsPlayedFor(ds, userId)).filter(
    (teamId) => !teams.includes(teamId),
  );
  if (
    played.includes(known) ||
    (await runsAnyOf(ds, people, played, matchId))
  ) {
    return;
  }
  throw new DbQueryError(`not_authorized: ${PLACEHOLDER_OF_OTHER_TEAM}`, "42501");
}

/**
 * A profile for a player with no account yet (`is_placeholder`), as the
 * scoring screen makes them for a squad and the auction for an approved
 * registration. `ds` must keep derived fields (search keys). Callers check
 * who may. With `id`, the profile is made under that id, once: asking
 * again answers the one there is, or whom they have become since, so a step
 * repeated after a failure (or tapped twice) cannot make a second player.
 *
 * Somebody else types or pastes the name, and it stands on public pages: a
 * phone number or an address in it is left out. One that is nothing else is
 * refused before anything is written. `name`: as it is kept.
 */
export async function createPlaceholderProfile(
  ds: DataSource,
  fullName: string,
  details: Partial<
    Pick<UsersRow, "playing_role" | "batting_hand" | "bowling_style">
  > = {},
  id?: string,
): Promise<{ userId: string; username: string; name: string }> {
  const name = withoutContact(fullName);
  if (!name) throw new DbQueryError("Enter the player's name", "22023");
  if (id) {
    const existing = (await ds.getById("users", id)) as unknown as UsersRow | null;
    if (existing) return { userId: id, username: existing.username ?? "", name };
    const now = (await playersNow(ds, [id]))[id];
    if (now) return { userId: now, username: "", name };
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "") || "player";
  const username = await generateUniqueUsername(ds, name, null);
  const userId = id ?? newId();
  await ds.insert("users", [
    buildUserDoc({
      id: userId,
      full_name: name,
      username,
      is_placeholder: true,
      ...details,
    }),
  ]);
  await upsertUserPrivate(
    ds,
    userId,
    { email: `player.${slug}.${userId.slice(0, 8)}@players.local` },
    null,
  );
  return { userId, username, name };
}

export async function createTeamPlayer(
  ds: DataSource,
  callerId: string | null,
  teamId: string,
  fullName: string,
  jerseyNumber?: number | null,
  /**
   * The match the player is added for: its scorers (including invited
   * co-scorers, `match_admins`) may add players to either of its teams,
   * during it or (to correct it) after.
   */
  matchId?: string | null,
  /**
   * The id of the request that adds them, from a scoring screen that shows
   * the player before the server has them: the profile is made under the
   * id worked out from it (`~/lib/squad-player-id`, the same on the phone),
   * once, so the request sent again (a reply lost on a weak signal) is one
   * player and one squad entry. Never an id from the phone itself.
   */
  requestId?: string | null,
): Promise<{
  user_id: string;
  full_name: string;
  jersey_number: number | null;
  username: string;
}> {
  if (!callerId) throw new DbQueryError("Authentication required", "42501");
  if (requestId && !SQUAD_REQUEST_ID.test(requestId)) {
    throw new DbQueryError("Not a valid request id for a new player", "22023");
  }

  await assertMayAddPlayers(ds, callerId, teamId, matchId);

  const id = requestId ? squadPlayerIdOf(teamId, requestId) : undefined;
  const { userId, username, name } = await createPlaceholderProfile(
    ds,
    fullName ?? "",
    {},
    id,
  );
  // Under a request's id this may be a repeat: the squad entry is there.
  const already = id
    ? await ds.query(
        "team_players",
        [
          { field: "team_id", op: "==", value: teamId },
          { field: "user_id", op: "==", value: userId },
        ],
        { limit: 1 },
      )
    : [];
  if (already.length === 0) {
    await ds.insert("team_players", [
      {
        // Under a request's id the entry has an id of its own too: asked
        // twice at once, it is written once.
        id: id ? squadEntryIdOf(teamId, userId) : newId(),
        team_id: teamId,
        user_id: userId,
        jersey_number: jerseyNumber ?? null,
        batting_order: null,
        is_playing_xi: true,
        role_in_team: null,
        added_by: callerId,
        created_at: new Date().toISOString(),
      },
    ]);
  }
  return {
    user_id: userId,
    full_name: name,
    jersey_number: jerseyNumber ?? null,
    username,
  };
}

/** Players one request may add to a squad (two sides' worth). */
export const ADD_PLAYERS_MAX = 30;

/**
 * Adds several players who have profiles to a team's squad in one request:
 * a side made for the day is picked from the people who play every week,
 * and adding them one at a time was a request, and a wait, for each. The
 * rules are `addTeamPlayer`'s, asked of each player: those who may not be
 * added are answered with why (`refused`), the rest are added, each once
 * (the entry's id is worked out from the team and the player, so the same
 * request sent twice writes the same entries).
 */
export async function addTeamPlayers(
  ds: DataSource,
  callerId: string | null,
  teamId: string,
  userIds: readonly string[],
  matchId?: string | null,
): Promise<{
  added: { user_id: string; full_name: string }[];
  refused: { user_id: string; reason: string }[];
}> {
  if (!callerId) throw new DbQueryError("Authentication required", "42501");
  const ids = Array.from(new Set(userIds));
  if (ids.length > ADD_PLAYERS_MAX) {
    throw new DbQueryError("too_many_players", "22000");
  }
  await assertMayAddPlayers(ds, callerId, teamId, matchId);
  if (ids.length === 0) return { added: [], refused: [] };

  const [profiles, squad] = await Promise.all([
    ds.getByIds("users", ids),
    ds.query("team_players", [{ field: "team_id", op: "==", value: teamId }]),
  ]);
  const byId = new Map(
    (profiles as unknown as UsersRow[]).map((u) => [u.id, u]),
  );
  // As in `addTeamPlayer`.
  const now = await playersNow(ds, ids.filter((id) => !byId.has(id)));
  if (Object.keys(now).length) return addTeamPlayers(ds, callerId, teamId, ids.map((id) => now[id] ?? id), matchId);
  const inSquad = new Set(squad.map((r) => String(r.user_id)));
  const withAccount = (id: string) => byId.get(id)?.is_placeholder !== true;
  const blockedBy = ids.some((id) => !inSquad.has(id) && withAccount(id))
    ? blockersOf(ds, callerId)
    : new Set<string>();
  // Why each may not be added (null: they may), asked side by side.
  const reasons = await Promise.all(
    ids.map(async (id): Promise<string | null> => {
      if (!isHere(byId.get(id))) return "player_not_found";
      if (inSquad.has(id)) return null;
      if (withAccount(id)) {
        return (await blockedBy).has(id) &&
          !(await forScoring(ds, callerId, teamId, matchId))
          ? CANNOT_BE_ADDED
          : null;
      }
      try {
        await assertMayActForPlaceholder(ds, callerId, id, {
          every: false,
          known: teamId,
          matchId,
        });
        return null;
      } catch (err) {
        if (err instanceof DbQueryError) return err.message;
        throw err;
      }
    }),
  );
  const added: { user_id: string; full_name: string }[] = [];
  const refused: { user_id: string; reason: string }[] = [];
  ids.forEach((id, at) => {
    const reason = reasons[at];
    if (reason) refused.push({ user_id: id, reason });
    else {
      added.push({
        user_id: id,
        full_name: byId.get(id)?.full_name ?? "Player",
      });
    }
  });
  const fresh = added.filter((p) => !inSquad.has(p.user_id));
  await putInSquad(ds, callerId, teamId, fresh);
  return { added, refused };
}

/** Each once: the entry's id is worked out from the team and the player. */
async function putInSquad(
  ds: DataSource,
  callerId: string,
  teamId: string,
  players: readonly { user_id: string }[],
): Promise<void> {
  if (players.length === 0) return;
  const now = new Date().toISOString();
  await ds.insert(
    "team_players",
    players.map((p) => ({
      id: squadEntryIdOf(teamId, p.user_id),
      team_id: teamId,
      user_id: p.user_id,
      jersey_number: null,
      batting_order: null,
      is_playing_xi: true,
      role_in_team: null,
      added_by: callerId,
      created_at: now,
    })),
  );
}

/**
 * Adds several people who are not on OpenScorer to a squad, from a pasted
 * list of names. As for an auction, whoever may be somebody known is held
 * back, with why (`sortNewNames`). One who is in the squad by that very name
 * counts as added: the list goes round again as it grows, or was sent again
 * as no answer came. Under the same `requestId` it makes nobody twice.
 */
export async function createTeamPlayers(
  ds: DataSource,
  callerId: string | null,
  teamId: string,
  list: readonly string[],
  requestId: string,
  /** Who on OpenScorer may be meant, the club's members first. It throws when it could not look. */
  similarTo: (
    name: string,
    clubId: string | null,
  ) => Promise<{ id: string; name: string } | null>,
  /** Takes them from the caller's allowance for today, or throws. */
  spend: (count: number) => Promise<void> = async () => undefined,
): Promise<{
  added: { user_id: string; full_name: string }[];
  held: HeldNames;
}> {
  if (!callerId) throw new DbQueryError("Authentication required", "42501");
  if (!SQUAD_REQUEST_ID.test(requestId)) {
    throw new DbQueryError("Not a valid request id for new players", "22023");
  }
  const names = namesSent(list);
  if (names.length === 0) {
    throw new DbQueryError("Enter at least one name", "22023");
  }
  if (names.length > MAX_NEW_AT_ONCE) {
    throw new DbQueryError(
      `Add up to ${MAX_NEW_AT_ONCE} names at a time`,
      "22023",
    );
  }
  await assertMayAddPlayers(ds, callerId, teamId, null);
  // Now that it is a real list of somebody who may: each name costs a look-up.
  await spend(names.length);

  const team = (await ds.getById(
    "teams",
    teamId,
  )) as unknown as TeamsRow | null;
  const squad = (team?.roster ?? []).flatMap(({ user_id, user }) =>
    user_id ? [{ id: user_id, name: user?.full_name ?? "" }] : [],
  );
  const idOf = (name: string) =>
    squadPlayerIdOf(teamId, `${requestId}:${name.toLowerCase()}`);
  const { fresh, held } = await sortNewNames(
    names.filter((name) => !sameNamePlayer(name, squad)),
    squad,
    "the team",
    async (name) => {
      const twin = await similarTo(name, team?.club_id ?? null);
      // Not whom this list has made itself, in a try that ended half way.
      return twin && twin.id !== idOf(name) ? twin.name : null;
    },
  );
  const added = names.flatMap((name) => {
    const there = sameNamePlayer(name, squad);
    return there ? [{ user_id: there.id, full_name: there.name }] : [];
  });
  const made: { user_id: string; full_name: string }[] = [];
  for (const name of fresh) {
    const { userId } = await createPlaceholderProfile(ds, name, {}, idOf(name));
    made.push({ user_id: userId, full_name: name });
  }
  await putInSquad(ds, callerId, teamId, made);
  return { added: [...added, ...made], held };
}

/**
 * Adds a registered player to a team's squad: the scorer picks someone who
 * already has a profile instead of creating a second one. The same people
 * may do it as `createTeamPlayer`; a placeholder, only someone who may add
 * players to a team that already has it. A phone keeps the players it added
 * last: one of them who is somebody else by now is added as that one.
 * Whoever blocked the caller is not added, but from the scoring screen.
 */
export async function addTeamPlayer(
  ds: DataSource,
  callerId: string | null,
  teamId: string,
  userId: string,
  matchId?: string | null,
  /** From a phone's queue, with balls behind it that name them: nobody is asked whom they blocked. */
  queued = false,
): Promise<{ user_id: string; full_name: string }> {
  if (!callerId) throw new DbQueryError("Authentication required", "42501");
  await assertMayAddPlayers(ds, callerId, teamId, matchId);

  const user = (await ds.getById(
    "users",
    userId,
  )) as unknown as UsersRow | null;
  if (!isHere(user)) {
    const now = (await playersNow(ds, [userId]))[userId];
    if (now) return addTeamPlayer(ds, callerId, teamId, now, matchId, queued);
    throw new DbQueryError("player_not_found", "22000");
  }
  if (user.is_placeholder === true) {
    await assertMayActForPlaceholder(ds, callerId, userId, {
      every: false,
      known: teamId,
      matchId,
    });
  }
  const asked = !queued && user.is_placeholder !== true && userId !== callerId;
  const [already, blocked] = await Promise.all([
    ds.query(
      "team_players",
      [
        { field: "team_id", op: "==", value: teamId },
        { field: "user_id", op: "==", value: userId },
      ],
      { limit: 1 },
    ),
    asked && hasBlocked(ds, userId, callerId),
  ]);
  if (already.length === 0) {
    if (blocked && !(await forScoring(ds, callerId, teamId, matchId))) {
      throw new DbQueryError(CANNOT_BE_ADDED, "42501");
    }
    await ds.insert("team_players", [
      {
        id: newId(),
        team_id: teamId,
        user_id: userId,
        jersey_number: null,
        batting_order: null,
        is_playing_xi: true,
        role_in_team: null,
        added_by: callerId,
        created_at: new Date().toISOString(),
      },
    ]);
  }
  return { user_id: userId, full_name: user.full_name ?? "Player" };
}
