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
 * The phone's own fetch waits for ever, and as long as it does nobody asks
 * again. Not sooner: a first sign-in may have a whole player to bring over.
 */
const TIMEOUT_MS = 60_000;

/**
 * The server lets the account in and makes its profile (or refuses it), and
 * answers with who that is by that profile. `fresh`: there was none before.
 */
export async function admit(): Promise<{ fresh: boolean; user?: AppUser }> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), TIMEOUT_MS);
  try {
    const res = await fetch("/api/app/session", { method: "POST", signal: giveUp.signal }).catch(() => {
      // The phone's own words for this are for developers ("fetch failed:
      // javax.net.ssl.SSLHandshakeException: connection closed").
      throw new Refused("app/unreachable");
    });
    const { error, fresh, user } = (await res.json().catch(() => ({}))) as { error?: string; fresh?: boolean; user?: AppUser };
    if (res.ok) return { fresh: fresh === true, user };
    throw new Refused(REFUSALS[error ?? ""] ?? "app/try-again");
  } finally {
    clearTimeout(timer);
  }
}
