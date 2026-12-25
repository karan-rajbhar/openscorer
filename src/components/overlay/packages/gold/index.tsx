import { PLAIN_PARTS } from "~/test/plain-parts";
import { PIECES, pieceMotion } from "../pieces";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { ScoreBug } from "./bar";
import { goldPalette, goldVars } from "./colours";
import { GOLD_FONTS } from "./fonts";
import { GOLD_PARTS } from "./parts";
import { PART_MOTION } from "./parts/motion";

/** The look every stream starts with: midnight glass, enamel, and one blade of polished gold. */
export const GOLD: BroadcastPackage = {
  id: "franchise-night",
  palette: goldPalette,
  vars: goldVars,
  fonts: GOLD_FONTS,
  parts: { ...PLAIN_PARTS, ...GOLD_PARTS },
  motion: pieceMotion(PART_MOTION),
  elements: { ...unfinished("franchise-night").elements, ...PIECES, scoreBug: ScoreBug },
};
