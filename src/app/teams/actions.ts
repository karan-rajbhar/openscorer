"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { withoutContact } from "~/lib/auction/names";
import { BLOCKED_MESSAGE, limitMessage } from "~/lib/firebase/rpc/allowance";
import type { Doc } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import type { ServerClient } from "~/lib/firebase/server-client";
import { matchesSearch, searchKey } from "~/lib/firebase/derive.mjs";
import { sortRows } from "~/lib/firebase/filters";
import { prefixSearch } from "~/lib/firebase/search";
import { keysetPage, PAGE_SIZE, parseCursor } from "~/lib/keyset";
import { searchPlayers } from "~/lib/firebase/search-players";
import { createServerClient } from "~/lib/firebase/server";
import { serverDataSource } from "~/lib/firebase/server-ds";
import { canManageTeam, isClubAdminOf } from "~/lib/firebase/permissions";
import {
  notifySquadChanged,
  refreshLiveMatchesFor,
} from "~/lib/firebase/live-sync";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { isHere } from "~/lib/former-player";
import { similarNamePlayer } from "~/lib/player-search";
import {
  createTeamPlayers,
  PLACEHOLDER_IN_OTHER_TEAMS,
  PLACEHOLDER_OF_OTHER_TEAM,
} from "~/lib/firebase/rpc/profiles";
import { PLAYER_GONE } from "~/lib/firebase/rpc/claim-docs";
import type { TeamDeletion } from "~/lib/firebase/rpc/delete-team";
import { friendlyError } from "~/app/matches/errors";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseTeamColor } from "~/lib/team-colors";
import { readImageUpload } from "~/lib/image-upload";
import { idOfRequest, inTurn, madeBefore } from "~/lib/made-once";
import { maskEmail } from "~/lib/mask-email";
import { personNameError } from "~/lib/person-name";
import { NAME_REMOVED } from "~/lib/reports/words";
import { SQUAD_REQUEST_ID, squadPlayerIdOf } from "~/lib/squad-player-id";
import {
  isPlaceholderProfile,
  PLACEHOLDER_EMAIL_DOMAIN,
} from "~/lib/squad-claims";

export async function getTeams(filters?: {
  search?: string;
  type?: "club" | "match" | "tournament";
  /** Only return teams the current user has a stake in. */
  mine?: boolean;
  /** Keyset cursor of the "all teams" page (`~/lib/keyset`). */
  after?: string;
}) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (filters?.mine && !user) {
    return { data: [], error: null };
  }

  // `_count` comes first: it is served from the team's roster, whose player
  // snapshots then answer the captain lookup without a profile read.
  const SELECT = `
      *,
      name_lower,
      _count:team_players(count),
      captain:users!teams_captain_id_fkey(full_name)
    `;
  const searchFor = filters?.search ? searchKey(filters.search) : null;
  if (filters?.search && !searchFor) return { data: [], error: null };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows are loosely typed (see ResultRow)
  let data: any[] | null = null;
  let error: { message: string } | null = null;
  let next: string | null = null;
  if (user && filters?.mine) {
    // "mine" shows only teams the user has a stake in (created, lead, or
    // squad member): one indexed query per kind of stake instead of reading
    // every team. Without it (e.g. match-creation picker) all teams are
    // visible so opponents can be selected.
    const { data: playerRows, error: playerErr } = await db
      .from("team_players")
      .select("team_id")
      .eq("user_id", user.id);

    if (playerErr) {
      console.error(
        "Error fetching player team memberships:",
        playerErr.message || playerErr,
      );
    }

    const playerTeamIds =
      playerRows?.map((r) => r.team_id).filter(Boolean) ?? [];
    const results = await Promise.all([
      db.from("teams").select(SELECT).eq("created_by", user.id),
      db.from("teams").select(SELECT).eq("captain_id", user.id),
      db.from("teams").select(SELECT).eq("vice_captain_id", user.id),
      playerTeamIds.length
        ? db.from("teams").select(SELECT).in("id", playerTeamIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    error = results.find((r) => r.error)?.error ?? null;
    const byId = new Map<string, Record<string, unknown>>();
    for (const r of results) {
      for (const t of (r.data ?? []) as Record<string, unknown>[]) {
        byId.set(String(t.id), t);
      }
    }
    // The user's own teams are few: search / type are checked in memory.
    data = sortRows(
      [...byId.values()]
        .filter(
          (t) =>
            (!filters.type || t.team_type === filters.type) &&
            (!searchFor ||
              matchesSearch(filters.search, [t.name, t.short_name])),
        )
        .sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1)) as Doc[],
      [{ field: "created_at", ascending: false, nullsFirst: true }],
    );
  } else if (filters?.search) {
    // Word-prefix match on name / short name: one page, in name order.
    const found = await prefixSearch(
      db,
      "teams",
      filters.search,
      SELECT,
      PAGE_SIZE,
    );
    data = found.data.filter(
      (t) => !filters.type || t.team_type === filters.type,
    );
    error = found.error ? { message: found.error } : null;
  } else {
    // Every team, a page at a time in name order (keyset, no scan).
    const cursor = parseCursor(filters?.after);
    let query = db.from("teams").select(SELECT).order("name_lower");
    if (filters?.type) query = query.eq("team_type", filters.type);
    if (cursor) query = query.after(cursor.value, cursor.id);
    const res = await query.limit(PAGE_SIZE + 1);
    error = res.error;
    if (res.data) {
      const page = keysetPage(
        res.data as Array<{ id: string; name_lower?: string | null }>,
        (t) => t.name_lower ?? "",
      );
      data = page.rows;
      next = page.next;
    }
  }

  if (error || !data) {
    console.error("Error fetching teams:", error?.message || error);
    return { data: null, error: error?.message ?? "Failed to load teams" };
  }

  // Calculate player count from the _count aggregation
  // Count relations come back as a one-element array
  const teamsWithCount = data.map((team) => ({
    ...team,
    player_count:
      Array.isArray(team._count) && team._count.length > 0
        ? (team._count[0]?.count ?? 0)
        : 0,
  }));

  return { data: teamsWithCount, error: null, next };
}

export async function getTeam(id: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  ) {
    return { data: null, error: "Invalid team ID" };
  }

  const db = await createServerClient();

  // team_players first: served from the team's roster, whose player
  // snapshots then answer the captain / vice-captain / creator lookups.
  const { data, error } = await db
    .from("teams")
    .select(
      `
      *,
      team_players(
        *,
        user:users!team_players_user_id_fkey(id, full_name, avatar_url)
      ),
      captain:users!teams_captain_id_fkey(id, full_name, avatar_url),
      vice_captain:users!teams_vice_captain_id_fkey(id, full_name, avatar_url),
      created_by_user:users!teams_created_by_fkey(full_name)
    `,
    )
    .eq("id", id)
    .single();

  if (error) {
    console.error("Error fetching team:", error);
    return { data: null, error: error.message };
  }

  return { data, error: null };
}

/** Longest team name (what the team forms allow). */
const TEAM_NAME_MAX = 60;
/** Longest short name: what the scoreboard and overlay have room for. */
const SHORT_NAME_MAX = 5;

/** Why a new team's name or short name will not do, or null. */
function newTeamNameError(
  name: string,
  shortName: string | null,
): string | null {
  if (!name) return "Team name is required";
  if (name.length > TEAM_NAME_MAX) {
    return `Keep the team name to ${TEAM_NAME_MAX} characters`;
  }
  if (shortName && shortName.length > SHORT_NAME_MAX) {
    return `Short name: up to ${SHORT_NAME_MAX} letters`;
  }
  return null;
}

export async function createTeam(formData: FormData) {
  const db = await createServerClient();
  const name = (formData.get("name") as string)?.trim();
  const short_name = (formData.get("short_name") as string)?.trim() || null;
  const description = (formData.get("description") as string)?.trim() || null;
  const club_id = (formData.get("club_id") as string) || null;
  const team_type =
    (formData.get("team_type") as "club" | "match" | "tournament") || "club";
  // "I play for this team" (on by default): the creator joins the squad as
  // captain. Unticked (an organiser setting up a side), they only manage it.
  const joinsSquad = formData.get("join_squad") !== "false";
  const primary = parseTeamColor(formData.get("primary_color"));
  const secondary = parseTeamColor(formData.get("secondary_color"));

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return { error: "You must be logged in to create a team" };
  }

  await ensureUserProfile(db, user);

  const nameError = newTeamNameError(name ?? "", short_name);
  if (nameError) return { error: nameError };
  if (!primary.ok) return { error: primary.error };
  if (!secondary.ok) return { error: secondary.error };

  if (club_id) {
    const { data: club } = await db
      .from("clubs")
      .select("owner_id")
      .eq("id", club_id)
      .single();

    if (!club) {
      return { error: "Specified club does not exist" };
    }

    if (!(await isClubAdminOf(db, club_id, user.id, club))) {
      return {
        error:
          "You must be an owner or admin of the club to create teams for it",
      };
    }
  }

  const request = idOfRequest("teams", user.id, formData.get("request_id"));
  if (request.error) return { error: request.error };

  return inTurn(db, request.id, async () => {
    const before = await madeBefore(db, "teams", request.id);
    const refusal = before ? null : await allowanceRefusal(db, "team");
    if (refusal) return { error: refusal };

    const { data, error } = before
      ? { data: before, error: null }
      : await db
          .from("teams")
          .insert({
            ...(request.id ? { id: request.id } : {}),
            name,
            short_name,
            description,
            club_id,
            team_type,
            primary_color: primary.value,
            secondary_color: secondary.value,
            captain_id: joinsSquad ? user.id : null,
            created_by: user.id,
          })
          .select()
          .single();

    if (error) {
      console.error("Error creating team:", error);
      return { error: error.message };
    }

    if (data.captain_id === user.id) {
      // The creator plays for the team, as its captain. A team made before
      // may have them already: they are refused a second place.
      const { error: squadError } = await db.from("team_players").insert({
        team_id: data.id,
        user_id: user.id,
        role_in_team: "captain",
        is_playing_xi: true,
        added_by: user.id,
      });
      if (squadError && !before) {
        console.error("Error adding the creator:", squadError);
      }
    }

    revalidatePath("/teams");
    if (club_id) {
      revalidatePath(`/clubs/${club_id}`);
    }
    redirect(`/teams/${data.id}`);
  });
}

/**
 * Edits a team's name, short name and description. Allowed for those who
 * manage the team (`canManageTeam`: creator, captain, vice-captain, club
 * admins); the matches' team snapshots follow through the write hook.
 */
export async function updateTeam(
  teamId: string,
  input: {
    name: string;
    shortName?: string | null;
    description?: string | null;
    /** "#rrggbb", null to clear, undefined to leave as it is. */
    primaryColor?: string | null;
    secondaryColor?: string | null;
  },
): Promise<{ error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  if (!(await canManageTeam(db, teamId, user.id))) {
    return {
      error:
        "Only the team's creator, captain, vice-captain or a club admin can edit it",
    };
  }

  const name = (input.name ?? "").trim();
  if (!name) return { error: "Team name is required" };
  if (name.length > TEAM_NAME_MAX) {
    return { error: `Keep the team name to ${TEAM_NAME_MAX} characters` };
  }
  const shortName = (input.shortName ?? "").trim().toUpperCase() || null;
  const colors: Record<string, string | null> = {};
  for (const [field, value] of [
    ["primary_color", input.primaryColor],
    ["secondary_color", input.secondaryColor],
  ] as const) {
    if (value === undefined) continue;
    const parsed = parseTeamColor(value);
    if (!parsed.ok) return { error: parsed.error };
    colors[field] = parsed.value;
  }

  const { data: team } = await db
    .from("teams")
    .select("short_name, club_id")
    .eq("id", teamId)
    .maybeSingle();
  if (!team) return { error: "Team no longer exists" };
  // Older teams may keep a longer short name; a new one must fit.
  if (
    shortName &&
    shortName.length > SHORT_NAME_MAX &&
    shortName !== team.short_name
  ) {
    return { error: `Short name: up to ${SHORT_NAME_MAX} letters` };
  }

  const { error } = await db
    .from("teams")
    .update({
      name,
      short_name: shortName,
      description: (input.description ?? "").trim() || null,
      ...colors,
      updated_at: new Date().toISOString(),
    })
    .eq("id", teamId);
  if (error) {
    console.error("Error updating team:", error);
    return { error: error.message };
  }

  // Live matches of this team show its name: tell their viewers now.
  await refreshLiveMatchesFor(db, { teamId });
  revalidatePath(`/teams/${teamId}`);
  revalidatePath("/teams");
  if (team.club_id) revalidatePath(`/clubs/${team.club_id}`);
  return { error: null };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLACEHOLDER_DOMAIN = PLACEHOLDER_EMAIL_DOMAIN;

const OTHER_TEAMS_PLAYER =
  "Only an admin of a team this player is in or has played for can add them to a squad. Ask one of them to add this player, rather than adding them again under a new name";

/** A merge refusal in words: one of the player's teams is not the caller's. */
function mergeError(message: string): string {
  if (message.includes(PLACEHOLDER_IN_OTHER_TEAMS)) {
    return "Only an admin of every team this player is in can merge them";
  }
  return message.includes(PLAYER_GONE)
    ? "This player's matches are going to somebody else already"
    : friendlyError(message);
}

/**
 * The placeholder rule (`assertMayActForPlaceholder`): a squad anyone can
 * add a player to gives no say over them. `every`: the caller runs every
 * team whose squad has them (to hand on their identity); else a team that
 * has them or that they played for (to add them to `teamId`, which the
 * caller runs). The rpc's error message when refused.
 */
async function placeholderRefusal(
  db: ServerClient,
  teamId: string,
  playerId: string,
  every: boolean,
): Promise<string | null> {
  const { error } = await db.rpc("assert_may_act_for_placeholder", {
    p_team_id: teamId,
    p_user_id: playerId,
    p_every: every,
  });
  return error?.message ?? null;
}

/** Why the caller has no say over a player of this squad. `may`: what they want to do. */
async function squadRefusal(
  db: ServerClient,
  callerId: string,
  teamId: string,
  playerId: string,
  may: string,
): Promise<string | null> {
  if (!(await canManageTeam(db, teamId, callerId))) {
    return `Only the team's creator, captain, vice-captain or a club admin can ${may}`;
  }
  const { data: entry } = await db
    .from("team_players")
    .select("id")
    .eq("team_id", teamId)
    .eq("user_id", playerId)
    .maybeSingle();
  return entry ? null : "That player is not in this team's squad";
}

/** Why the caller may not invite a squad player to claim their profile. */
async function claimRefusal(
  db: ServerClient,
  callerId: string,
  teamId: string,
  playerId: string,
): Promise<string | null> {
  const refusal = await squadRefusal(db, callerId, teamId, playerId, "invite its players");
  if (refusal) return refusal;
  const refused = await placeholderRefusal(db, teamId, playerId, true);
  if (refused?.includes(PLACEHOLDER_IN_OTHER_TEAMS)) {
    return "Only an admin of every team they play for can invite this player";
  }
  return refused;
}

/**
 * "Invite to claim": a team admin gives a squad player who has no account
 * (a placeholder profile) their real Google email, or removes it again
 * (`email` null). The email is stored only in server-only users_private;
 * when that person first signs in with it, the profile sync re-maps this
 * profile, with its matches, onto their account (`ensureOwnProfile`).
 * Refused when another profile already holds the email (merging two
 * existing profiles is out of scope).
 */
export async function setPlayerClaimEmail(
  teamId: string,
  playerId: string,
  email: string | null,
): Promise<
  | { error: string }
  | { error: null; maskedEmail: string | null; shareEmail: string | null }
> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const refusal = await claimRefusal(db, user.id, teamId, playerId);
  if (refusal) return { error: refusal };

  const [{ data: profile }, { data: priv }] = await Promise.all([
    db
      .from("users")
      .select("id, full_name, is_placeholder")
      .eq("id", playerId)
      .maybeSingle(),
    db
      .from("users_private")
      .select("id, email")
      .eq("id", playerId)
      .maybeSingle(),
  ]);
  if (!profile) return { error: "That player no longer exists" };
  const currentEmail = (priv?.email as string | null | undefined) ?? null;
  if (!isPlaceholderProfile(profile.is_placeholder, currentEmail)) {
    return {
      error: `${profile.full_name ?? "This player"} already has a OpenScorer account`,
    };
  }

  const clean = (email ?? "").trim().toLowerCase();
  let stored: string;
  if (!clean) {
    // Back to a placeholder address nobody can sign in with.
    const slug =
      String(profile.full_name ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "") || "player";
    stored = `player.${slug}.${playerId.slice(0, 8)}${PLACEHOLDER_DOMAIN}`;
  } else {
    if (!EMAIL_PATTERN.test(clean) || clean.endsWith(PLACEHOLDER_DOMAIN)) {
      return { error: "Enter a valid email address" };
    }
    const limited = await allowanceRefusal(db, "invite");
    if (limited) return { error: limited };
    const { data: holders } = await db
      .from("users_private")
      .select("id")
      .eq("email", clean);
    const other = (holders ?? []).find((h) => h.id !== playerId);
    if (other) {
      const { data: owner } = await db
        .from("users")
        .select("full_name")
        .eq("id", other.id)
        .maybeSingle();
      return {
        error: `That email is already on OpenScorer as ${owner?.full_name ?? "another player"}`,
      };
    }
    stored = clean;
  }

  const now = new Date().toISOString();
  const { error } = priv
    ? await db
        .from("users_private")
        .update({ email: stored, updated_at: now })
        .eq("id", playerId)
    : await db.from("users_private").insert({
        id: playerId,
        email: stored,
        phone: null,
        created_at: now,
        updated_at: now,
      });
  if (error) {
    console.error("setPlayerClaimEmail error:", error);
    return { error: error.message };
  }
  if (profile.is_placeholder !== true) {
    await db
      .from("users")
      .update({ is_placeholder: true, updated_at: now })
      .eq("id", playerId);
  }

  revalidatePath(`/teams/${teamId}`);
  return clean
    ? { error: null, maskedEmail: maskEmail(clean), shareEmail: clean }
    : { error: null, maskedEmail: null, shareEmail: null };
}

/**
 * Corrects the name of a squad player who has no account: it was typed at the
 * ground, in a hurry. By the rules of a new player's name, and counted as one.
 * Its copies follow, also in a match being played (`DerivedFieldsDataSource`);
 * their @username stays, as links lead to it. `name`: as it is kept.
 */
export async function correctPlayerName(
  teamId: string,
  playerId: string,
  fullName: string,
): Promise<{ error: string } | { error: null; name: string }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const refusal = await squadRefusal(db, user.id, teamId, playerId, "correct its players' names");
  if (refusal) return { error: refusal };
  const [{ data: profile }, { data: priv }] = await Promise.all([
    db
      .from("users")
      .select("id, full_name, is_placeholder, is_former")
      .eq("id", playerId)
      .maybeSingle(),
    db.from("users_private").select("email").eq("id", playerId).maybeSingle(),
  ]);
  if (!isHere(profile)) return { error: "That player no longer exists" };
  if (!isPlaceholderProfile(profile.is_placeholder, priv?.email)) {
    return { error: `${profile.full_name} has an account, so only they can change their name` };
  }
  // The privacy policy promises it to whoever asked for that.
  if (profile.full_name === NAME_REMOVED) return { error: "This name was taken off after a report, so it stays off" };

  const name = withoutContact(typeof fullName === "string" ? fullName : "");
  const wrong = name ? personNameError(name) : "Enter the player's name";
  if (wrong) return { error: wrong };
  if (name === profile.full_name) return { error: null, name };
  const limited = await allowanceRefusal(db, "player");
  if (limited) return { error: limited };
  const { error } = await db
    .from("users")
    .update({ full_name: name, updated_at: new Date().toISOString() })
    .eq("id", playerId);
  if (error) {
    console.error("Error correcting a player's name:", error);
    return { error: error.message };
  }

  revalidatePath(`/teams/${teamId}`);
  revalidatePath(`/players/${playerId}`);
  return { error: null, name };
}

/**
 * Create a team without navigating away — used by inline flows such as
 * "new team" inside the create-match wizard. `requestId`: see `made-once`.
 */
export async function createTeamQuick(
  name: string,
  shortName?: string,
  requestId?: string,
) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return { data: null, error: "You must be logged in to create a team" };
  }

  await ensureUserProfile(db, user);

  const trimmed = name.trim();
  const short = shortName?.trim() || null;
  const nameError = newTeamNameError(trimmed, short);
  if (nameError) return { data: null, error: nameError };
  const request = idOfRequest("teams", user.id, requestId);
  if (request.error) return { data: null, error: request.error };

  return inTurn(db, request.id, async () => {
    const before = await madeBefore(db, "teams", request.id);
    if (before) {
      const { id, name, short_name, club_id } = before;
      return { data: { id, name, short_name, club_id }, error: null };
    }
    const refusal = await allowanceRefusal(db, "team");
    if (refusal) return { data: null, error: refusal };

    const { data, error } = await db
      .from("teams")
      .insert({
        ...(request.id ? { id: request.id } : {}),
        name: trimmed,
        short_name: short,
        created_by: user.id,
        is_template: false,
        team_type: "club",
      })
      .select("id, name, short_name, club_id")
      .single();

    if (error) {
      console.error("Error creating team:", error);
      return { data: null, error: error.message };
    }

    revalidatePath("/teams");
    return { data, error: null };
  });
}

/** The add-player rpcs' refusals in words, the first that applies. */
const ADD_PLAYER_ERRORS: [string, string][] = [
  [PLACEHOLDER_OF_OTHER_TEAM, OTHER_TEAMS_PLAYER],
  [
    "not_authorized",
    "Only team captains, club admins or this match's scorers can add players",
  ],
  ["team_not_found", "Team no longer exists"],
  ["player_not_found", "That player no longer exists"],
  ["still at squad-", "Another list is being added to this team. Try again in a minute"],
];

function addPlayerError(message: string): string {
  return ADD_PLAYER_ERRORS.find(([key]) => message.includes(key))?.[1] ?? message;
}

/**
 * Add a player who isn't on the platform yet — used inline while scoring
 * when the squad doesn't have enough names. Creates the player's identity
 * and squad entry in one step via create_team_player().
 */
/**
 * Adds a new player to a team. `matchId`: added from that match's scoring
 * screen, so its scorers (invited co-scorers too) may add one.
 */
export async function createPlayerQuick(
  teamId: string,
  fullName: string,
  matchId?: string | null,
  /**
   * The request's own id, from a screen that asks again when no answer
   * came: the same request is then one player (`createTeamPlayer`).
   */
  requestId?: string | null,
) {
  try {
    const db = await createServerClient();

    const {
      data: { user },
    } = await db.auth.getUser();

    if (!user) {
      return { data: null, error: "You must be logged in to add players" };
    }

    await ensureUserProfile(db, user);
    const refusal = await allowanceRefusal(db, "player");
    if (refusal) return { data: null, error: refusal };

    const { data, error } = await db.rpc("create_team_player", {
      p_team_id: teamId,
      p_full_name: fullName,
      ...(matchId ? { p_match_id: matchId } : {}),
      ...(requestId ? { p_request_id: requestId } : {}),
    });

    if (error) {
      console.error("Error creating player:", error);
      return { data: null, error: addPlayerError(error.message) };
    }

    // From the scoring screen a revalidation only re-renders that screen for
    // nothing (a request the scorer's phone waits for) and sets its links
    // prefetching again: the team page reads per request anyway.
    if (!matchId) revalidatePath(`/teams/${teamId}`);
    // A live match of this team shows its squad: tell its viewers now.
    await notifySquadChanged(db, { teamId, matchId });
    return { data: data as { user_id: string; full_name: string }, error: null };
  } catch (err) {
    console.error("Unexpected error in createPlayerQuick:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to create player",
    };
  }
}

/**
 * Adds several people who are not on OpenScorer to a team, from a pasted
 * list of names (`createTeamPlayers`). Each is looked up the way every "add
 * a player" box looks: a name that is or sounds like someone found is held
 * back, for who pasted the list to decide singly. `requestId`: the same
 * list sent again, as no answer came, makes nobody twice.
 */
export async function createPlayersQuick(
  teamId: string,
  names: string[],
  requestId: string,
): Promise<{
  data: Awaited<ReturnType<typeof createTeamPlayers>> | null;
  error: string | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      return { data: null, error: "You must be logged in to add players" };
    }
    await ensureUserProfile(db, user);
    // Two people with the same list: the second finds whom the first has made.
    const data = await inTurn(db, `squad-${teamId}`, () =>
      createTeamPlayers(
        derivedFieldsDataSource(serverDataSource()),
        user.id,
        teamId,
        names,
        requestId,
        async (name, clubId) => {
          const found = await searchPlayers(db, name, { clubId });
          // Could not look is never "nobody of that name".
          if (!found.data) {
            throw new Error("Could not check the names. Try again");
          }
          return similarNamePlayer(name, found.data.players);
        },
        async (count) => {
          const refusal = await allowanceRefusal(db, "player", count);
          if (refusal) throw new Error(refusal);
        },
      ),
    );
    if (data.added.length > 0) {
      revalidatePath(`/teams/${teamId}`);
      await notifySquadChanged(db, { teamId });
    }
    return { data, error: null };
  } catch (err) {
    console.error("Error adding a list of players:", err);
    return {
      data: null,
      error:
        err instanceof Error
          ? addPlayerError(err.message)
          : "Failed to add players",
    };
  }
}

/**
 * Adds a registered player (found by `searchPlayers`) to a team's squad from
 * the scoring screen: like `createPlayerQuick`, the match's scorers may do
 * it, during the match or (to correct it) after.
 */
export async function addExistingPlayerQuick(
  teamId: string,
  userId: string,
  matchId?: string | null,
) {
  return addExisting(teamId, userId, matchId, false);
}

/** `queued`: from {@link addSquadPlayerQueued}, which is not refused over a block. */
async function addExisting(
  teamId: string,
  userId: string,
  matchId: string | null | undefined,
  queued: boolean,
) {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      return { data: null, error: "You must be logged in to add players" };
    }

    const { data, error } = await db.rpc("add_team_player", {
      p_team_id: teamId,
      p_user_id: userId,
      ...(matchId ? { p_match_id: matchId } : {}),
      ...(queued ? { p_queued: true } : {}),
    });
    if (error) {
      console.error("Error adding player:", error);
      return { data: null, error: addPlayerError(error.message) };
    }

    // From the scoring screen a revalidation only re-renders that screen for
    // nothing (a request the scorer's phone waits for) and sets its links
    // prefetching again: the team page reads per request anyway.
    if (!matchId) revalidatePath(`/teams/${teamId}`);
    // A live match of this team shows its squad: tell its viewers now.
    await notifySquadChanged(db, { teamId, matchId });
    return { data: data as { user_id: string; full_name: string }, error: null };
  } catch (err) {
    console.error("Unexpected error in addExistingPlayerQuick:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to add player",
    };
  }
}

/**
 * Adds several players who have profiles to a team's squad in one request
 * (`add_team_players`): a side made for the day is ticked off a list of
 * the people who play every week. Those who could not be added come back
 * in `refused`, with why in the words the other additions use; the rest
 * are in the squad.
 */
export async function addExistingPlayersQuick(
  teamId: string,
  userIds: string[],
  matchId?: string | null,
): Promise<{
  data: {
    added: { user_id: string; full_name: string }[];
    refused: { user_id: string; reason: string }[];
  } | null;
  error: string | null;
}> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) {
      return { data: null, error: "You must be logged in to add players" };
    }
    const { data, error } = await db.rpc("add_team_players", {
      p_team_id: teamId,
      p_user_ids: userIds,
      ...(matchId ? { p_match_id: matchId } : {}),
    });
    if (error) {
      console.error("Error adding players:", error);
      return {
        data: null,
        error: error.message.includes("too_many_players")
          ? "That is too many players to add at once. Add them in two goes"
          : addPlayerError(error.message),
      };
    }
    const result = data as {
      added: { user_id: string; full_name: string }[];
      refused: { user_id: string; reason: string }[];
    };
    if (result.added.length > 0) {
      if (!matchId) revalidatePath(`/teams/${teamId}`);
      await notifySquadChanged(db, { teamId, matchId });
    }
    return {
      data: {
        added: result.added,
        refused: result.refused.map((r) => ({
          user_id: r.user_id,
          reason: addPlayerError(r.reason),
        })),
      },
      error: null,
    };
  } catch (err) {
    console.error("Unexpected error in addExistingPlayersQuick:", err);
    return {
      data: null,
      error: err instanceof Error ? err.message : "Failed to add players",
    };
  }
}

/**
 * An addition to a squad made on the scoring screen and sent through its
 * queue (`addSquadPlayer`, `/api/scoring/replay`): the player already shows
 * on the scorer's phone, chosen and perhaps bowling, and the actions queued
 * behind this one name them by `userId`. So for a new player the server
 * must arrive at that same id (worked out from the team and the action's
 * own id, `~/lib/squad-player-id`), and says so when it does not.
 * `refused`: by the rules (who may add, a player of another team), so
 * sending it again cannot succeed.
 */
export async function addSquadPlayerQueued(
  matchId: string,
  payload: { teamId: string; userId: string; name: string; isNew: boolean },
  actionId: string,
): Promise<{ error: string | null; refused?: boolean }> {
  const mismatch = {
    error:
      "That player could not be added the way this phone showed them. Add them again",
    refused: true,
  };
  // Asked before anyone is made: a phone that shows a new player under
  // another id than the server's would leave a player nobody chose.
  if (
    payload.isNew &&
    (!SQUAD_REQUEST_ID.test(actionId) ||
      payload.userId !== squadPlayerIdOf(payload.teamId, actionId))
  ) {
    return mismatch;
  }
  const result = payload.isNew
    ? await createPlayerQuick(
        payload.teamId,
        // An older app takes a phone number alone for a name. Nobody can be
        // asked any more, and the balls queued behind need the player.
        withoutContact(payload.name) || "New player",
        matchId,
        actionId,
      )
    : await addExisting(payload.teamId, payload.userId, matchId, true);
  if (result.error || !result.data) {
    const error = result.error ?? "Could not add player";
    return {
      error,
      refused:
        ADD_PLAYER_ERRORS.some(([, text]) => text === error) ||
        error === BLOCKED_MESSAGE ||
        error === limitMessage("player"),
    };
  }
  if (result.data.user_id !== payload.userId) return mismatch;
  return { error: null };
}

/** Roles a squad row holds (the squad's row menu offers each). */
const SQUAD_ROLES = ["captain", "vice_captain", "wicket_keeper", "player"];
const UNKNOWN_ROLE = "Choose captain, vice-captain, wicket-keeper or player";

/** The team column naming the one holder of a role. */
const LEAD_COLUMNS = {
  captain: "captain_id",
  vice_captain: "vice_captain_id",
} as const;

type LeadColumn = (typeof LEAD_COLUMNS)[keyof typeof LEAD_COLUMNS];

/**
 * What the team's captain / vice-captain columns become when `userId`
 * takes `role` (null: leaves the squad): each names its role's holder, and
 * nobody is both.
 */
function leadColumns(
  team: Partial<Record<LeadColumn, string | null>>,
  userId: string,
  role: string | null,
): Partial<Record<LeadColumn, string | null>> {
  const patch: Partial<Record<LeadColumn, string | null>> = {};
  for (const [lead, column] of Object.entries(LEAD_COLUMNS)) {
    if (role === lead && team[column] !== userId) patch[column] = userId;
    if (role !== lead && team[column] === userId) patch[column] = null;
  }
  return patch;
}

/**
 * Gives a squad player a role, keeping `teams.captain_id` /
 * `vice_captain_id` and the squad rows' `role_in_team` in step: the
 * previous captain or vice-captain becomes a player. Why not, or null.
 */
async function setSquadRole(
  db: ServerClient,
  teamId: string,
  userId: string,
  role: string,
): Promise<string | null> {
  if (!SQUAD_ROLES.includes(role)) return UNKNOWN_ROLE;
  const [{ data: team }, { data: entry }] = await Promise.all([
    db
      .from("teams")
      .select("captain_id, vice_captain_id")
      .eq("id", teamId)
      .maybeSingle(),
    db
      .from("team_players")
      .select("id, role_in_team")
      .eq("team_id", teamId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (!team) return "Team no longer exists";
  if (!entry) return "That player is not in this team's squad";

  const patch = leadColumns(team, userId, role);
  const moves = Object.keys(patch).length > 0;
  // Theirs already: it stays so in the matches that are over (`match-roles.ts`).
  if (entry.role_in_team === role && !moves) return null;
  const role_since = new Date().toISOString();
  if (moves) {
    const { error } = await db.from("teams").update(patch).eq("id", teamId);
    if (error) return error.message;
  }
  if (role in LEAD_COLUMNS) {
    // The previous holder steps down.
    const { error } = await db
      .from("team_players")
      .update({ role_in_team: "player", role_since })
      .eq("team_id", teamId)
      .eq("role_in_team", role);
    if (error) return error.message;
  }
  const { error } = await db
    .from("team_players")
    .update({ role_in_team: role, role_since })
    .eq("team_id", teamId)
    .eq("user_id", userId);
  return error?.message ?? null;
}

/** Refused when they blocked whoever adds them; who is in the squad already is told so instead. */
async function mayAdd(db: ServerClient, teamId: string, userId: string): Promise<{ id: string } | { error: string }> {
  const { error } = await db.rpc("assert_may_add", { p_user_id: userId });
  if (!error) return { id: userId };
  const { data: inSquad } = await db.from("team_players").select("id").eq("team_id", teamId).eq("user_id", userId).limit(1);
  return inSquad?.length ? { id: userId } : { error: error.message };
}

/** Who joins the squad with `role` when `userId` is picked, or why they may not. */
async function whoToAdd(
  db: ServerClient,
  teamId: string,
  userId: string,
  role: string,
): Promise<{ id: string } | { error: string }> {
  if (!SQUAD_ROLES.includes(role)) return { error: UNKNOWN_ROLE };
  const { data: player } = await db
    .from("users")
    .select("id, is_placeholder, is_former")
    .eq("id", userId)
    .maybeSingle();
  if (!isHere(player)) {
    // Offered by a phone that remembers them from before: who they are now.
    const { data } = await db.rpc<Record<string, string>>("players_now", { p_user_ids: [userId] });
    const now = data?.[userId];
    return now ? whoToAdd(db, teamId, now, role) : { error: "That player no longer exists" };
  }
  if (player.is_placeholder !== true) return mayAdd(db, teamId, userId);
  const refused = await placeholderRefusal(db, teamId, userId, false);
  return refused ? { error: addPlayerError(refused) } : { id: userId };
}

export async function addPlayerToTeam(
  teamId: string,
  userId: string,
  role: string = "player",
) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in to add players" };

  await ensureUserProfile(db, user);

  const canManage = await canManageTeam(db, teamId, user.id);
  if (!canManage) {
    return {
      error:
        "Only team captains, creators, or club admins can add players to this team",
    };
  }

  const who = await whoToAdd(db, teamId, userId, role);
  if ("error" in who) return { error: who.error };

  const lead = role in LEAD_COLUMNS;
  const { error } = await db.from("team_players").insert({
    team_id: teamId,
    user_id: who.id,
    role_in_team: lead ? "player" : role,
    added_by: user.id,
  });

  if (error) {
    // Check for unique violation (player already in team)
    if (error.code === "23505") {
      return { error: "Player is already in this team" };
    }
    console.error("Error adding player:", error);
    return { error: error.message };
  }
  // A captain or vice-captain through the routine that keeps them in step.
  const roleError = lead
    ? await setSquadRole(db, teamId, who.id, role)
    : null;
  if (roleError) return { error: roleError };

  revalidatePath(`/teams/${teamId}`);
  await notifySquadChanged(db, { teamId });
  return { success: true };
}

export async function removePlayerFromTeam(
  teamId: string,
  userInputId: string,
) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in to remove players" };

  const isSelf = user.id === userInputId;
  if (!isSelf) {
    const canManage = await canManageTeam(db, teamId, user.id);
    if (!canManage) {
      return {
        error:
          "Only team captains, creators, or club admins can remove players from this team",
      };
    }
  }

  const { data: team, error: unread } = await db
    .from("teams")
    .select("captain_id, vice_captain_id")
    .eq("id", teamId)
    .maybeSingle();
  // First: no captain or vice-captain outside the squad, however far this gets.
  const leads = team ? leadColumns(team, userInputId, null) : {};
  const led = Object.keys(leads).length
    ? await db.from("teams").update(leads).eq("id", teamId)
    : { error: unread };
  const { error } = led.error
    ? led
    : await db
        .from("team_players")
        .delete()
        .eq("team_id", teamId)
        .eq("user_id", userInputId);

  if (error) {
    console.error("Error removing player:", error);
    return { error: error.message };
  }

  revalidatePath(`/teams/${teamId}`);
  await notifySquadChanged(db, { teamId });
  return { success: true };
}

export async function updatePlayerRole(
  teamId: string,
  userId: string,
  role: string,
) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in to change player roles" };

  const canManage = await canManageTeam(db, teamId, user.id);
  if (!canManage) {
    return {
      error:
        "Only team captains, creators, or club admins can update player roles",
    };
  }

  const refused = await setSquadRole(db, teamId, userId, role);
  if (refused) return { error: refused };

  revalidatePath(`/teams/${teamId}`);
  // Captain / vice-captain markers show on a live match's squads.
  await notifySquadChanged(db, { teamId });
  return { success: true };
}

/** What merging a player into another would do (`MergePlayerDialog`). */
export async function previewMergePlayer(
  teamId: string,
  fromId: string,
  toId: string,
) {
  try {
    const db = await createServerClient();
    const { data, error } = await db.rpc<{ matches: number; together: number }>(
      "preview_player_merge",
      { p_team_id: teamId, p_from_id: fromId, p_to_id: toId },
    );
    if (error) return { data: null, error: mergeError(error.message) };
    return { data, error: null };
  } catch (err) {
    console.error("Unexpected error in previewMergePlayer:", err);
    return {
      data: null,
      error: mergeError(
        err instanceof Error ? err.message : "Could not compare the players",
      ),
    };
  }
}

/**
 * One batch of merging a player into another: call until `done`. Running it
 * again after a failure carries on.
 */
export async function mergePlayerInto(
  teamId: string,
  fromId: string,
  toId: string,
) {
  try {
    const db = await createServerClient();
    const { data, error } = await db.rpc<{
      moved: number;
      remaining: number;
      done: boolean;
    }>("merge_player", {
      p_team_id: teamId,
      p_from_id: fromId,
      p_to_id: toId,
    });
    if (error) return { data: null, error: mergeError(error.message) };
    if (data?.done) {
      revalidatePath(`/teams/${teamId}`);
      revalidatePath(`/players/${toId}`);
      await refreshLiveMatchesFor(db, { teamId });
    }
    return { data, error: null };
  } catch (err) {
    console.error("Unexpected error in mergePlayerInto:", err);
    return {
      data: null,
      error: mergeError(
        err instanceof Error ? err.message : "Could not merge the players",
      ),
    };
  }
}

const DELETE_TEAM_REFUSED = "Only the team's creator or a club admin can delete it";

/** Why a team cannot be deleted (`stays`, in words; null: nothing needs it). Asked before anybody is asked whether to. */
export async function previewDeleteTeam(
  teamId: string,
): Promise<{ stays: string | null; error: string | null }> {
  const db = await createServerClient();
  const { data, error } = await db.rpc<string | null>("preview_delete_team", {
    p_team_id: teamId,
  });
  if (!error) return { stays: data, error: null };
  if (error.message === "not_authorized") {
    return { stays: DELETE_TEAM_REFUSED, error: null };
  }
  console.error("previewDeleteTeam failed:", error);
  return { stays: null, error: friendlyError(error.message) };
}

/**
 * Deletes a team that nothing needs, with its squad and its photos
 * (`rpc/delete-team.ts`). In steps: told again, it does what is left to do.
 * `gone`: the players who went with it (`~/lib/delete-team`).
 */
export async function deleteTeam(
  teamId: string,
): Promise<{ error: string | null; gone?: string[] }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const { data, error } = await db.rpc<TeamDeletion>("delete_team", {
    p_team_id: teamId,
  });
  if (error?.message === "not_authorized") return { error: DELETE_TEAM_REFUSED };
  if (error || !data) {
    console.error("deleteTeam failed:", error);
    return {
      error:
        "The server did not get to the end, so this team may be only partly deleted. Delete it again to finish.",
    };
  }
  if (!data.stays) {
    // Structured, so the deletion is traceable in Cloud Logging.
    console.info(
      JSON.stringify({ event: "team_deleted", teamId, uid: user.id }),
    );
    revalidatePath("/teams");
    // Its club, and how many teams that has.
    revalidatePath("/clubs", "layout");
  }
  return { error: data.stays, gone: data.gone };
}

const LOGO_RULES = {
  maxBytes: 2 * 1024 * 1024, // 2 MB
  tooLarge: "Logo must be under 2 MB",
  svg: true,
};

/**
 * Upload a crest for a team and store its public URL on the team row.
 * Only the team captain or creator may do this (enforced again by storage
 * RLS via the team-logos/<team_id>/ folder convention). The file's type
 * comes from its bytes (`readImageUpload`), never from what the browser
 * declares.
 */
export async function updateTeamLogo(teamId: string, file: File) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { data: null, error: "You must be logged in" };

  const canManage = await canManageTeam(db, teamId, user.id);
  if (!canManage) {
    return {
      data: null,
      error: "Only team captains, creators, or club admins can change the logo",
    };
  }

  const { bytes, image } = await readImageUpload(file, LOGO_RULES);
  if (!image.ok) return { data: null, error: image.error };
  const refusal = await allowanceRefusal(db, "upload");
  if (refusal) return { data: null, error: refusal };
  const path = `${teamId}/logo-${Date.now()}.${image.ext}`;

  const { data: uploaded, error: uploadError } = await db.storage
    .from("team-logos")
    .upload(path, bytes, {
      contentType: image.contentType,
      upsert: true,
      // A new path per upload: the file at it never changes.
      immutable: true,
    });

  if (!uploaded) {
    console.error("Logo upload failed:", uploadError);
    return { data: null, error: "Could not upload the photo. Try again." };
  }

  const { error: updateError } = await db
    .from("teams")
    .update({ logo_url: uploaded.publicUrl })
    .eq("id", teamId);

  if (updateError) {
    console.error("Error saving logo URL:", updateError);
    return { data: null, error: updateError.message };
  }

  await refreshLiveMatchesFor(db, { teamId });
  revalidatePath(`/teams/${teamId}`);
  return { data: uploaded.publicUrl, error: null };
}

export async function removeTeamLogo(teamId: string) {
  const db = await createServerClient();

  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  const canManage = await canManageTeam(db, teamId, user.id);
  if (!canManage) {
    return {
      error:
        "Only team captains, creators, or club admins can remove the team logo",
    };
  }

  const { error } = await db
    .from("teams")
    .update({ logo_url: null })
    .eq("id", teamId);

  if (error) {
    console.error("Error removing logo:", error);
    return { error: error.message };
  }

  await refreshLiveMatchesFor(db, { teamId });
  revalidatePath(`/teams/${teamId}`);
  return { error: null };
}
