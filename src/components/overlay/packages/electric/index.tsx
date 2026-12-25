import { Mona_Sans } from "next/font/google";
import { STANDARD_PALETTE } from "../../overlay-themes";
import { PIECES } from "../pieces";
import { packageFonts } from "../shared/fonts";
import type { BroadcastPackage } from "../types";
import { ScoreBar } from "./bar";
import { electricVars } from "./colour";
import { Event } from "./event";
import { OWN_MOTION } from "./motion";
import { Opener } from "./opener";
import { PARTS, PIECE_MOTION } from "./parts";
import { FACES } from "./parts/faces";
import { SponsorCorner, Ticker } from "./sponsor";

const mona = Mona_Sans({ subsets: ["latin", "latin-ext"], style: ["normal", "italic"], axes: ["wdth"], display: "swap", preload: false, variable: "--electric-font" });

/** A floodlit night behind glass: everything leans forward, and whoever is live is lit. */
export const ELECTRIC: BroadcastPackage = {
  id: "summer-bash",
  palette: ({ colours }) => ({ ...STANDARD_PALETTE, ...(colours && { bar: colours.primary, accent: colours.accent }) }),
  vars: electricVars,
  fonts: packageFonts({ display: mona }, "'Arial Narrow', sans-serif"),
  motion: { ...PIECE_MOTION, ...OWN_MOTION },
  parts: { ...PARTS, ...FACES },
  elements: { ...PIECES, scoreBug: ScoreBar, sting: Event, matchIntro: Opener, sponsors: SponsorCorner, ticker: Ticker },
};
