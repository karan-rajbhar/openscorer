import "server-only";
import { INK } from "./ink";
import { PAGE, Paper, WIDTH, type Block, type Box, type Piece, type Shape, type Words } from "./paper";
import { brandMark } from "./parts";

/** Rows under each other. None is split over two pages, and the head is there again on every page they go on to. */
export interface Strip { head?: Block; rows: readonly Block[]; /** So many at its end stay together: a total with the last batters. */ last?: number }
/** Side by side; when a page does not hold them, each goes on down the next for itself. */
export interface Columns { columns: readonly (readonly Item[])[]; shares: readonly number[] }
/** A block before a table is its title: it stays with it. */
export type Item = Block | Strip | Columns;

/** Tables that belong together. Each is whole on one page, if that leaves no page nearly half empty. */
export interface Section {
  items: readonly Item[];
  /** Over what goes on on a later page: whose it is. */
  continued?: Block;
  /** May stand earlier, where it fills what the next one would leave empty. */
  fills?: "any page" | "first page";
  /** Good to have where there is room: left out when the report would be a page longer for it. */
  spare?: boolean;
}

interface Spot { page: number; y: number }
interface Placed extends Spot { x: number; box: Box }
interface Laid { placed: Placed[]; end: Spot }

const GAP = 7;
const BETWEEN_SECTIONS = 12;
const GUTTER = 14;
/** So many rows are under a table's head before a page may end. */
const FIRST = 3;
/** The line at the top of every page but the first. */
const RUNNING = 24;
/** So much of a page is not left empty to keep a table whole. */
const EMPTY = 0.4;

const BOTTOM = PAGE.h - PAGE.edge;
const topOf = (page: number) => PAGE.edge + (page > 1 ? RUNNING : 0);
const HOLDS = BOTTOM - topOf(2);
const later = (a: Spot, b: Spot): Spot => (b.page > a.page || (b.page === a.page && b.y > a.y) ? b : a);
const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);

function widthsOf({ shares }: Columns, w: number): number[] {
  return shares.map((share) => ((w - GUTTER * (shares.length - 1)) * share) / sum(shares));
}

/** How high items are under each other; `rows`: with no more than so many rows of a table. */
function heightOf(items: readonly Item[], w: number, rows?: number): number {
  const one = (item: Item): number => {
    if (typeof item === "function") return item(w).h;
    if ("rows" in item) return (item.head?.(w).h ?? 0) + sum(item.rows.slice(0, rows).map((row) => row(w).h));
    return Math.max(...item.columns.map((column, i) => heightOf(rows ? column.slice(0, 1) : column, widthsOf(item, w)[i]!, rows)));
  };
  return sum(items.map(one)) + GAP * (items.length - 1);
}

/** Where a section goes on on a later page. */
type Top = (page: number) => number;
const turn = ({ page }: Spot, top: Top): Spot => ({ page: page + 1, y: top(page + 1) });
const after = (spot: Spot, gap: number, top: Top): Spot => (spot.y > top(spot.page) ? { ...spot, y: spot.y + gap } : spot);

/** Whether the table that comes with item `i` and the titles before it can begin at `at`: whole, or where it may go over, its first rows. */
function begins(items: readonly Item[], i: number, at: Spot, w: number): boolean {
  const table = items.findIndex((item, j) => j >= i && typeof item !== "function");
  const group = items.slice(i, table < 0 ? undefined : table + 1);
  const left = BOTTOM - at.y;
  const whole = heightOf(group, w);
  return (whole > HOLDS || left > HOLDS * EMPTY ? heightOf(group, w, FIRST) : whole) <= left;
}

function layStrip({ head, rows, last = 2 }: Strip, from: Spot, x: number, w: number, top: Top): Laid {
  const boxes = rows.map((row) => row(w));
  const tail = Math.max(1, boxes.length - last);
  const placed: Placed[] = [];
  let at = from;
  const put = (box: Box) => {
    placed.push({ ...at, x, box });
    at = { ...at, y: at.y + box.h };
  };
  boxes.forEach((box, i) => {
    const turns = i > 0 && at.y + sum((i === tail ? boxes.slice(i) : [box]).map((b) => b.h)) > BOTTOM;
    if (turns) at = turn(at, top);
    if (head && (i === 0 || turns)) put(head(w));
    put(box);
  });
  return { placed, end: at };
}

function layColumns(item: Columns, from: Spot, x: number, w: number, top: Top): Laid {
  let left = x;
  const laid = item.columns.map((items, i) => {
    const own = widthsOf(item, w)[i]!;
    const one = lay(items, from, left, own, top);
    left += own + GUTTER;
    return one;
  });
  return { placed: laid.flatMap((l) => l.placed), end: laid.map((l) => l.end).reduce(later, from) };
}

function lay(items: readonly Item[], from: Spot, x: number, w: number, top: Top): Laid {
  const placed: Placed[] = [];
  let at = from;
  items.forEach((item, i) => {
    at = i > 0 ? after(at, GAP, top) : at;
    // A table is asked for together with its titles, when the first of them comes.
    const first = i === 0 || typeof items[i - 1] !== "function";
    if (first && at.y > top(at.page) && !begins(items, i, at, w)) at = turn(at, top);
    const laid = typeof item === "function" ? layStrip({ rows: [item] }, at, x, w, top) : "rows" in item ? layStrip(item, at, x, w, top) : layColumns(item, at, x, w, top);
    placed.push(...laid.placed);
    at = laid.end;
  });
  return { placed, end: at };
}

/** A section from `at` on, or from the next page if it cannot begin there. */
function laySection({ items, continued }: Section, at: Spot): Laid {
  const heading = continued?.(WIDTH);
  const from = at.y > topOf(at.page) && !begins(items, 0, at, WIDTH) ? turn(at, topOf) : at;
  const laid = lay(items, from, PAGE.edge, WIDTH, (page) => topOf(page) + (heading ? heading.h + GAP : 0));
  const pages = Array.from({ length: laid.end.page - from.page }, (_, i) => from.page + 1 + i);
  return { ...laid, placed: [...laid.placed, ...(heading ? pages.map((page) => ({ page, x: PAGE.edge, y: topOf(page), box: heading })) : [])] };
}

const pagesOf = (placed: readonly Placed[]) => Math.max(1, ...placed.map((p) => p.page));

/** Where everything goes. */
export function place(sections: readonly Section[]): Placed[] {
  const all = placeAll(sections);
  const needed = placeAll(sections.filter((section) => !section.spare));
  return pagesOf(all) > pagesOf(needed) ? needed : all;
}

/** If this page does not hold the next section, one that may fill it and fits comes first. */
function placeAll(sections: readonly Section[]): Placed[] {
  const waiting = [...sections];
  const placed: Placed[] = [];
  let at: Spot = { page: 1, y: topOf(1) };
  while (waiting.length > 0) {
    const start = after(at, BETWEEN_SECTIONS, topOf);
    const stays = (section: Section) => laySection(section, start).end.page === start.page;
    const first = waiting[0]!;
    const filler = stays(first) ? -1 : waiting.findIndex((section) => section.fills && (section.fills === "any page" || start.page === 1) && stays(section));
    const [next] = waiting.splice(Math.max(0, filler), 1);
    const laid = laySection(next!, start);
    placed.push(...laid.placed);
    at = laid.end;
  }
  return placed;
}

/** What the pages are about, and which of them this is: one may be looked at alone. */
function runningHead(paper: Paper, about: Words, pages: number): void {
  const count = paper.text(`Page ${paper.page} of ${pages}`, { size: 7, colour: INK.mutedText, align: "right" })(60);
  const words = paper.text(about, { size: 7, colour: INK.mutedText })(WIDTH - 60 - 24);
  brandMark(paper, PAGE.edge, PAGE.edge, 11);
  words.draw(PAGE.edge + 17, PAGE.edge + 1);
  count.draw(PAGE.edge + WIDTH - 60, PAGE.edge + 1);
}

export interface Pdf { bytes: Buffer; pages: number; pieces: readonly Piece[]; shapes: readonly Shape[] }

/** Draws a report: `compose` says what it is made of, the pages come of themselves. */
export async function drawPdf(title: string, compose: (paper: Paper) => { about: Words; sections: readonly Section[] }): Promise<Pdf> {
  const paper = new Paper(title);
  const { about, sections } = compose(paper);
  const placed = place(sections);
  const pages = pagesOf(placed);
  while (paper.page < pages) {
    paper.nextPage();
    if (paper.page > 1) runningHead(paper, about, pages);
    for (const { page, x, y, box } of placed) if (page === paper.page) box.draw(x, y);
  }
  return { bytes: await paper.end(), pages, pieces: paper.pieces, shapes: paper.shapes };
}
