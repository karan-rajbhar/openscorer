/** What the page of a club's or tournament's sponsors says and sends. No phone code: tested from `src/lib/app-streams`. */
import type { Sponsor } from "~/lib/firebase/types";

/** As many as the server keeps. */
export const MOST_SPONSORS = 24;
/** As many as the picture of a stream takes. */
const ON_A_STREAM = 12;

/**
 * The one place where a stream shows a logo. The website offers two more
 * ("break", "over_end") that nothing shows yet: here they are left as they
 * are, and not spoken of.
 */
export const inCorner = (s: Pick<Sponsor, "slots">): boolean => s.slots.includes("corner");

export function whereShown(list: readonly Sponsor[], at: number): string {
  if (!inCorner(list[at]!)) return "Not shown";
  return list.slice(0, at).filter(inCorner).length < ON_A_STREAM ? "In the corner" : `Not shown: a stream takes ${ON_A_STREAM}`;
}

/** All of them once, in the new order, as `saveSponsorLogos` wants them: one with its new name, place and turn. */
export function editsWith(list: readonly Sponsor[], id: string, { name, corner, at }: { name: string; corner: boolean; at: number }) {
  const edits = list.filter((s) => s.id !== id).map((s) => ({ id: s.id, name: s.name, slots: s.slots }));
  const others = list.find((s) => s.id === id)?.slots.filter((slot) => slot !== "corner") ?? [];
  edits.splice(at, 0, { id, name, slots: corner ? [...others, "corner"] : others });
  return edits;
}

/** As the server writes a name. */
export const cleanName = (name: string): string => name.replace(/\s+/g, " ").trim();

/** The answer to a try may be lost on its way, and what was sent is there: one of that name that was not there `before`. */
export const cameThrough = (before: readonly string[], now: readonly { id: string; name: string }[], name: string): boolean =>
  now.some((x) => x.name === name && !before.includes(x.id));
