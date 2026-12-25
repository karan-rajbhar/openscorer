import { pieceMotion } from "../pieces";
import { packageFonts } from "../shared";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { ScoreBug } from "./bar";
import { Sting } from "./event";
import { monaSans } from "./fonts";
import { motion } from "./motion";
import { MatchIntro } from "./opener";
import { PARTS } from "./parts";
import { PART_MOTION } from "./parts/motion";
import { Sponsors, Ticker } from "./sponsor";
import { palette, vars } from "./theme";

const open = unfinished("world-event");

export const WORLD_STAGE: BroadcastPackage = {
  ...open,
  palette,
  vars,
  fonts: packageFonts({ display: monaSans }, "'Arial Narrow', sans-serif"),
  parts: PARTS,
  motion: { ...pieceMotion(PART_MOTION), ...motion },
  elements: { ...open.elements, scoreBug: ScoreBug, sting: Sting, matchIntro: MatchIntro, sponsors: Sponsors, ticker: Ticker },
};
