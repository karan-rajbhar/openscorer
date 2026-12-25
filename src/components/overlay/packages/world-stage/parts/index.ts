/** What World Stage's cards and lower thirds are made of. */
import type { LookParts } from "../../parts";
import { Balls, Note } from "./balls";
import { Banner } from "./banner";
import { Card } from "./card";
import { chart } from "./chart";
import { Facts } from "./facts";
import { Hero } from "./hero";
import { Line } from "./line";
import { Crest, Portrait, Sponsor } from "./marks";
import { Names } from "./names";
import { People } from "./people";
import { Share } from "./share";
import { Table } from "./table";
import { Third } from "./third";
import { Versus } from "./versus";

export const PARTS: LookParts = { Card, Table, Third, Hero, Facts, Versus, Share, People, Names, Balls, Banner, Note, Portrait, Crest, Sponsor, Line, chart };
