import { PLAIN_PARTS } from "~/test/plain-parts";
import { PIECES } from "../pieces";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { ScoreBug } from "./bar";
import { goldPalette, goldVars } from "./colours";
import { Sting } from "./events";
import { GOLD_FONTS } from "./fonts";

/** The look every stream starts with: midnight glass, enamel, and one blade of polished gold. */
export const GOLD: BroadcastPackage = {
  id: "franchise-night",
  palette: goldPalette,
  vars: goldVars,
  fonts: GOLD_FONTS,
  parts: PLAIN_PARTS,
  elements: { ...unfinished("franchise-night").elements, ...PIECES, scoreBug: ScoreBug, sting: Sting },
};
