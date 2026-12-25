import { PLAIN_PARTS } from "~/test/plain-parts";
import { packageFonts } from "../shared";
import type { BroadcastPackage } from "../types";
import { unfinished } from "../unfinished";
import { ScoreBug } from "./bar";
import { Sting } from "./event";
import { monaSans } from "./fonts";
import { motion } from "./motion";
import { MatchIntro } from "./opener";
import { Sponsors, Ticker } from "./sponsor";
import { palette, vars } from "./theme";

const open = unfinished("world-event");

export const WORLD_STAGE: BroadcastPackage = {
  ...open,
  palette,
  vars,
  fonts: packageFonts({ display: monaSans }, "'Arial Narrow', sans-serif"),
  parts: PLAIN_PARTS,
  motion,
  elements: { ...open.elements, scoreBug: ScoreBug, sting: Sting, matchIntro: MatchIntro, sponsors: Sponsors, ticker: Ticker },
};
