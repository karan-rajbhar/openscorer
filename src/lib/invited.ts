/**
 * An address that says whom it was sent to: `/clubs/c1?invite=<email>`. The
 * phone app opens it, and a browser asks for that account first (`proxy.ts`).
 *
 * It is only words, never a right: the invitation itself is on the server,
 * and counts for whoever signs in with that email. Anybody can write such an
 * address, so nothing but an email is ever shown of it.
 */

/** "@" stays readable in a chat; a "+" would be read as a space. */
const asParam = (email: string) =>
  encodeURIComponent(email).replace("%40", "@");

/** To somebody signed in who may not do what such a link is for. Which of the two it is, nobody can tell here. */
export const NOT_LET_IN =
  "If you were invited, the invitation no longer holds or is for another email. Ask whoever sent you the link.";

/** `page`, for whoever was invited by this email. */
export const invitedTo = (page: string, email: string): string =>
  `${page}${page.includes("?") ? "&" : "?"}invite=${asParam(email)}`;

const EMAIL = /^[\w.!#$%&'*+=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/;
/** Longer, it is somebody's text. */
const MAX = 80;

/** The email in such an address, as the server keeps emails; null for anything else. */
export function invitedEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= MAX && EMAIL.test(email) ? email : null;
}
