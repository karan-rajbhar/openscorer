/** What World Stage's cards and lower thirds are made of. */
import { PLAIN_PARTS } from "~/test/plain-parts";
import type { LookParts } from "../../parts";
import { Balls, Note } from "./balls";
import { Card } from "./card";
import { chart } from "./chart";
import { Facts } from "./facts";
import { Line } from "./line";
import { Crest, Portrait, Sponsor } from "./marks";
import { Names } from "./names";
import { Share } from "./share";
import { Table } from "./table";
import { Third } from "./third";

export const PARTS: LookParts = { ...PLAIN_PARTS, Card, Table, Third, Facts, Share, Names, Balls, Line, Note, Crest, Portrait, Sponsor, chart };
