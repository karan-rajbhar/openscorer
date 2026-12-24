import "server-only";
import QRCode from "qrcode";
import { crestLetters } from "~/lib/crest-letters";
import { INK, type Ink } from "./ink";
import { measured, type Align, type Block, type Look, type Paper, type Point, type Span, type Words } from "./paper";

/** Beside what counts: "20.0 ov", "(34)". */
export const quiet = (text: string, size = 7): Span => ({ text, size, colour: INK.mutedText });
/** Words that stay on one line, as long as the line holds them. */
export const tied = (text: string) => text.replace(/ /g, "\u00a0");
export const strong = (text: string, size = 8, colour: Ink = INK.foreground): Span => ({ text, size, weight: "semibold", colour });

/** The brand's three stumps on their tile (`src/components/brand.tsx`, the same grid of 32). */
export function brandMark(paper: Paper, x: number, y: number, size: number): void {
  const at = (n: number) => (n * size) / 32;
  paper.fill({ x, y, w: size, h: size }, INK.brand, size * 0.28);
  for (const [left, top, w, h] of [[8, 10.5, 4, 15.5], [14, 10.5, 4, 15.5], [20, 10.5, 4, 15.5], [8, 6.5, 7, 2], [17, 6.5, 7, 2]] as const) {
    paper.fill({ x: x + at(left), y: y + at(top), w: at(w), h: at(h) }, INK.card, at(Math.min(w, h)) / 2);
  }
}

export interface Side { name: string; shortName?: string | null; /** Its logo as a PNG; without one, two letters of its name. */ logo?: Buffer | null }

export function crest(paper: Paper, side: Side, size: number): Block {
  const letters = paper.text(crestLetters(side.name, side.shortName), { size: size * 0.4, weight: "semibold", colour: INK.link, align: "center" });
  return () => ({
    h: size,
    base: 0,
    draw: (x, y) => {
      if (side.logo) return paper.picture(side.logo, { x, y, w: size, h: size });
      const box = letters(size);
      paper.fill({ x, y, w: size, h: size }, INK.soft, size * 0.27);
      box.draw(x, y + (size - box.h) / 2);
    },
  });
}

/** The code that opens `url`, as high as it is wide. A camera needs four of its squares free around it: leave them. */
export function qrCode(paper: Paper, url: string): Block {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
  return (w) => ({
    h: w,
    base: 0,
    draw: (x, y) => {
      const one = w / size;
      const dark: Point[] = [];
      data.forEach((on, i) => on && dark.push([x + (i % size) * one, y + Math.floor(i / size) * one]));
      paper.squares(dark, one, INK.foreground);
      paper.link({ x, y, w, h: w }, url);
    },
  });
}

/** Blocks in one row, each in the middle of its height; without a width of its own one takes what is left. */
export function row(cells: readonly (readonly [Block, number?])[], gap = 8): Block {
  return measured((width) => {
    const free = width - gap * (cells.length - 1) - cells.reduce((all, [, w]) => all + (w ?? 0), 0);
    const boxes = cells.map(([of, w = free]) => ({ w, box: of(w) }));
    const h = Math.max(...boxes.map(({ box }) => box.h));
    return {
      h,
      // Of the first with words: a crest beside them has none.
      base: boxes.map(({ box }) => box.base && (h - box.h) / 2 + box.base).find((base) => base > 0) ?? 0,
      draw: (x, y) => {
        let left = x;
        for (const { w, box } of boxes) {
          box.draw(left, y + (h - box.h) / 2);
          left += w + gap;
        }
      },
    };
  });
}

/** Blocks under each other that stay together. */
export function stack(blocks: readonly Block[], gap = 0): Block {
  return measured((width) => {
    const boxes = blocks.map((of) => of(width));
    return {
      h: boxes.reduce((all, box) => all + box.h, gap * (boxes.length - 1)),
      base: boxes[0]?.base ?? 0,
      draw: (x, y) => {
        let top = y;
        for (const box of boxes) {
          box.draw(x, top);
          top += box.h + gap;
        }
      },
    };
  });
}

/** A block with room around it, on a ground of its own or in a line. */
export function inset(paper: Paper, of: Block, { pad: [padX, padY], ground, line, radius }: { pad: Point; ground?: Ink; line?: Ink; radius: number }): Block {
  return measured((w) => {
    const box = of(w - 2 * padX);
    const h = box.h + 2 * padY;
    return {
      h,
      base: padY + box.base,
      draw: (x, y) => {
        if (ground) paper.fill({ x, y, w, h }, ground, radius);
        if (line) paper.outline({ x, y, w, h }, line, radius);
        box.draw(x + padX, y + padY);
      },
    };
  });
}

/** What it all comes to: a few large figures beside each other, all as large as the longest of them can be in one line. */
export function totals(paper: Paper, all: readonly (readonly [label: string, figure: string])[]): Block {
  const longest = Math.max(...all.map(([, figure]) => paper.widthOf(figure, { size: 18, weight: "bold" })));
  const tr = grid(paper, all.map(() => ({})));
  const tiles = all.map(([label, figure]) => stack([paper.text(quiet(label, 7.5)), (w) => paper.text({ text: figure, size: 18 * Math.min(1, (w - 0.1) / longest), weight: "bold" })(w)]));
  return inset(paper, tr(tiles, { line: false, pad: 0 }), { pad: [7, 9], line: INK.input, radius: 10 });
}

/** A column of a table: so many points wide, a share of what is left, or both. */
export interface Column extends Look { w?: number; share?: number; align?: Align }
/** Words in the look of their column, or a block; `[cell, n]`: over so many columns. */
export type Cell = Words | Block | null;
export interface Wide { cell: Cell; over: number; align?: Align }

/** Free at both ends of a row, so that a ground reaches further than the words on it. */
const SIDE = 7;
const BETWEEN = 6;
/** How the head of a table looks. */
export const HEAD = { ground: INK.muted, pad: 2.5 } as const;

/**
 * The rows of a table with these columns. All that is in a row stands on the
 * line of its first words, whatever the sizes. A row has a hairline under it,
 * or a ground of its own with round corners.
 */
export function grid(paper: Paper, columns: readonly Column[]) {
  return (cells: readonly (Cell | Wide)[], { ground, pad = 1, line = !ground }: { ground?: Ink; pad?: number; line?: boolean } = {}): Block =>
    measured((width) => {
      const parts = columns.map((c) => c.share ?? (c.w === undefined ? 1 : 0));
      const free = width - 2 * SIDE - BETWEEN * (columns.length - 1) - columns.reduce((all, c) => all + (c.w ?? 0), 0);
      const one = free / (parts.reduce((all, part) => all + part, 0) || 1);
      const widths = columns.map((c, i) => (c.w ?? 0) + one * parts[i]!);
      let [at, left] = [0, SIDE];
      const boxes = cells.map((given) => {
        const { cell, over, align } = given !== null && typeof given === "object" && "over" in given ? given : { cell: given, over: 1, align: undefined };
        const column = columns[at]!;
        const w = widths.slice(at, at + over).reduce((all, one) => all + one, BETWEEN * (over - 1));
        const x = left;
        at += over;
        left += w + BETWEEN;
        return { x, box: cell === null ? null : (typeof cell === "function" ? cell : paper.text(cell, { ...column, ...(align && { align }) }))(w) };
      });
      const base = Math.max(0, ...boxes.map(({ box }) => box?.base ?? 0));
      const h = 2 * pad + Math.max(0, ...boxes.map(({ box }) => (box ? base - box.base + box.h : 0)));
      return {
        h,
        base: pad + base,
        draw: (x, y) => {
          if (ground) paper.fill({ x, y, w: width, h }, ground, 5);
          for (const { x: from, box } of boxes) box?.draw(x + from, y + pad + base - box.base);
          if (line) paper.rule(x, y + h, width);
        },
      };
    });
}
