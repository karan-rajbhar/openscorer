/** Clean Air's cards and lower thirds: pearl, ink and silk as in its bar, one S through all of a card. */

import { PLAIN_PARTS } from "~/test/plain-parts";
import type { ChartInk, LookParts } from "../../parts";
import { Banner } from "./banner";
import { Crest, Facts, Portrait, Sponsor } from "./bits";
import { Card } from "./card";
import { Hero } from "./hero";
import { People } from "./people";
import { Names, Table } from "./table";
import { Versus } from "./versus";

const chart: ChartInk = {
  side1: "var(--air-side1-line)",
  side2: "var(--air-side2-line)",
  wicket: "var(--air-wicket-2)",
  onWicket: "#ffffff",
  grid: "#c3cddf",
  text: "var(--air-text)",
  quiet: "var(--air-text-3)",
  round: 4,
  four: "var(--air-four-2)",
  six: "var(--air-six-2)",
  run: "var(--air-text-3)",
  small: 26,
  large: 38,
};

export const PARTS: LookParts = { ...PLAIN_PARTS, Card, Table, Names, Facts, Crest, Portrait, Sponsor, Hero, Versus, People, Banner, chart };
