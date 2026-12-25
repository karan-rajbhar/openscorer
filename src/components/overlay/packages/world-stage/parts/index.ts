/** What World Stage's cards and lower thirds are made of. */
import { PLAIN_PARTS } from "~/test/plain-parts";
import type { LookParts } from "../../parts";
import { Banner } from "./banner";
import { Card } from "./card";
import { chart } from "./chart";
import { Facts } from "./facts";
import { Hero } from "./hero";
import { Crest, Portrait, Sponsor } from "./marks";
import { Names } from "./names";
import { People } from "./people";
import { Table } from "./table";
import { Versus } from "./versus";

export const PARTS: LookParts = { ...PLAIN_PARTS, Card, Table, Facts, Names, Crest, Portrait, Sponsor, chart, Hero, Versus, People, Banner };
