import { inShort } from "~/lib/claims/words";

/** What an auction's set-up says, the same on the website and in the app. */

/** Teams of the auction that have left the tournament meanwhile: saved again, it is without them. */
export const goneSaid = (names: readonly string[]): string | null =>
  names.length === 0
    ? null
    : `${inShort(names)} ${names.length === 1 ? "is no longer in the tournament and leaves" : "are no longer in the tournament and leave"} the auction.`;
