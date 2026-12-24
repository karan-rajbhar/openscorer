import type { Pdf } from "~/lib/pdf/flow";
import { PAGE, type Piece, type Rect } from "~/lib/pdf/paper";

/** What stands in one place, its lines one after the other, in the order it was drawn: a row of a table cell by cell. */
export function texts(pieces: readonly Piece[]): string[] {
  const rooms = new Map<Rect, string[]>();
  for (const p of pieces) rooms.set(p.room, [...(rooms.get(p.room) ?? []), p.words]);
  return [...rooms.values()].map((lines) => lines.join(" "));
}

/** The same without its spaces: where a line ends does not matter. */
export const close = (text: string) => text.replace(/\s/g, "");

const cover = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
const isOut = (r: Rect) => r.x < PAGE.edge - 0.1 || r.x + r.w > PAGE.w - PAGE.edge + 0.1 || r.y < PAGE.edge - 1 || r.y + r.h > PAGE.h - PAGE.edge + 0.1;

/** How far down a page something is. */
const foot = ({ pieces }: Pdf, page: number) => Math.max(0, ...pieces.filter((p) => p.page === page).map((p) => p.y + p.h));

/** What nobody should find on a page of any report. */
export function faultsOf(pdf: Pdf): string[] {
  const { pieces, shapes, pages } = pdf;
  const found = (what: string, all: readonly Piece[]) => all.map((p) => `page ${p.page}, ${what}: ${p.words}`);
  return [
    ...found("over the edge", pieces.filter(isOut)),
    ...shapes.filter(isOut).map((s) => `page ${s.page}, a shape over the edge at ${s.x}, ${s.y}`),
    ...found("out of its place", pieces.filter((p) => p.x < p.room.x - 0.1 || p.x + p.w > p.room.x + p.room.w + 0.1)),
    ...pieces.flatMap((a, i) => found(`on "${a.words}"`, pieces.slice(i + 1).filter((b) => a.page === b.page && cover(a, b)))),
    ...found("too small to read", pieces.filter((p) => p.size < 6.5)),
    ...found("cut, or not there", pieces.filter((p) => /…|undefined|null|NaN|\[object|Infinity/.test(p.words))),
    ...Array.from({ length: pages - 1 }, (_, i) => i + 1).filter((page) => foot(pdf, page) < PAGE.h * 0.55).map((page) => `page ${page} is nearly half empty`),
  ];
}
