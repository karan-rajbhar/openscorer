/**
 * The server's word on somebody who just signed in with Google. Apart from
 * `./auth`, which needs a phone to load, so that it can be tested.
 */

import type { AppUser } from "~/lib/firebase/auth-types";

/** The server's reasons to refuse an account, as Firebase names them. */
const REFUSALS: Record<string, string> = {
  account_blocked: "auth/user-disabled",
  signed_out_everywhere: "app/signed-out-everywhere",
  email_not_verified: "app/email-not-verified",
};

/** Why somebody was not let in, by a code `toAuthError` has words for. */
export class Refused extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * The server lets the account in and makes its profile (or refuses it), and
 * answers with who that is by that profile. `fresh`: there was none before.
 */
export async function admit(): Promise<{ fresh: boolean; user?: AppUser }> {
  const res = await fetch("/api/app/session", { method: "POST" }).catch(() => {
    // The phone's own words for this are for developers ("fetch failed:
    // javax.net.ssl.SSLHandshakeException: connection closed").
    throw new Refused("app/unreachable");
  });
  const { error, fresh, user } = (await res.json().catch(() => ({}))) as { error?: string; fresh?: boolean; user?: AppUser };
  if (res.ok) return { fresh: fresh === true, user };
  throw new Refused(REFUSALS[error ?? ""] ?? "app/try-again");
}
