import { Mona_Sans } from "next/font/google";
import { PIECES, pieceMotion } from "../pieces";
import { packageFonts } from "../shared";
import type { BroadcastPackage } from "../types";
import { palette, vars } from "./colours";
import { MOTIONS } from "./motions";
import { Opener } from "./opener";
import { PARTS } from "./parts";
import { PART_MOTIONS } from "./parts/motions";
import { ScoreBar } from "./score-bar";
import { Corner, RunningText } from "./small";
import { Sting } from "./sting";

const mona = Mona_Sans({ subsets: ["latin"], display: "swap", preload: false, axes: ["wdth"], variable: "--font-mona" });

/** A white ball swings through clean air: its path gives every edge, the air it moves is silk in the two sides' colours. */
export const CLEAN_AIR: BroadcastPackage = {
  id: "clean-air",
  palette,
  vars,
  fonts: packageFonts({ display: mona }, "'Helvetica Neue', Arial, sans-serif"),
  motion: { ...pieceMotion(PART_MOTIONS), ...MOTIONS },
  parts: PARTS,
  elements: { ...PIECES, scoreBug: ScoreBar, sting: Sting, matchIntro: Opener, sponsors: Corner, ticker: RunningText },
};
