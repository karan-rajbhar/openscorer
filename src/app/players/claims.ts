"use server";

/**
 * "This is me" for the website and the phone app: what the rules
 * (`~/lib/firebase/rpc/claims`) answer, with every refusal in words. The
 * app's arguments come as JSON, so each is looked at first. A link's secret
 * is never logged, here or where it goes.
 */

import { TRY_AGAIN } from "~/app/matches/errors";
import { adminDataSource } from "~/lib/admin-data-source";
import { followUp } from "~/lib/claims/follow-up";
import type {
  Answer,
  ClaimState,
  ClaimToAnswer,
  MyClaim,
  NamedPlayer,
  OpenedLink,
  PlayerLink,
} from "~/lib/claims/types";
import { linkText, playedTogether, runsToo } from "~/lib/claims/words";
import { isDatabaseFailure } from "~/lib/db-errors";
import { BLOCKED_MESSAGE, limitMessage } from "~/lib/firebase/rpc/allowance";
import { becameWhom } from "~/lib/firebase/rpc/claim-docs";
import type { ClaimOutcome } from "~/lib/firebase/rpc/claims";
import { createServerClient } from "~/lib/firebase/server";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { requestOrigin } from "~/lib/match-share-server";
import { cachedBriefly } from "~/lib/metadata-cache";

const NOT_HERE = "That player is no longer here.";
const LINK_OVER = "This link no longer works. Ask for a new one.";
const DID_NOT_WORK = "That did not work. Please try again.";

/** What the rules refuse with, and what is said. */
const WORDS: [key: string, words: string][] = [
  ["Authentication required", "Sign in first."],
  ["account_blocked", BLOCKED_MESSAGE],
  ["claimer_blocked", "That account has been blocked."],
  ["claim_limit", limitMessage("claim")],
  ["invite_limit", limitMessage("invite")],
  ["player_not_found", NOT_HERE],
  ["player_has_account", "They have an account of their own, so that is someone else."],
  ["player_gone", "Somebody else is that player already."],
  [
    "yes_to_another",
    "Somebody else got a yes for this player already. If nothing comes of that, you are asked again.",
  ],
  [
    "said_no_before",
    "The team said before that this is not you. If it is, ask their captain to send you your own link.",
  ],
  ["no_team_to_ask", "They are in no team, so there is nobody who could say yes."],
  [
    "too_many_open",
    "Too many wait for a yes already. Once one of them is answered or taken back you can go on.",
  ],
  ["claim_taken_back", "This is no longer open."],
  ["claim_is_moving", "They said yes already, so it can no longer be taken back."],
  ["in_other_teams", "They are in other teams too. Only someone who runs all of those can send their link."],
  ["from_another_team", "They are from another team, so only that team can send their link."],
  ["link_is_over", LINK_OVER],
  ["link_was_used", "Somebody else has used this link. If it was meant for you, ask for a new one."],
  ["link_is_own", "This link is for you to send on. If the player is you, tap \"That's me\" on their page."],
  [
    "player_already_in_match",
    "One match has both of them on its scorecard. Once that is put right, try again.",
  ],
  ["not_authorized", "Only someone who runs the team can do that."],
];

/** Null: nothing the rules say. */
function inWords(message: string): string | null {
  const [, mine, name] = /^players_played_together: (\d+) (.*)$/.exec(message) ?? [];
  if (mine && name) return playedTogether(name, Number(mine));
  const [, theirs] = /^they_played_together: (\d+)$/.exec(message) ?? [];
  if (theirs) {
    return `They both played in ${theirs === "1" ? "one match" : `${theirs} matches`}, so they are two people.`;
  }
  return WORDS.find(([key]) => message.includes(key))?.[1] ?? null;
}

const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,64}$/.test(value);

const isToken = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{16,64}$/.test(value);

const refused = (error: string) => ({ data: null, error });

/** Asks the rules. What went wrong otherwise is logged, never what was sent. */
async function ask<T>(name: string, args: Record<string, unknown> = {}): Promise<Answer<T>> {
  try {
    const db = await createServerClient();
    const { data, error } = await db.rpc<T>(name, args);
    if (!error) return { data: data as T, error: null };
    const words = inWords(error.message);
    if (words) return refused(words);
    console.error(`${name} failed:`, error.message);
    return refused(isDatabaseFailure(error.message) ? TRY_AGAIN : DID_NOT_WORK);
  } catch (err) {
    console.error(`${name} failed:`, err);
    return refused(DID_NOT_WORK);
  }
}

/** The same for what changes a claim, with what follows it. */
async function change(
  name: string,
  args: Record<string, unknown>,
  /** The account is to have a profile, as it is about to get matches. */
  { claims = false } = {},
): Promise<Answer<MyClaim>> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (claims) await ensureUserProfile(db, user);
    const answer = await ask<ClaimOutcome>(name, args);
    if (answer.error !== null) return answer;
    followUp(db, answer.data, user?.id ?? null);
    return { data: answer.data.claim, error: null };
  } catch (err) {
    console.error(`${name} failed:`, err);
    return refused(DID_NOT_WORK);
  }
}

/** Players without an account who are called like the one asking. */
export async function findMyself(): Promise<Answer<NamedPlayer[]>> {
  return ask("find_myself");
}

/**
 * The players without an account in a team's squad, for one who has its link.
 * Kept for a minute: a link in a team's group is opened by all of it at once.
 */
export async function playersWithoutAccount(
  teamId: string,
): Promise<Answer<NamedPlayer[]>> {
  if (!isId(teamId)) return refused("That team is no longer here.");
  let failed: string | null = null;
  const players = await cachedBriefly(`without-account:${teamId}`, async () => {
    const answer = await ask<NamedPlayer[] | null>("players_without_account", { p_team_id: teamId });
    failed = answer.error;
    return answer.data;
  });
  return players ? { data: players, error: null } : refused(failed ?? "That team is no longer here.");
}

/**
 * Whom the player of an old link has become, by their id or `@handle`: to be
 * asked where there is no such player. Null: nobody.
 */
export async function whoTheyBecame(ref: string): Promise<string | null> {
  return typeof ref === "string" ? becameWhom(adminDataSource(), ref) : null;
}

/** What the one asking has claimed, the latest first; those that are over for two weeks. */
export async function myClaims(): Promise<Answer<MyClaim[]>> {
  return ask("my_claims");
}

/** "That's me." At once if they run every team of that player themselves. */
export async function claimPlayer(playerId: string): Promise<Answer<MyClaim>> {
  if (!isId(playerId)) return refused(NOT_HERE);
  return change("claim_player", { p_player_id: playerId }, { claims: true });
}

/** Before any of it has moved. */
export async function withdrawClaim(claimId: string): Promise<Answer<null>> {
  return isId(claimId) ? ask("withdraw_claim", { p_claim_id: claimId }) : { data: null, error: null };
}

/** Moves some more matches: to be called again while the state is `moving`. */
export async function moveClaim(claimId: string): Promise<Answer<MyClaim>> {
  if (!isId(claimId)) return refused(DID_NOT_WORK);
  return change("move_claim", { p_claim_id: claimId });
}

/** The claims that wait for the one asking; of one team, or of all they run. */
export async function claimsToAnswer(
  teamId?: string | null,
): Promise<Answer<ClaimToAnswer[]>> {
  if (teamId && !isId(teamId)) return { data: [], error: null };
  return ask("claims_to_answer", { p_team_id: teamId ?? null });
}

export async function answerClaim(
  claimId: string,
  yes: boolean,
): Promise<Answer<{ state: ClaimState }>> {
  // A "no" is for good, so nothing else is taken for one.
  if (!isId(claimId) || typeof yes !== "boolean") return refused(DID_NOT_WORK);
  const answer = await change("answer_claim", { p_claim_id: claimId, p_yes: yes });
  return answer.error === null ? { data: { state: answer.data.state }, error: null } : answer;
}

/** The player's own link. A new one takes the place of the last. */
export async function makePlayerLink(
  teamId: string,
  playerId: string,
): Promise<Answer<PlayerLink>> {
  if (!isId(teamId) || !isId(playerId)) return refused(NOT_HERE);
  const made = await ask<{ token: string; until: string; player: NamedPlayer }>("make_player_link", {
    p_team_id: teamId,
    p_player_id: playerId,
  });
  if (made.error !== null) return made;
  const { token, until, player } = made.data;
  const url = `${await requestOrigin()}/join/${token}`;
  const note = runsToo(player, "Whoever opens it");
  return { data: { url, text: linkText(player, url), until, ...(note && { note }) }, error: null };
}

/** Signed in or not. */
export async function readPlayerLink(token: string): Promise<Answer<OpenedLink>> {
  if (!isToken(token)) return { data: { state: "over", player: null, from: null }, error: null };
  return ask("read_player_link", { p_token: token });
}

/** Done at once, or `asked` when the name does not fit or the team said no before. */
export async function takePlayerLink(token: string): Promise<Answer<MyClaim>> {
  if (!isToken(token)) return refused(LINK_OVER);
  return change("take_player_link", { p_token: token }, { claims: true });
}
