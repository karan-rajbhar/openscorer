import { PLAIN_PARTS } from "~/test/plain-parts";
import { PIECES, pieceMotion } from "../pieces";
import type { BroadcastPackage } from "../types";
import { ScoreBug } from "./bar";
import { goldPalette, goldVars } from "./colours";
import { Sting } from "./events";
import { GOLD_FONTS } from "./fonts";
import { MatchIntro } from "./opener";
import { OWN_MOTION } from "./own-motion";
import { GOLD_PARTS } from "./parts";
import { PART_MOTION } from "./parts/motion";
import { Sponsors, Ticker } from "./sponsor";

/** The look every stream starts with: midnight glass, enamel, and one blade of polished gold. */
export const GOLD: BroadcastPackage = {
  id: "franchise-night",
  palette: goldPalette,
  vars: goldVars,
  fonts: GOLD_FONTS,
  parts: { ...PLAIN_PARTS, ...GOLD_PARTS },
  motion: { ...pieceMotion(PART_MOTION), ...OWN_MOTION },
  elements: { ...PIECES, scoreBug: ScoreBug, sting: Sting, matchIntro: MatchIntro, sponsors: Sponsors, ticker: Ticker },
};
