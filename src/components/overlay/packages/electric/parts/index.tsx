/** What the shared graphics of this look are put together from. */

import type { ChartInk, LookParts } from "../../parts";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import { Card } from "./card";
import { Facts } from "./facts";
import { Portrait, Sponsor } from "./marks";
import { Names, Table } from "./table";

const CHART: ChartInk = {
  side1: paint(1)("glow"),
  side2: paint(2)("glow"),
  wicket: paint("out")("main"),
  onWicket: "#fff",
  grid: el("hair"),
  text: el("ink"),
  quiet: el("soft"),
  round: 3,
  four: "#4da3ff",
  six: "#b46bff",
  run: el("soft"),
  small: 26,
  large: 40,
};

export const PARTS = { Card, Table, Facts, Names, Portrait, Crest, Sponsor, chart: CHART } satisfies Partial<LookParts>;
