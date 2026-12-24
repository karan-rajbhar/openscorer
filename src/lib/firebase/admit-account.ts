/**
 * Signing in, for the browser (`/api/auth/session`) and the phone apps
 * (`/api/app/session`): who is let in, and the profile they get.
 */

import "server-only";
import type { DecodedIdToken } from "firebase-admin/auth";
import {
  isAccountBlocked,
  isSessionOver,
  keepFace,
  signOutEverywhere,
} from "./account-status";
import { getAdminAuth, getAdminFirestore } from "./admin";
import type { AppUser } from "./auth-types";
import { AdminDataSource } from "./datasource-admin";
import { derivedFieldsDataSource } from "./derived-fields";
import { acceptInvitations, canSignIn } from "./rpc/access";
import { ensureOwnProfile } from "./rpc/profiles";
import { decodedTokenToUser } from "./session";
import { finishDeletionOf, finishOldDeletions } from "~/lib/account-deletion";
import { isHere } from "~/lib/former-player";
import { removeAllSubscriptions } from "~/lib/push/subscriptions";
import type { UsersRow } from "./types";

export type SignInRefusal =
  | "account_blocked"
  | "signed_out_everywhere"
  | "email_not_verified";

/**
 * The account behind a verified ID token, with its `users` profile made or
 * brought up to date; or why it is refused. Anyone may sign in with a Google
 * account whose email is verified; the Firebase Auth account of any other is
 * deleted again. The name and photo are the profile's, as everybody else sees
 * them: the token's are Google's, or an hour old. `fresh`: the account was
 * made just now, with nothing in it, so the person may be a player somebody
 * added by name ("This is me").
 */
export async function admitAccount(
  decoded: DecodedIdToken,
): Promise<{ user: AppUser; fresh?: true } | { refused: SignInRefusal }> {
  const user = decodedTokenToUser(decoded);
  // Derived copies (team rosters, membership snapshots, search keys) follow
  // the profile sync: re-mapping a claimed squad player's profile onto this
  // account rewrites the rosters that name it.
  const ds = derivedFieldsDataSource(new AdminDataSource(getAdminFirestore()));
  // Read once for the checks below (this runs on every full page load).
  const profile = await ds.getById("users", user.id);
  // They deleted the account, on another device perhaps: this sign-in is from
  // before. Not a block, and nothing of them may come back.
  if (profile && !isHere(profile)) {
    finishDeletionOf(user.id);
    return { refused: "signed_out_everywhere" };
  }
  // An ID token outlives a block by up to an hour.
  if (await isAccountBlocked(user.id)) return { refused: "account_blocked" };
  if (await isSessionOver(decoded)) return { refused: "signed_out_everywhere" };
  if (!canSignIn(user, decoded.email_verified === true, profile !== null)) {
    await getAdminAuth()
      .deleteUser(user.id)
      .catch(() => undefined);
    return { refused: "email_not_verified" };
  }
  let fresh = false;
  try {
    const own = await ensureOwnProfile(ds, user, profile as unknown as UsersRow | null);
    fresh = own.action === "created";
    user.user_metadata = {
      full_name: own.full_name,
      name: own.full_name,
      ...(own.avatar_url ? { avatar_url: own.avatar_url } : {}),
      ...(own.username ? { username: own.username } : {}),
    };
    await keepFace(user.id, own).catch((err: unknown) =>
      console.error("Telling the account its name and photo failed:", err),
    );
    await acceptInvitations(ds, user.email, user.id);
  } catch (err) {
    console.error("ensureOwnProfile failed during session creation:", err);
  }
  finishOldDeletions();
  return fresh ? { user, fresh } : { user };
}

/** Signs the account out on all its devices; false when that failed. */
export async function endAllSessions(uid: string): Promise<boolean> {
  try {
    await signOutEverywhere(uid);
  } catch (err) {
    console.error("Signing out on all devices failed:", err);
    return false;
  }
  // A lost phone is not to show this account's notifications either. The
  // sessions are over by now, so this failing is no reason to say they are not.
  await removeAllSubscriptions(
    new AdminDataSource(getAdminFirestore()),
    uid,
  ).catch((err: unknown) =>
    console.error("Stopping notifications on all devices failed:", err),
  );
  return true;
}
