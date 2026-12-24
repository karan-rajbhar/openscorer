import "server-only";
import PDFDocument from "pdfkit";
import { Fonts, isUrbanist, reachOf, type Weight } from "./fonts";
import { INK, type Ink } from "./ink";

/** A4 upright in points, with the edge that stays free. */
export const PAGE = { w: 595.28, h: 841.89, edge: 28 } as const;
/** From edge to edge. */
export const WIDTH = PAGE.w - 2 * PAGE.edge;

export interface Look { size?: number; weight?: Weight; colour?: Ink }
export interface Span extends Look { text: string }
export type Words = string | Span | readonly (string | Span)[];
export type Align = "left" | "center" | "right";

export type Point = readonly [x: number, y: number];
export interface Rect { x: number; y: number; w: number; h: number }
/** Something on a page, noted as it is drawn: the tests read from these that nothing leaves its place. */
export interface Piece extends Rect { page: number; words: string; size: number; /** The room it was given. */ room: Rect }
export interface Shape extends Rect { page: number }

/** Measured for a width: its height, how far down its first line of words stands, and how to draw it. */
export interface Box { h: number; base: number; draw(x: number, y: number): void }
/** Knows its height for a width before it is drawn. */
export type Block = (width: number) => Box;

type Style = Required<Look>;
interface Run extends Style { text: string; font: string }
interface Word { runs: Run[]; w: number; /** No space before it: the rest of a word longer than a line. */ tight: boolean }
interface Line { runs: { run: Run; at: number }[]; words: string; w: number; h: number; base: number }

const PLAIN: Style = { size: 8, weight: "medium", colour: INK.foreground };
const SHARE_BEFORE = { left: 0, center: 0.5, right: 1 } as const;
/** Between two words it is not looked for a new line: "20.0\u00a0ov" stays together where the line holds it. */
const TIE = /\u00a0/g;
/** A letter with its marks. */
const LETTERS = /\P{M}[\p{M}\u200c\u200d]*/gu;

/** Of a line for each point of size: Urbanist's, and that of scripts with marks over and under the letters. The rupee sign has none. */
const lineOf = ({ font, text }: Run) => (isUrbanist(font) || text === "₹" ? 1.25 : 1.45);
/** Where the words stand in it: capitals are 0.7 high, and in the middle. */
const STANDS = 0.975;

const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);

/** Measured once for a width: a page is tried out before it is drawn. */
export function measured(measure: Block): Block {
  let last: { width: number; box: Box } | undefined;
  return (width) => (last?.width === width ? last : (last = { width, box: measure(width) })).box;
}

/** A document being drawn: the one place that measures words and puts anything on a page. */
export class Paper {
  readonly pieces: Piece[] = [];
  readonly shapes: Shape[] = [];
  readonly fonts: Fonts;
  page = 0;
  private readonly doc: PDFKit.PDFDocument;
  private readonly bytes: Promise<Buffer>;

  constructor(title: string) {
    // `font`: without one pdfkit opens its own Helvetica, which is not in the build. None here: `Fonts` opens what is needed.
    this.doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, font: "", lang: "en", displayTitle: true, info: { Title: title, Author: "OpenScorer", Creator: "OpenScorer" } });
    this.fonts = new Fonts(this.doc);
    this.bytes = new Promise((resolve, reject) => {
      const parts: Buffer[] = [];
      this.doc.on("data", (part: Buffer) => parts.push(part)).on("end", () => resolve(Buffer.concat(parts))).on("error", reject);
    });
  }

  nextPage(): void {
    this.doc.addPage();
    this.page += 1;
  }

  end(): Promise<Buffer> {
    this.doc.end();
    return this.bytes;
  }

  /** Words in as many lines as the width asks for: nothing is ever cut. */
  text(words: Words, { align = "left", ...look }: Look & { align?: Align } = {}): Block {
    const all: readonly (string | Span)[] = typeof words === "string" || "text" in words ? [words] : words;
    const spans = all.map((s) => ({ ...PLAIN, ...look, ...(typeof s === "string" ? { text: s } : s) }));
    return measured((w) => {
      const lines = this.linesOf(spans, w);
      const h = sum(lines.map((l) => l.h));
      return {
        h,
        base: lines[0]?.base ?? 0,
        draw: (x, y) => {
          const room = { x, y, w, h };
          let top = y;
          for (const line of lines) {
            this.write(line, x + (w - line.w) * SHARE_BEFORE[align], top, room);
            top += line.h;
          }
        },
      };
    });
  }

  /** How wide the words are in one line. */
  widthOf(words: Words, look?: Look): number {
    const all: readonly (string | Span)[] = typeof words === "string" || "text" in words ? [words] : words;
    return Math.max(0, ...this.linesOf(all.map((s) => ({ ...PLAIN, ...look, ...(typeof s === "string" ? { text: s } : s) })), Number.POSITIVE_INFINITY).map((l) => l.w));
  }

  private write(line: Line, x: number, y: number, room: Rect): void {
    if (line.runs.length === 0) return;
    const base = y + line.base;
    let [up, down] = [0, 0];
    for (const { run, at } of line.runs) {
      const reach = reachOf(run.font);
      up = Math.max(up, reach.up * run.size);
      down = Math.max(down, reach.down * run.size);
      this.fonts.use(run.font, run.size);
      this.doc.fillColor(run.colour).text(run.text, x + at, base, { lineBreak: false, baseline: "alphabetic", ...features(run.font) });
    }
    this.pieces.push({ page: this.page, words: line.words, size: Math.min(...line.runs.map(({ run }) => run.size)), x, y: base - up, w: line.w, h: up + down, room });
  }

  private measure(run: Run, text = run.text): number {
    this.fonts.use(run.font, run.size);
    return this.doc.widthOfString(text, features(run.font));
  }

  private wordsOf(spans: readonly (Style & { text: string })[]): Word[] {
    const words: Run[][] = [];
    // Whether what comes next belongs to the word before it: "178" and "/5".
    let open = false;
    for (const { text, ...style } of spans) {
      // The dot between two facts ends a line, and does not begin one.
      text.replace(/ ·/g, "\u00a0·").split(/[^\S\u00a0]/).forEach((part, i) => {
        if (i > 0) open = false;
        const runs = part ? this.fonts.runsOf(part, style.weight).map((r) => ({ ...style, ...r })) : [];
        if (runs.length === 0) return;
        if (open) words.at(-1)!.push(...runs);
        else words.push(runs);
        open = true;
      });
    }
    return words.map((runs) => ({ runs, w: sum(runs.map((r) => this.measure(r))), tight: false }));
  }

  /** A word longer than a line: in two where it was tied, else between two letters. */
  private fitted(word: Word, width: number): Word[] {
    if (word.w <= width) return [word];
    if (word.runs.some((r) => r.text.search(TIE) >= 0)) {
      return this.wordsOf(word.runs.map((r) => ({ ...r, text: r.text.replace(TIE, " ") }))).flatMap((w) => this.fitted(w, width));
    }
    return word.runs.flatMap((run) => this.cut(run, width)).map((run, i) => ({ runs: [run], w: this.measure(run), tight: i > 0 }));
  }

  private cut(run: Run, width: number): Run[] {
    const parts = [""];
    for (const letter of run.text.match(LETTERS) ?? []) {
      const longer = parts.at(-1)! + letter;
      if (longer === letter || this.measure(run, longer) <= width) parts[parts.length - 1] = longer;
      else parts.push(letter);
    }
    return parts.map((text) => ({ ...run, text }));
  }

  private linesOf(spans: readonly (Style & { text: string })[], width: number): Line[] {
    const lines: Word[][] = [];
    let used = 0;
    for (const word of this.wordsOf(spans).flatMap((w) => this.fitted(w, width))) {
      const before = lines.at(-1)?.at(-1)?.runs.at(-1);
      const space = before && !word.tight ? this.measure(before, " ") : 0;
      if (!before || used + space + word.w > width + 0.01) {
        lines.push([word]);
        used = word.w;
      } else {
        lines.at(-1)!.push(word);
        used += space + word.w;
      }
    }
    return lines.map((words) => this.lineOf(words));
  }

  /** The runs of a line where they go; words of one look are one run, so that a name can be searched and copied whole. */
  private lineOf(words: readonly Word[]): Line {
    const runs: { run: Run; space: number }[] = [];
    for (const word of words) {
      word.runs.forEach((run, i) => {
        const last = runs.at(-1)?.run;
        const apart = i === 0 && !word.tight && last !== undefined;
        if (last && last.font === run.font && last.size === run.size && last.colour === run.colour) last.text += (apart ? " " : "") + run.text;
        else runs.push({ run: { ...run }, space: apart ? this.measure(last, " ") : 0 });
      });
    }
    let [w, said] = [0, ""];
    const placed = runs.map(({ run, space }) => {
      const at = w + space;
      w = at + this.measure(run);
      said += (space ? " " : "") + run.text;
      return { run, at };
    });
    const size = Math.max(...runs.map(({ run }) => run.size));
    return { runs: placed, words: said.replace(TIE, " "), w, h: Math.max(...runs.map(({ run }) => run.size * lineOf(run))), base: size * STANDS };
  }

  /** A filled shape, its corners round; `share`: how much of the colour, on white. */
  fill({ x, y, w, h }: Rect, colour: Ink, radius = 0, share = 1): void {
    this.shapes.push({ page: this.page, x, y, w, h });
    this.doc.fillOpacity(share).roundedRect(x, y, w, h, radius).fill(colour).fillOpacity(1);
  }

  outline({ x, y, w, h }: Rect, colour: Ink, radius = 0): void {
    this.shapes.push({ page: this.page, x, y, w, h });
    this.doc.roundedRect(x, y, w, h, radius).lineWidth(0.6).stroke(colour);
  }

  /** A hairline. */
  rule(x: number, y: number, w: number, colour: Ink = INK.border): void {
    this.doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.5).stroke(colour);
  }

  /** Points joined by a line, its corners round. */
  line(points: readonly Point[], colour: Ink, width: number): void {
    points.forEach(([x, y], i) => (i === 0 ? this.doc.moveTo(x, y) : this.doc.lineTo(x, y)));
    this.doc.lineWidth(width).lineJoin("round").lineCap("round").stroke(colour);
  }

  /** A dot; `ring`: a white edge that keeps it apart from the line it is on. */
  dot([x, y]: Point, radius: number, colour: Ink, ring = 0): void {
    if (ring) this.doc.circle(x, y, radius + ring).fill(INK.card);
    this.doc.circle(x, y, radius).fill(colour);
  }

  /** Squares in one drawing, without a seam between two that touch. */
  squares(corners: readonly Point[], size: number, colour: Ink): void {
    for (const [x, y] of corners) this.doc.rect(x, y, size, size);
    this.doc.fill(colour);
  }

  /** A PNG in the middle of its place, as large as it goes in. */
  picture(png: Buffer, { x, y, w, h }: Rect): void {
    this.shapes.push({ page: this.page, x, y, w, h });
    this.doc.image(png, x, y, { fit: [w, h], align: "center", valign: "center" });
  }

  link({ x, y, w, h }: Rect, url: string): void {
    this.doc.link(x, y, w, h, url);
  }
}

/** Letters that join each other are shaped as a whole; Urbanist's word by word, which pdfkit remembers. */
const features = (font: string) => (isUrbanist(font) ? {} : { features: [] });
