/** Client-safe parts of the sponsors (`./sponsors` is server code). */

import type { Sponsor, SponsorSlot } from "~/lib/firebase/types";

export const MAX_SPONSORS = 24;

/**
 * The one place a stream shows a logo in. The two others a sponsor may have
 * ("break", "over_end") are kept as they came: nothing shows them.
 */
export const onStream = (s: Pick<Sponsor, "slots">): boolean =>
  s.slots.includes("corner");

/** What they are for, under the title. */
export const SPONSORS_ARE = {
  club: "Their logos take turns in the corner of the stream. A tournament with sponsors of its own shows those instead.",
  tournament:
    "Their logos take turns in the corner of the stream and on the auction's big screen. With none here, the stream shows those of the club.",
};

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
