import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * Puts a name forward for an auction (`POST /api/auction/register`). The
 * site's form and the phone app's send the same, and say the same when it
 * does not get through.
 */

/** A phone at a ground gets this long before it is told to try again. */
const SEND_TIMEOUT_MS = 15_000;
const COULD_NOT_SEND = "Could not send your registration. Try again.";
/** The answers whose words are written for the person registering. */
const WORDED = new Set([400, 409, 429]);

/** What is asked, empty. A choice left empty is "not sure". */
export const NO_REGISTRATION = {
  name: "",
  role: "",
  batting_hand: "",
  bowling_style: "",
  note: "",
  /** The honeypot: no person sees or reaches it. */
  website: "",
};
export type RegistrationValues = typeof NO_REGISTRATION;

export type Outcome = { ok: true } | { ok: false; message: string };

/** What the route takes: a choice left at "Not sure" is not sent. */
function registrationBody(auctionId: string, values: RegistrationValues) {
  return {
    auctionId,
    name: values.name.trim(),
    role: values.role || undefined,
    batting_hand: values.batting_hand || undefined,
    bowling_style: values.bowling_style || undefined,
    note: values.note.trim() || undefined,
    website: values.website,
  };
}

/** Why the route said no, in its words when they are meant for people. */
async function refusalOf(res: Response): Promise<string> {
  if (!WORDED.has(res.status)) return COULD_NOT_SEND;
  const answer = (await res.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  const message = answer?.error?.message;
  return typeof message === "string" && message ? message : COULD_NOT_SEND;
}

/**
 * Posts to the stable route (never a server action: the form works signed
 * out and across deploys). No answer in time counts as not sent.
 */
export async function sendRegistration(
  auctionId: string,
  values: RegistrationValues,
): Promise<Outcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch("/api/auction/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registrationBody(auctionId, values)),
      signal: controller.signal,
    });
    if (res.ok) return { ok: true };
    return { ok: false, message: await refusalOf(res) };
  } catch {
    return { ok: false, message: NETWORK_ERROR_MESSAGE };
  } finally {
    clearTimeout(timer);
  }
}
