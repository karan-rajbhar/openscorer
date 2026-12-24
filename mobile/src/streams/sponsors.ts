/** What the page of a club's or tournament's sponsors says and sends. No phone code: tested from `src/lib/app-streams`. */
import type { Sponsor } from "~/lib/firebase/types";
import { onStream, slotsWith } from "~/lib/overlay/sponsor-items";

/** As many as the picture of a stream takes. */
export const ON_A_STREAM = 12;

export function whereShown(list: readonly Sponsor[], at: number): string {
  if (!onStream(list[at]!)) return "Not shown";
  return list.slice(0, at).filter(onStream).length < ON_A_STREAM ? "On the stream" : `Not shown: a stream shows the first ${ON_A_STREAM}`;
}

/** All of them once, in the new order, as `saveSponsorLogos` wants them: one with its new name and turn, on the stream or not. */
export function editsWith(list: readonly Sponsor[], id: string, { name, shown, at }: { name: string; shown: boolean; at: number }) {
  const edits = list.filter((s) => s.id !== id).map((s) => ({ id: s.id, name: s.name, slots: s.slots }));
  edits.splice(at, 0, { id, name, slots: slotsWith(list.find((s) => s.id === id)?.slots ?? [], shown) });
  return edits;
}

/** As the server writes a name. */
export const cleanName = (name: string): string => name.replace(/\s+/g, " ").trim();
