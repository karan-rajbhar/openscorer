/** Gold's parts: from them every shared graphic is put together. */

import type { ChartInk, LookParts } from "../../parts";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Banner } from "./banner";
import { Card } from "./card";
import { Facts } from "./facts";
import { Hero } from "./hero";
import { Balls, Share } from "./over";
import { People } from "./people";
import { Portrait } from "./portrait";
import { Sponsor } from "./sponsor";
import { Names, Table } from "./table";
import { Line, Note, Third } from "./third";
import { Versus } from "./versus";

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

export const GOLD_PARTS: LookParts = { Card, Table, Third, Hero, Facts, Versus, Share, People, Names, Balls, Banner, Note, Portrait, Crest, Sponsor, Line, chart };
