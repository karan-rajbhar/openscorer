/** What a stream shows beside the score, and what the page of it sends. No phone code: tested from `src/lib/app-streams`. */
import { resolveOverlayTheme } from "~/components/overlay/overlay-themes";
import type { OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { lineCommand } from "~/lib/overlay/desk";
import { sceneOf, type OverlayStateDoc } from "~/lib/overlay-state";

type Doc = OverlayStateDoc | null;

export const lookOf = (doc: Doc): string => resolveOverlayTheme(doc?.scene.theme);

/** What lies over the picture until somebody takes it off. What goes by itself after some seconds is not counted. */
export const noticeOn = (doc: Doc) => (doc?.strap?.durationMs === -1 ? doc.strap : null);

/** Something that stays on the picture until somebody takes it off, whatever becomes of the match. */
export function leftOn(doc: Doc): boolean {
  const { hold, card, view, until } = sceneOf({}, doc?.scene);
  return noticeOn(doc) !== null || hold !== null || ((card !== "none" || view !== null) && until === null);
}

/** Of all the breaks those a scorer needs at the ground. */
export const AT_THE_GROUND = [{ type: "drinks", label: "Drinks break" }, { type: "rain_delay", label: "Rain has stopped play" }] as const;

/** One at a time. For drinks and rain the picture has its own words; `words` are for "custom". */
export const showNotice = (type: (typeof AT_THE_GROUND)[number]["type"] | "custom", words = ""): OverlayCommand => lineCommand(type, null, words);

/** Along the bottom of the picture until it is taken off. */
export const runText = (text: string): OverlayCommand => ({ type: "TOGGLE_TICKER", visible: true, tickerText: text.trim() });
export const stopText: OverlayCommand = { type: "TOGGLE_TICKER", visible: false };
/** What runs there now. */
export const runningText = (doc: Doc): string | null => (doc?.scene.tickerVisible && doc.scene.tickerText?.trim()) || null;
