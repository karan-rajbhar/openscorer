/**
 * Asking for a yes to the terms, the same way on the site and in the app.
 *
 * Whoever signs in on one of our pages gives it there (`accept`). Who was
 * signed in before there were terms, or before they changed, is asked where
 * `asksOn` says. A yes is kept on this device and counts at once; the server
 * is told as soon as it can be reached. Nobody is refused anything for want
 * of one: an app from before there were terms cannot send it, and a ball must
 * never wait for it.
 */

import { useEffect, useState } from "react";
import { acceptTerms, getAcceptedTerms } from "~/app/terms/actions";
import { keep, saidYes, useAccepted } from "./accepted";
import { TERMS_VERSION } from "./text";

export const isHome = (path: string): boolean =>
  path === "/" || path === "/dashboard";

/** Below these something is made or changed, or a picture is put in. */
const MAKING = ["players", "teams", "clubs", "tournaments", "sponsors"];

/**
 * On Home, and before they can make anything, as Google asks of an app. Not
 * over a match, whoever scores or follows it, nor an auction or a stream.
 */
export function asksOn(path: string): boolean {
  if (isHome(path) || path === "/matches/create") return true;
  const [what = "", which, part] = path.split("/").filter(Boolean);
  return MAKING.includes(what) && which !== undefined && part !== "auction";
}

/** What the server and this device have to tell each other. Throws without a signal. */
async function settle(uid: string, path: string): Promise<void> {
  const now = useAccepted.getState();
  // Somebody else may have signed in, or said yes, before there is an answer.
  const same = () => useAccepted.getState().uid === now.uid;
  if (saidYes(now, uid)) {
    if (!now.told && (await acceptTerms(now.version)) && same()) {
      keep({ told: true });
    }
    return;
  }
  if (now.missing === uid || !asksOn(path)) return;
  const known = await getAcceptedTerms();
  if (!known || !same()) return;
  if (known.version >= TERMS_VERSION) {
    keep({ uid, version: known.version, told: true, since: Date.now() });
  } else {
    keep({ missing: uid });
  }
}

/** Whether to ask whoever is signed in, on this page. For one place that is always there. */
export function useTermsQuestion(uid: string | null, path: string): boolean {
  const now = useAccepted();
  const yes = uid !== null && saidYes(now, uid);
  const untold = yes && !now.told;
  useEffect(() => {
    if (!uid) return;
    // Without a signal: again on the next page, or when it is back.
    const go = () => void settle(uid, path).catch(() => undefined);
    go();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [uid, path, untold]);
  return (
    uid !== null &&
    now.missing === uid &&
    !yes &&
    asksOn(path) &&
    !(now.away && isHome(path))
  );
}

const QUARTER_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Whether it is time to show the rules in short to whoever is signed in:
 * three months after their yes, or after the last OK. Never with the question
 * above, which is for who has not said yes. Nobody but this device knows.
 */
export function useRulesAgain(uid: string | null): boolean {
  const now = useAccepted();
  const [opened] = useState(() => Date.now());
  // Either way: the clock may have been years ahead when they said yes.
  return uid !== null && saidYes(now, uid) && Math.abs(opened - now.since) >= QUARTER_MS;
}
