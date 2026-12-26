import { PIECES, pieceMotion } from "../pieces";
import { packageFonts } from "../shared";
import type { BroadcastPackage } from "../types";
import { ScoreBug } from "./bar";
import { Sting } from "./event";
import { monaSans } from "./fonts";
import { motion } from "./motion";
import { MatchIntro } from "./opener";
import { PARTS } from "./parts";
import { PART_MOTION } from "./parts/motion";
import { Sponsors, Ticker } from "./sponsor";
import { palette, vars } from "./theme";

export const WORLD_STAGE: BroadcastPackage = {
  id: "world-event",
  palette,
  vars,
  fonts: packageFonts({ display: monaSans }, "'Arial Narrow', sans-serif"),
  parts: PARTS,
  motion: { ...pieceMotion(PART_MOTION), ...motion },
  elements: { ...PIECES, scoreBug: ScoreBug, sting: Sting, matchIntro: MatchIntro, sponsors: Sponsors, ticker: Ticker },
};
