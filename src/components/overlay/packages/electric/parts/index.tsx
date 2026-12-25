/** What the shared graphics of this look are put together from. */

import type { ChartInk, LookParts } from "../../parts";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import { Card } from "./card";
import { Facts } from "./facts";
import { Balls, Line, Note, Share } from "./lines";
import { Portrait, Sponsor } from "./marks";
import { Names, Table } from "./table";
import { Third } from "./third";

const CHART: ChartInk = {
  side1: paint(1)("mark"),
  side2: paint(2)("mark"),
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

export const PARTS = { Card, Table, Third, Facts, Share, Names, Balls, Note, Portrait, Crest, Sponsor, Line, chart: CHART } satisfies Partial<LookParts>;
