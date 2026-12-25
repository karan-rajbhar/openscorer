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
  /** Small, after the value: what the extras are made of, "4 overs" after "2-26". */
  note?: string | null;
  /** The one that matters most here. */
  strong?: boolean;
}

/** Who stands out on a card. */
export interface StarMark {
  person: PersonMark;
  /** "Player of the match". Without it the card says why: the most runs on a batting card. */
  label?: string | null;
  /** "34*", "2-26". */
  value: string;
  /** "28 balls", "4 overs". */
  note?: string | null;
}

/** A card's foot: a few facts, and at its end what it comes to. */
export interface CardFoot {
  facts?: readonly FactItem[];
  /** The one strong statement: "Need 19 from 8 balls". Without it a look may put the card's `figure` there. */
  end?: Forms | null;
}

/** What a card leaves to its body at the least, px: a table's columns and a chart are made for it. */
export const CARD_BODY = { wide: 1560, mid: 1240, slim: 880, height: 620 } as const;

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
  /** Who stands out here, the first one most: on a batting card the two at the crease. A look may show one or both large beside it, or none. */
  stars?: readonly StarMark[];
  foot?: CardFoot | null;
  /** The sponsor whose turn it is: a card covers their corner. */
  sponsor?: SponsorItem | null;
  children: ReactNode;
}

export interface TableColumn {
  id: string;
  /** Empty: a column that needs no name (how a batter was out). */
  label: string;
  /** What a screen reader says where the label is empty or short ("Strike rate" for "SR"). A look that has the room may write it out. */
  says?: string;
  align?: "left" | "right" | "center";
  /** `name`: who; `text`: words; `figure`: the number the table is about; `quiet`: a number beside it. Every name and text is fitted to its column. */
  kind: "name" | "text" | "figure" | "quiet";
  /** Fixed, px. Without it the column takes what is left, by `share` (1). */
  width?: number;
  share?: number;
}

/** That as `grid-template-columns`. */
export const gridColumns = (columns: readonly TableColumn[]): string =>
  columns.map((c) => (c.width ? `${c.width}px` : `minmax(0, ${c.share ?? 1}fr)`)).join(" ");

export interface TableRow {
  id: string;
  cells: Partial<Record<string, Forms | number | null>>;
  /** `now`: not out, bowling, one of today's sides; `best`: the first, the most. */
  tone?: "now" | "best";
  side?: SideNo | null;
  /** On strike: the look's mark of it beside the name. */
  mark?: boolean;
  /** Before the name. */
  crest?: TeamMark | null;
  person?: PersonMark | null;
}

/**
 * How high a row may be, px, so that all of them have room in a card with
 * the table's head and a line under them. `most`: as high as the look would
 * have it. Eleven bat as a rule, but a side may have fifteen.
 */
export const rowHeight = (rows: number, most: number): number =>
  Math.min(most, Math.floor(CARD_BODY.height / (rows + 2)));

export interface TableProps {
  label: string;
  /** Where none of them has a label the table needs no head. */
  columns: readonly TableColumn[];
  /** Their height: `rowHeight`. */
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
  foot?: CardFoot | null;
  sponsor?: SponsorItem | null;
}

export interface VersusHalf {
  team: TeamMark;
  /** "156-6", "Bats first". */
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
  /** `row`: in a lower third; `grid`: a card is about them. `label`: what all of them are of ("This innings"): a lower third may have two such rows. */
  Facts: ComponentType<{ label?: string | null; items: readonly FactItem[]; layout?: "row" | "grid"; side?: SideNo | null }>;
  /** Two sides facing each other, large, in a card: at one height, also where only one of them has batted. */
  Versus: ComponentType<{ left: VersusHalf; right: VersusHalf; middle?: string }>;
  /** One line cut in two: the chances of both sides, what each batter made of a stand. `part` is the left one's, 0 to 100. Both may be of one side: then the look sets the right one off from the left. */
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
  /** One line of names: who is yet to bat. The look puts its own mark between two; `namesInLine` (`shared/fit.tsx`) says which have room ("Shah and 3 more"). */
  Names: ComponentType<{ label: string; names: readonly string[] }>;
  /** The balls of an over as chips; `toCome`: empty ones after them. */
  Balls: ComponentType<{ tokens: readonly string[]; toCome?: number; size?: "third" | "card" }>;
  /** A strong line in a card: "Harbour Hawks need 157 from 20 overs"; over a list the side it is about, with their crest and the score at its end. */
  Banner: ComponentType<{ side?: SideNo | null; text: Forms; crest?: TeamMark | null; figure?: { value: string; note?: string | null } | null }>;
  /** A quiet sentence under or beside the rest. A producer's may take two lines. */
  Note: ComponentType<{ text: string }>;
  /** In the box it is given. Without a photo: the look's figure in the side's colours. */
  Portrait: ComponentType<{ person: PersonMark; width: number; height: number }>;
  /** As high as `size`. Without a logo: the look's own crest with the side's letters. */
  Crest: ComponentType<{ team: TeamMark; size: number }>;
  /** A sponsor's logo on a light plate, or their name, as large as the box allows. */
  Sponsor: ComponentType<{ sponsor: SponsorItem; width: number; height: number }>;
  /** A producer's words on one line over the whole width: in the place of the bar, or where a lower third stands. */
  Line: ComponentType<{ label: string; badge?: string | null; text: Forms; place: "bar" | "third"; layout: LayoutMode }>;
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
  /** Letters, px: the words along an axis; a side's name at the end of its line. */
  small: number;
  large: number;
}

export const LookPartsContext = createContext<LookParts | null>(null);

/** The parts of the look that is on air. */
export function useParts(): LookParts {
  const parts = useContext(LookPartsContext);
  if (!parts) throw new Error("A piece is drawn outside a look");
  return parts;
}
