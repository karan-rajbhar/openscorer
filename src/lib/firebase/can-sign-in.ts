import type { AppUser } from "./auth-types";
import { normaliseEmail } from "./user-private";

/**
 * Anyone with a Google account may sign in; an account with a profile always
 * may. Google only, checked here too: the web key is public, so accounts can
 * be made without the app, and Google's are the ones hard to make in bulk.
 * The email has to be verified because a new account takes over the
 * profile and the invites that name its email (`ensureOwnProfile`,
 * `acceptInvitations`): an address nobody proved is theirs must not.
 */
export function canSignIn(
  user: AppUser,
  emailVerified: boolean,
  hasProfile: boolean,
): boolean {
  return (
    hasProfile ||
    (user.provider === "google.com" &&
      emailVerified &&
      normaliseEmail(user.email) !== null)
  );
}
