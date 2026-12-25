/**
 * The graphics every look has without drawing them: put together from its
 * parts (`../parts.ts`), one file for each kind. A look adds what it draws by
 * hand: `elements: { ...PIECES, scoreBug, sting, matchIntro, sponsors, ticker }`.
 */
import type { PackageElements } from "../types";

/** What a look draws by hand. */
export type ByHand = "scoreBug" | "sting" | "matchIntro" | "sponsors" | "ticker";

export const PIECES = {} as Omit<PackageElements, ByHand>;
