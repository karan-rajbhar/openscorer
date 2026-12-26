"use client";

/** Lines of the cards: titles on one line or two, and lines whose place is as wide as they are. */
import { cn } from "~/lib/utils";
import { Name } from "../letters";
import type { Forms } from "../../parts";
import { Numbers } from "../../shared";
import p from "./parts.module.css";

const formsOf = (forms: Forms): readonly string[] => (typeof forms === "string" ? [forms] : forms);

/** Capitals of the narrowest cut are this wide, of their size. */
const LETTER = 0.44;

/** In two lines as nearly alike as its words allow. */
export function halved(text: string): [string, string] | null {
  const words = text.split(" ");
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")] as [string, string]);
  const longer = ([a, b]: [string, string]) => Math.max(a.length, b.length);
  return cuts.length ? cuts.reduce((a, b) => (longer(b) < longer(a) ? b : a)) : null;
}

/** Whether a line of capitals has room at that size. */
export const hasRoom = (text: string, size: number, room: number) => text.length * LETTER * size <= room;

/** The longest form that has room, on one line at `min` or more, else on two of at least 24 px. */
function linesOf(forms: readonly string[], min: number, room: number): string[] {
  for (const [i, text] of forms.entries()) {
    if (hasRoom(text, min, room)) return forms.slice(i) as string[];
    const two = halved(text);
    if (two && two.every((line) => hasRoom(line, 24, room))) return two;
  }
  return [forms.at(-1) ?? ""];
}

/** Large letters on lacquer. What would be smaller than `min` in the `room` it has takes two lines. */
export function Title({ forms, max, min, room }: { forms: Forms; max: number; min: number; room: number }) {
  const texts = formsOf(forms);
  const lines = linesOf(texts, min, room);
  const two = lines.length === 2 && !texts.includes(lines[0]!);
  if (!two) return <Name forms={lines} max={max} min={min} lit className={p.title} />;
  return (
    <>
      {lines.map((line) => (
        <Name key={line} forms={line} max={Math.round(max * 0.63)} min={22} lit className={cn(p.title, p.half)} />
      ))}
    </>
  );
}

/** As wide as its first form, up to the `max-width` of its class. */
export function Grown({ forms, max, min, counts, lit, className }: { forms: Forms; max: number; min: number; counts?: boolean; lit?: boolean; className?: string }) {
  const [text = ""] = formsOf(forms);
  return (
    <span className={cn(p.grown, className)}>
      <Name forms={forms} max={max} min={min} counts={counts} lit={lit} />
      <span className={p.sizer} style={{ fontSize: max }} aria-hidden="true">
        {counts ? <Numbers text={text} /> : text}
      </span>
    </span>
  );
}
