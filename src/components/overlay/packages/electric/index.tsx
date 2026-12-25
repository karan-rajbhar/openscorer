import { Mona_Sans } from "next/font/google";
import { STANDARD_PALETTE } from "../../overlay-themes";
import { packageFonts } from "../shared/fonts";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { ScoreBar } from "./bar";
import { electricVars } from "./colour";
import { PARTS, PIECE_MOTION } from "./parts";

const mona = Mona_Sans({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], axes: ["wdth"], display: "swap", preload: false, variable: "--electric-font" });

const base = unfinished("summer-bash");

/** A floodlit night behind glass: everything leans forward, and whoever is live is lit. */
export const ELECTRIC: BroadcastPackage = {
  ...base,
  id: "summer-bash",
  palette: ({ colours }) => ({ ...STANDARD_PALETTE, ...(colours && { bar: colours.primary, accent: colours.accent }) }),
  vars: electricVars,
  fonts: packageFonts({ display: mona }, "'Arial Narrow', sans-serif"),
  // What is not drawn yet is plain.
  parts: { ...base.parts!, ...PARTS },
  motion: PIECE_MOTION,
  elements: { ...base.elements, scoreBug: ScoreBar },
};
