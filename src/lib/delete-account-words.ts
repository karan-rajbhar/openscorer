/**
 * What is said before an account is deleted, on the site and in the app: the
 * same on both, and the same as the privacy policy says. What it promises,
 * `firebase/rpc/delete-account.ts` does.
 */

import type { RunAlone } from "./firebase/rpc/delete-account";
import { FORMER_PLAYER } from "./former-player";

/** Typed to confirm, as for a match without a name. */
export const DELETE_WORD = "delete";

/** `goes` and `stays`: what, and what belongs to it. */
export const DELETE_ACCOUNT = {
  title: "Delete your account",
  lead: "This deletes your account for the OpenScorer app and for openscorer.in, at once and for good.",
  goes: [
    ["Your sign-in", "Your email address and phone number too"],
    ["Your profile", "Name, username, photo, city, and how you bat and bowl"],
    ["Your place in teams and clubs", "And your part as captain, scorer, streamer or team owner"],
    ["Who you follow, and who follows you", "Your notifications too, and invites nobody has answered"],
  ],
  stays: [
    ["Matches with their scores", `Teams, clubs, tournaments and auctions too: they belong to the others as well, and a club you own goes to its next admin. Where your name was, it says "${FORMER_PLAYER}", without a photo or a page.`],
    ["What others typed themselves", "Such as a team named after you"],
    ["A picture taken off because of a report", "For 180 days, as India's rules ask. Only we can open it."],
    ["Safety copies", "For up to 14 days"],
  ],
  alone: "Only you run these",
  handOn: "Nobody else can change these once you are gone. You can still give a match another scorer, a team another captain or a club another admin, who runs its tournaments too.",
  notRead: "Could not load what only you run. Open this page again to see it.",
  typeIt: `Type "${DELETE_WORD}" to confirm`,
  button: "Delete my account",
  done: "Your account is deleted",
  help: "You cannot sign in any more? Write to support@openscorer.in from the email address of your account, and we delete it for you.",
};

/** Said as at signing out; null when nothing waits. */
export function unsentBefore(count: number): string | null {
  if (count < 1) return null;
  return count === 1
    ? "1 ball scored here has not been sent. Open the match with internet to send it first."
    : `${count} balls scored here have not been sent. Open the match with internet to send them first.`;
}

const KIND = { matches: "Live match", teams: "Team", clubs: "Club", tournaments: "Tournament" };

export const aloneRows = (alone: readonly RunAlone[]) =>
  alone.map(({ kind, id, name }) => ({ path: `/${kind}/${id}`, title: name, note: KIND[kind] }));

/** So many of them before "Show all". */
export const ALONE_SHOWN = 5;
