/** Client-safe parts of the sponsors (`./sponsors` is server code). */

import type { SponsorItem } from "~/components/overlay/types";
import type { Sponsor, SponsorSlot } from "~/lib/firebase/types";
import type { MatchSponsors, SponsorScope } from "./sponsors";

export const MAX_SPONSORS = 24;
/** As many as the picture of a stream takes. */
export const ON_A_STREAM = 12;

/**
 * The one place a stream shows a logo in. The two others a sponsor may have
 * ("break", "over_end") are kept as they came: nothing shows them.
 */
export const onStream = (s: Pick<Sponsor, "slots">): boolean =>
  s.slots.includes("corner");

/** What they are for, under the title. */
export const SPONSORS_ARE = {
  club: "Their logos take turns in the corner of the stream, and all stand together on a card. A tournament with sponsors of its own shows those instead.",
  tournament:
    "Their logos take turns in the corner of the stream and on the auction's big screen, and all stand together on a card. With none here, the stream shows those of the club.",
};

/** How many a match's stream has, and where they are seen. */
export const sponsorsOnStream = (count: number): string =>
  count === 0
    ? "There are no logos on the stream yet."
    : count === 1
      ? "1 sponsor: in the corner of the picture, and on a card."
      : `${count} sponsors: they take turns in the corner of the picture, and all stand together on a card.`;

/** On the stream, or off it; the other places stay as they are. */
export function slotsWith(slots: SponsorSlot[], shown: boolean): SponsorSlot[] {
  const others = slots.filter((slot) => slot !== "corner");
  return shown ? ["corner", ...others] : others;
}

/** Said when a change was made to a list that is no longer theirs: whoever shows this reads them again. */
export const SPONSORS_CHANGED =
  "Somebody else changed them just now. This is how they are.";

/**
 * The overlay's sponsor items (`SET_SPONSORS` / `overlay_state.sponsors`),
 * optionally only those booked for one slot.
 */
export function overlaySponsorItems(
  sponsors: Sponsor[],
  slot?: SponsorSlot,
): { id: string; name: string; logoUrl: string }[] {
  return sponsors
    .filter((s) => !slot || s.slots.includes(slot))
    .map((s) => ({ id: s.id, name: s.name, logoUrl: s.logo_url }));
}

/**
 * `on`: the logos a match's stream has. It takes a copy of the club's or the
 * tournament's (`theirs`), so a later change to those is not there by itself.
 * `put`: what brings it up to date; null when there is nothing to do.
 */
export function streamSponsors(
  on: readonly SponsorItem[],
  theirs: Sponsor[],
): { note: string; put: SponsorItem[] | null } {
  const put = overlaySponsorItems(theirs, "corner").slice(0, ON_A_STREAM);
  const same =
    on.length === put.length &&
    put.every(
      (s, i) =>
        s.id === on[i]!.id &&
        s.name === on[i]!.name &&
        s.logoUrl === on[i]!.logoUrl,
    );
  // Names typed in the control room are nobody's list.
  const typed = put.length === 0 && on.some((s) => !s.logoUrl);
  if (same || typed) return { note: sponsorsOnStream(on.length), put: null };
  return {
    note: on.length
      ? "The logos were changed since. The stream still has those from before."
      : "Not on the stream yet.",
    put,
  };
}

/** Where a match's logos are kept, or would be: its tournament has them, else its club. Null: it has neither. */
export function keptBy(
  match: { tournament_id?: string | null; club_id?: string | null },
  theirs: MatchSponsors | null | undefined,
): { scope: SponsorScope; id: string } | null {
  if (theirs?.source && theirs.sourceId) return { scope: theirs.source, id: theirs.sourceId };
  if (match.tournament_id) return { scope: "tournament", id: match.tournament_id };
  return match.club_id ? { scope: "club", id: match.club_id } : null;
}
