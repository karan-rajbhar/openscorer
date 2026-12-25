import { PLAIN_PARTS } from "~/test/plain-parts";
import { PIECES } from "../pieces";
import type { BroadcastPackage } from "../types";
import { ScoreBug } from "./bar";
import { goldPalette, goldVars } from "./colours";
import { Sting } from "./events";
import { GOLD_FONTS } from "./fonts";
import { MatchIntro } from "./opener";
import { Sponsors, Ticker } from "./sponsor";

/** The look every stream starts with: midnight glass, enamel, and one blade of polished gold. */
export const GOLD: BroadcastPackage = {
  id: "franchise-night",
  palette: goldPalette,
  vars: goldVars,
  fonts: GOLD_FONTS,
  parts: PLAIN_PARTS,
  elements: { ...PIECES, scoreBug: ScoreBug, sting: Sting, matchIntro: MatchIntro, sponsors: Sponsors, ticker: Ticker },
};
