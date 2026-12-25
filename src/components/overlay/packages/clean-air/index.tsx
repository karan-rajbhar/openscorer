import { Mona_Sans } from "next/font/google";
import { PLAIN_PARTS } from "~/test/plain-parts";
import { PIECES } from "../pieces";
import { packageFonts } from "../shared";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { palette, vars } from "./colours";
import { MOTIONS } from "./motions";
import { Opener } from "./opener";
import { ScoreBar } from "./score-bar";
import { Corner, RunningText } from "./small";
import { Sting } from "./sting";

const mona = Mona_Sans({ subsets: ["latin"], display: "swap", preload: false, axes: ["wdth"], variable: "--font-mona" });

/** A white ball swings through clean air: its path gives every edge, the air it moves is silk in the two sides' colours. */
export const CLEAN_AIR: BroadcastPackage = {
  ...unfinished("clean-air"),
  id: "clean-air",
  palette,
  vars,
  fonts: packageFonts({ display: mona }, "'Helvetica Neue', Arial, sans-serif"),
  motion: MOTIONS,
  parts: PLAIN_PARTS,
  elements: { ...unfinished("clean-air").elements, ...PIECES, scoreBug: ScoreBar, sting: Sting, matchIntro: Opener, sponsors: Corner, ticker: RunningText },
};
