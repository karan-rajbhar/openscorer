/**
 * The overlay canvas's grid and its sizes: 1920x1080, an inset of 64 px left
 * and right and 44 px above and below, and where the score bar and lower
 * thirds anchor. Every element positions itself (`fixed`) on this canvas; a
 * look passes its own bar's height, the rest is the same for all.
 *
 * Most people see a stream on a phone, where the picture is a fifth or less
 * of its size: {@link TYPE} is what can still be read there.
 */

import type { CSSProperties } from "react";
import type { LayoutMode } from "../../types";

export const CANVAS = { width: 1920, height: 1080 } as const;

/** Nothing that is to be read comes nearer to the edge. */
export const SAFE = { x: 64, y: 44 } as const;

/** Letters, in px of the canvas. Each look has its own type; it keeps to these at the least. */
export const TYPE = {
  /** Nothing is smaller, whatever it says. */
  least: 24,
  /** A label over or beside a figure. */
  label: 26,
  /** A sentence, a fact in the strip under the score. */
  text: 30,
  /** A player in the score bar. */
  name: 36,
  /** A row of a card (28 where eleven rows and more have to fit). */
  row: 34,
  rowTight: 28,
  /** Who a lower third is about. */
  who: 60,
  /** What a card is called. */
  title: 60,
  /** The score, in the bar and in the corner. */
  score: 80,
  cornerScore: 72,
} as const;

/** The score bar along the bottom or the top: the row with the score, and the strip with the facts under it. */
export const BAR = { row: 112, strip: 52, height: 164 } as const;
/** A lower third, and how far it stands above the bar. */
export const LOWER = { height: 208, gap: 20 } as const;
/** The score as a block in the corner, and what stands to the right of it (lower thirds, the running text). */
export const CORNER = { width: 640, height: 268, gap: 24 } as const;
/** The running text's own line, where no bar has a strip for it. */
export const TICKER = { height: 60 } as const;
/** A card over the whole picture. */
export const CARD = { width: 1720, height: 900 } as const;

/** Width and height inside that. */
export const SAFE_WIDTH = CANVAS.width - SAFE.x * 2;
export const SAFE_HEIGHT = CANVAS.height - SAFE.y * 2;

/**
 * Where the score bar sits for a layout: top (along the top, full width),
 * compact (a corner card at the bottom left) or bottom (along the bottom,
 * full width). `marginOffsetPx` is the producer's lift above the bottom edge.
 */
export function scoreBugAnchor(layout: LayoutMode, marginOffsetPx = 0): CSSProperties {
  if (layout === "top") return { top: SAFE.y, left: SAFE.x, width: SAFE_WIDTH };
  if (layout === "compact") return { bottom: SAFE.y + marginOffsetPx, left: SAFE.x };
  return { bottom: SAFE.y + marginOffsetPx, left: SAFE.x, width: SAFE_WIDTH };
}

/**
 * The bottom edge of a lower third clear of a score bar `bugHeight` tall along
 * the bottom, with `gap` between them. (The stage already lifts lower thirds
 * by the producer's margin offset.)
 */
export function lowerThirdBottom(bugHeight: number = BAR.height, gap: number = LOWER.gap): number {
  return SAFE.y + bugHeight + gap;
}

/** A lower third's anchor: at the left margin, above the bar. */
export function lowerThirdAnchor(bugHeight: number = BAR.height, gap: number = LOWER.gap): CSSProperties {
  return { left: SAFE.x, bottom: lowerThirdBottom(bugHeight, gap), maxWidth: SAFE_WIDTH };
}

/** A full card's frame: the canvas inside its margins (centre the card in it). */
export const FULL_FRAME: CSSProperties = {
  position: "fixed",
  inset: 0,
  padding: `${SAFE.y}px ${SAFE.x}px`,
};

/** How many of `count` sponsors (at most twelve) stand side by side on the wall. */
export function wallColumns(count: number): number {
  if (count <= 3) return Math.max(1, count);
  if (count === 4) return 2;
  return count <= 9 ? 3 : 4;
}
