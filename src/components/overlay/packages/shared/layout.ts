/**
 * The overlay canvas's grid and its sizes, the same for every look: 1920x1080,
 * and where on it the score bar, the lower thirds, the corner and the running
 * text stand. Every element places itself (`fixed`) on this canvas; the stage
 * lifts what stands at the foot when the producer asks for it, or when a text
 * runs under it.
 */

import type { CSSProperties } from "react";
import type { LayoutMode } from "../../types";

export const CANVAS = { width: 1920, height: 1080 } as const;

/** The margin: nothing that is to be read comes nearer to the edge. */
export const SAFE = { x: 64, y: 36 } as const;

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

/** The score bar along the bottom or the top: its body at the most, and how far crests and photos stand out over it. */
export const BAR = { height: 104, out: 24, row: 112, strip: 52 } as const;
/** A lower third, and the room between it and the bar. */
export const LOWER = { height: 208, gap: 20 } as const;
/** The score as a block in the corner at the most, and the room between it and what stands to its right. */
export const CORNER = { width: 600, height: 200, gap: 24 } as const;
/** The running text's line along the picture's lower edge, and how far what stands there makes room for it. */
export const TICKER = { height: 44, lift: 20 } as const;
/** A card over the whole picture: as high as what is in it, and no higher than this. */
export const CARD = { width: 1720, height: 940 } as const;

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

/**
 * Where a lower third stands: clear of the bar and of what stands out over
 * it; to the right of the corner; at the foot where the bar is at the top.
 */
export function thirdAnchor(layout: LayoutMode): CSSProperties {
  if (layout === "compact") {
    const left = SAFE.x + CORNER.width + CORNER.gap;
    return { left, bottom: SAFE.y, maxWidth: CANVAS.width - SAFE.x - left };
  }
  const bar = layout === "top" ? 0 : BAR.height + BAR.out + 8;
  return { left: SAFE.x, bottom: SAFE.y + bar, maxWidth: SAFE_WIDTH };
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
