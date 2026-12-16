/**
 * The auction's squads image: what it shows and where each piece goes,
 * worked out without a canvas. Every team is a card of the same width, in
 * a grid whose shape follows the number of teams; the picture is as tall
 * as its squads need, within what a phone can draw and show.
 */

import type { AmountStyle } from "~/lib/auction/format";
import type { AuctionSummary } from "~/lib/auction/summary";
import { deriveShortName } from "~/lib/utils";

export interface SquadsImageTeam {
  name: string;
  /** The crest's letters. */
  short: string;
  /** Dearest first, as on every screen. */
  players: Array<{ name: string; price: number }>;
  spent: number;
}

export interface SquadsImageModel {
  /** The tournament's name. */
  name: string;
  /** Points or money: every amount goes through `formatAmount` with it. */
  style: AmountStyle;
  teams: SquadsImageTeam[];
}

/** What the image shows of the auction's summary. */
export function squadsImageModel(
  name: string,
  style: AmountStyle,
  summary: Pick<AuctionSummary, "teams">,
): SquadsImageModel {
  return {
    name,
    style: { unit: style.unit, currency: style.currency },
    teams: summary.teams.map(({ team, players, standing }) => ({
      name: team.name,
      short: team.short_name || deriveShortName(team.name),
      players: players.map((p) => ({ name: p.name, price: p.price })),
      spent: standing.spent,
    })),
  };
}

/**
 * The most pixels the picture may have. iPhone Safari draws nothing on a
 * canvas past 16.7 million; chat apps scale a large picture down anyway.
 */
export const MAX_PIXELS = 4_000_000;
/** Canvas pixels per unit of the layout, at most: sharp on a phone. */
const MAX_SCALE = 2;

/* The layout's own units: the picture is drawn in these, then scaled. */
export const PAD = 40;
export const GAP = 20;
export const CARD_W = 440;
/** The brand, the tournament and "Auction squads". */
export const HEADER_H = 148;
/** The link and its QR code. */
export const FOOTER_H = 132;
/** A card's team name row, and its total. */
export const CARD_HEAD = 64;
export const CARD_FOOT = 52;
/** A player's row: this tall when there is room, never less than the floor. */
export const ROW_MAX = 30;
export const ROW_MIN = 22;
const MAX_COLS = 4;
/** The picture is at most this many times as tall as it is wide. */
const MAX_ASPECT = 3;
/** The screen the picture is most often seen on: a phone, upright. */
const PHONE = { W: 1080, H: 1920 };

export interface SquadCard {
  /** Which team (its place in the model). */
  team: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Players drawn, from the top of the squad. */
  shown: number;
  /** Players left out, named as "+N more" on a row of its own. */
  more: number;
}

export interface SquadsLayout {
  /** The canvas, in pixels. */
  width: number;
  height: number;
  /** Pixels per layout unit. */
  scale: number;
  /** The picture in layout units. */
  W: number;
  H: number;
  cols: number;
  /** A player's row, and the size of its type. */
  rowH: number;
  font: number;
  cards: SquadCard[];
}

/** The rows a card of `count` players takes when at most `cap` fit. */
function linesOf(count: number, cap: number): number {
  return Math.max(1, Math.min(count, cap));
}

function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

interface GridPlan {
  W: number;
  H: number;
  cols: number;
  rowH: number;
  cards: SquadCard[];
  /** Players the cards leave out. */
  hidden: number;
  /** How tall a row looks once the picture fills a phone's screen. */
  seen: number;
}

/** The grid at `cols` cards a row: the tallest rows that fit, then a cap. */
function planFor(counts: readonly number[], cols: number): GridPlan {
  const W = 2 * PAD + cols * CARD_W + (cols - 1) * GAP;
  const maxH = Math.min(Math.floor(MAX_PIXELS / W), W * MAX_ASPECT);
  const grid = chunk(
    counts.map((count, team) => ({ count, team })),
    cols,
  );
  const fixed =
    HEADER_H +
    FOOTER_H +
    (grid.length - 1) * GAP +
    grid.length * (CARD_HEAD + CARD_FOOT);
  const lines = (cap: number) =>
    grid.reduce(
      (n, row) => n + Math.max(...row.map((c) => linesOf(c.count, cap))),
      0,
    );

  // Every player, on rows as tall as the picture has room for.
  const all = lines(Infinity);
  let rowH = Math.min(ROW_MAX, Math.floor((maxH - fixed) / all));
  let cap = Infinity;
  if (rowH < ROW_MIN) {
    // Rows at the floor, and as many players a card as then fit.
    rowH = ROW_MIN;
    cap = Math.max(...counts);
    while (cap > 1 && fixed + rowH * lines(cap) > maxH) cap -= 1;
  }

  const cards: SquadCard[] = [];
  let y = HEADER_H;
  for (const row of grid) {
    const h =
      CARD_HEAD +
      rowH * Math.max(...row.map((c) => linesOf(c.count, cap))) +
      CARD_FOOT;
    // A last row with fewer cards sits in the middle.
    const left = PAD + ((cols - row.length) * (CARD_W + GAP)) / 2;
    row.forEach((c, i) => {
      const shown = c.count > cap ? cap - 1 : c.count;
      cards.push({
        team: c.team,
        x: left + i * (CARD_W + GAP),
        y,
        w: CARD_W,
        h,
        shown,
        more: c.count - shown,
      });
    });
    y += h + GAP;
  }
  const H = y - GAP + FOOTER_H;
  return {
    W,
    H,
    cols,
    rowH,
    cards,
    hidden: cards.reduce((n, c) => n + c.more, 0),
    seen: rowH * Math.min(PHONE.W / W, PHONE.H / H),
  };
}

/**
 * Where everything goes for teams of `counts` players. Of the grids one
 * to four cards wide, the one that leaves out the fewest players, then the
 * one whose rows look tallest on a phone: two teams stack, four make two
 * by two, twelve make three by four. Rows shrink from `ROW_MAX` to
 * `ROW_MIN` to fit the pixel limit (and a picture no more than three times
 * as tall as wide); past that each card names as many as fit and counts
 * the rest ("+N more"). The canvas never passes `MAX_PIXELS`, however many
 * teams there are.
 */
export function planSquadsImage(counts: readonly number[]): SquadsLayout {
  // No team: the header and the link alone.
  let best: GridPlan = {
    W: 2 * PAD + CARD_W,
    H: HEADER_H + FOOTER_H,
    cols: 1,
    rowH: ROW_MAX,
    cards: [],
    hidden: Infinity,
    seen: 0,
  };
  for (let cols = 1; cols <= Math.min(MAX_COLS, counts.length); cols++) {
    const plan = planFor(counts, cols);
    if (
      plan.hidden < best.hidden ||
      (plan.hidden === best.hidden && plan.seen > best.seen)
    ) {
      best = plan;
    }
  }
  const { W, H } = best;
  // Rounded down, so the canvas never ends a pixel over the limit.
  const scale = Math.min(
    MAX_SCALE,
    Math.floor(Math.sqrt(MAX_PIXELS / (W * H)) * 1000) / 1000,
  );
  return {
    width: Math.floor(W * scale),
    height: Math.floor(H * scale),
    scale,
    W,
    H,
    cols: best.cols,
    rowH: best.rowH,
    font: Math.round(best.rowH * 0.56),
    cards: best.cards,
  };
}

/**
 * `text` shortened with an ellipsis to fit `max`, by `measure` (the
 * canvas's own measure of the current font).
 */
export function fitText(
  text: string,
  max: number,
  measure: (text: string) => number,
): string {
  if (measure(text) <= max) return text;
  let t = text;
  while (t.length > 1 && measure(`${t}…`) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * A link on one line, or on two when it is wider than `max`: broken
 * between two of its parts when the rest then fits, else where the line
 * ends, so a narrow picture still shows the whole address.
 */
export function wrapLink(
  link: string,
  max: number,
  measure: (text: string) => number,
): string[] {
  if (measure(link) <= max) return [link];
  let n = link.length;
  while (n > 1 && measure(link.slice(0, n)) > max) n -= 1;
  const slash = link.lastIndexOf("/", n - 1) + 1;
  const cut = slash > n / 2 && measure(link.slice(slash)) <= max ? slash : n;
  return [link.slice(0, cut), fitText(link.slice(cut), max, measure)];
}
