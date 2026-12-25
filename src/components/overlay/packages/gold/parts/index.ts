/** Gold's parts: from them every shared graphic is put together. */

import type { ChartInk } from "../../parts";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Card } from "./card";
import { Facts } from "./facts";
import { Balls, Share } from "./over";
import { Portrait } from "./portrait";
import { Sponsor } from "./sponsor";
import { Names, Table } from "./table";
import { Line, Note, Third } from "./third";

const chart: ChartInk = {
  side1: inkOf(1)("line"),
  side2: inkOf(2)("line"),
  wicket: g("wicket-0"),
  onWicket: "#fff",
  grid: g("grid"),
  text: g("text"),
  quiet: g("mist"),
  round: 3,
  four: g("four-0"),
  six: g("gold"),
  run: g("steel-1"),
  small: 26,
  large: 36,
};

export const GOLD_PARTS = { Card, Table, Third, Facts, Share, Names, Balls, Note, Portrait, Crest, Sponsor, Line, chart };
