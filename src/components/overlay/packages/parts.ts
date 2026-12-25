/**
 * What a look draws with its own hands, and what is put together from it.
 *
 * By hand, each a component of its own: the score bar and its corner, the
 * running text, the sponsor's corner, the event cards (SIX, WICKET ...) and
 * the match opener. They are what a look is known by.
 *
 * All the rest (scorecards, tables, lower thirds, charts) is one set of
 * pieces for every look (`pieces/`): the same facts in the same order, put
 * together from the {@link LookParts} below. A piece says *what* stands
 * where; a part says *how it looks*: material, light, edges, letters, the
 * way it comes in. So a look is finished when it has its bar, its events, its
 * opener and these parts, and a fact mended in a piece is mended everywhere.
 *
 * A look may still draw one of the pieces itself: its `elements` win.
 */

import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import type { LayoutMode, SponsorItem } from "../types";

/** Team 1 or team 2 of the match. A part paints itself in that side's colours; null: in the look's own. */
export type SideNo = 1 | 2;

/** A text and what stands in for it where it is too long: the full name, the short one, the code. */
export type Forms = string | readonly string[];

export interface TeamMark {
  /** Null: a side of another match (a points table). */
  no: SideNo | null;
  name: string;
  code: string;
  logo: string | null;
}

export interface PersonMark {
  name: string;
  photo: string | null;
  side: SideNo | null;
}

/** A label over or beside a figure: "Strike rate 121.4". */
export interface FactItem {
  label: string;
  value: string | number;
  /** The one that matters most here. */
  strong?: boolean;
}

/** A card over the picture: the ground behind it, the panel, its head and its foot. */
export interface CardProps {
  /** For a screen reader, and the tests: "Riverside Rangers batting". */
  label: string;
  /** Whose colours lead. */
  side: SideNo | null;
  /** Small, over the title: "Metro T20 League · 1st innings". */
  eyebrow?: string | null;
  title: Forms;
  /** Under the title, or beside it. */
  sub?: string | null;
  crest?: TeamMark | null;
  /** At the head's end: the score, the target. */
  figure?: { value: string; note?: string | null; label?: string | null } | null;
  /** `wide`: the whole card, for tables with many columns and two halves; `mid`: one table, one chart; `slim`: a list, one statement. */
  size?: "wide" | "mid" | "slim";
  /** In the card's foot, under a rule of its own. */
  foot?: ReactNode;
  /** The sponsor whose turn it is: a card covers their corner. */
  sponsor?: SponsorItem | null;
  children: ReactNode;
}

export interface TableColumn {
  id: string;
  /** Empty: a column that needs no name (how a batter was out). */
  label: string;
  /** What a screen reader says where the label is empty or short ("Strike rate" for "SR"). */
  says?: string;
  align?: "left" | "right" | "center";
  /** `name`: who; `text`: words; `figure`: the number the table is about; `quiet`: a number beside it. Every name and text is fitted to its column. */
  kind: "name" | "text" | "figure" | "quiet";
  /** Fixed, px. Without it the column takes what is left, by `share` (1). */
  width?: number;
  share?: number;
}

export interface TableRow {
  id: string;
  cells: Partial<Record<string, Forms | number | null>>;
  /** `now`: at the crease, bowling, one of today's sides; `quiet`: yet to bat; `best`: the first. */
  tone?: "now" | "quiet" | "best";
  side?: SideNo | null;
  /** On strike: the look's mark of it beside the name. */
  mark?: boolean;
  /** Before the name. */
  crest?: TeamMark | null;
  person?: PersonMark | null;
}

export interface TableProps {
  label: string;
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
  /** More than nine rows, or two tables side by side. */
  dense?: boolean;
}

/** A lower third: who or what, one figure, and a line of facts. It places itself, clear of the bar (`layout`). */
export interface ThirdProps {
  label: string;
  layout: LayoutMode;
  side: SideNo | null;
  /** `wicket`: somebody is out; `notice`: play has stopped, a producer's words. */
  tone?: "plain" | "wicket" | "notice";
  eyebrow?: string | null;
  title: Forms;
  /** At the end of the title: "34" with "28 balls", "2-26" with "3.4 overs". */
  figure?: { value: string; note?: string | null } | null;
  /** Null: this is about no one person. */
  person?: PersonMark | null;
  crest?: TeamMark | null;
  /** The line under the title: `Facts`, `Balls`, `Share`, words. */
  children?: ReactNode;
}

/** One person, large: a career, the player of the match. */
export interface HeroProps {
  label: string;
  person: PersonMark;
  side: SideNo | null;
  crest?: TeamMark | null;
  eyebrow?: string | null;
  title: Forms;
  sub?: string | null;
  /** The one number it is about: "78" with "41 balls". */
  figure?: { value: string; note?: string | null } | null;
  facts: readonly FactItem[];
  foot?: ReactNode;
  sponsor?: SponsorItem | null;
}

export interface VersusHalf {
  team: TeamMark;
  /** "156/6", "Won the toss". */
  value?: string | null;
  note?: string | null;
  /** The winner; who chose. */
  strong?: boolean;
}

export interface LookParts {
  Card: ComponentType<CardProps>;
  Table: ComponentType<TableProps>;
  Third: ComponentType<ThirdProps>;
  Hero: ComponentType<HeroProps>;
  /** `row`: in a lower third or a card's foot; `grid`: a card is about them. */
  Facts: ComponentType<{ items: readonly FactItem[]; layout?: "row" | "grid"; side?: SideNo | null }>;
  /** Two sides facing each other, large, in a card. */
  Versus: ComponentType<{ left: VersusHalf; right: VersusHalf; middle?: string }>;
  /** One line cut in two: the chances of both sides, what each batter made of a stand. `part` is the left one's, 0 to 100. */
  Share: ComponentType<{
    part: number;
    left: { label: string; value: string; side: SideNo | null };
    right: { label: string; value: string; side: SideNo | null };
    size?: "third" | "card";
  }>;
  /** Names in columns: a playing XI, the best of an innings. `figure` ends the row. */
  People: ComponentType<{
    label: string;
    side: SideNo | null;
    people: ReadonlyArray<{ id: string; no?: number; name: Forms; mark?: string | null; photo?: string | null; figure?: string | null; note?: string | null }>;
    columns?: 1 | 2;
    /** Photos are shown where at least one of them has one. */
    photos?: boolean;
  }>;
  /** The balls of an over as chips; `toCome`: empty ones after them. */
  Balls: ComponentType<{ tokens: readonly string[]; toCome?: number; size?: "third" | "card" }>;
  /** A strong line in a card: "Harbour Hawks need 157 from 20 overs". */
  Banner: ComponentType<{ side?: SideNo | null; text: Forms }>;
  /** A quiet line: extras, umpires, "Estimate". */
  Note: ComponentType<{ text: Forms }>;
  /** In the box it is given. Without a photo: the look's figure in the side's colours. */
  Portrait: ComponentType<{ person: PersonMark; width: number; height: number }>;
  /** As high as `size`. Without a logo: the look's own crest with the side's letters. */
  Crest: ComponentType<{ team: TeamMark; size: number }>;
  /** A sponsor's logo on a light plate, or their name, as large as the box allows. */
  Sponsor: ComponentType<{ sponsor: SponsorItem; width: number; height: number }>;
  /** A producer's words on one line over the whole width: in the place of the bar, or where a lower third stands. */
  Line: ComponentType<{ label: string; badge?: string | null; text: string; place: "bar" | "third"; layout: LayoutMode }>;
  chart: ChartInk;
}

/** What a chart is drawn with: CSS colours (`var(--...)` of the look). */
export interface ChartInk {
  side1: string;
  side2: string;
  /** Wickets on a line or a bar, and what is written on them. */
  wicket: string;
  onWicket: string;
  grid: string;
  text: string;
  quiet: string;
  /** Of a bar's upper corners, px. */
  round: number;
  /** A batter's shots: a four, a six, the rest. */
  four: string;
  six: string;
  run: string;
}

export const LookPartsContext = createContext<LookParts | null>(null);

/** The parts of the look that is on air. */
export function useParts(): LookParts {
  const parts = useContext(LookPartsContext);
  if (!parts) throw new Error("A piece is drawn outside a look");
  return parts;
}
