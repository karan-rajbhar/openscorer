"use client";

/** Letters on their lines: every one stands on a line to the px, whatever its size. */

import { useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MotionPreferenceContext } from "../motion";
import styles from "./electric.module.css";
import { at } from "./material";

/** The box of a graphic: its letters, and a stillness where a preview asks for one. */
export function Letters({ className, style, children, ...more }: { className?: string; style?: CSSProperties; children: ReactNode; "aria-label": string; "data-in"?: boolean }) {
  const { respectReducedMotion } = useContext(MotionPreferenceContext);
  return (
    <section {...more} data-calm={respectReducedMotion || undefined} className={cn(styles.look, className)} style={style}>
      {children}
    </section>
  );
}

/**
 * Figures that change in their place: each has a cell of its own, so that no
 * other moves with it, and only the one that is new rolls in. (The family's
 * own figures of one width have a slashed nought and another 1.) Read as a
 * whole they stand there too, unseen.
 */
export function Figures({ children }: { children: string | number }) {
  const all = String(children);
  return (
    <>
      <span className="sr-only">{all}</span>
      <span aria-hidden="true">
        {[...all].map((letter, i) => (
          <i key={`${all.length - i}${letter}`} className={styles.digit} data-digit={/\d/.test(letter) || undefined}>
            {letter === " " ? "\u00a0" : letter}
          </i>
        ))}
      </span>
    </>
  );
}

/** A sentence whose figures are the look's own: the 18 of "by 18 runs" leans, the 20 of a T20 is part of a word. */
export const Words = ({ text }: { text: string }) =>
  text.split(/(^|\s)(\(?\d[\d./-]*\)?)(?=\s|$)/).map((part, i) =>
    i % 3 === 2 ? (
      <b key={i} className={styles.num}>
        {part}
      </b>
    ) : (
      part
    ),
  );

/**
 * What stands on the line `y`: it begins at `x`, has its middle there or its
 * end. (Its box begins 100 px over the line, where a strut holds it.)
 */
export function On({ x, y, from = "start", width, className, style, children }: { x: number; y: number; from?: "start" | "center" | "end"; width?: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  const back = from === "start" ? 0 : from === "end" ? 1 : 0.5;
  return (
    <span
      className={cn(styles.on, className)}
      style={{ top: y - 100, left: x - (width ?? 0) * back, width, justifyContent: from, transform: width === undefined && back ? `translateX(-${back * 100}%)` : undefined, ...style }}
    >
      {children}
    </span>
  );
}

/** Where words break so that the longest row is as short as it can be: how many stand in each of `count` rows. */
export function balanced(words: readonly number[], space: number, count: number): { rows: number[]; widest: number } {
  if (count <= 1) return { rows: [words.length], widest: words.reduce((a, b) => a + b, 0) + space * Math.max(0, words.length - 1) };
  let best = { rows: [words.length], widest: Infinity };
  for (let first = 1; first <= words.length - count + 1; first++) {
    const top = balanced(words.slice(0, first), space, 1).widest;
    if (top >= best.widest) break;
    const rest = balanced(words.slice(first), space, count - 1);
    const widest = Math.max(top, rest.widest);
    if (widest < best.widest) best = { rows: [first, ...rest.rows], widest };
  }
  return best;
}

/**
 * Words in a cell that leans: in one row or in a few, as large as they can
 * be, each row at its own place on the lean, from its left edge or in its
 * middle. A text that is too long for it has a shorter form.
 */
export function Rows({ forms, width, height, max, min, most = 3, mid = height / 2, left = false, className }: { forms: readonly string[]; width: number; height: number; max: number; min: number; most?: number; mid?: number; left?: boolean; className?: string }) {
  const probe = useRef<HTMLSpanElement>(null);
  const key = forms.join("\n");
  const [set, setSet] = useState<{ rows: string[]; size: number }>({ rows: [forms[0] ?? ""], size: max });
  useLayoutEffect(() => {
    const measure = () => {
      const ruler = probe.current;
      if (!ruler) return;
      const wide = (text: string) => {
        ruler.textContent = text;
        return ruler.offsetWidth;
      };
      const space = wide("a a") - wide("aa");
      const all = key.split("\n").map((form) => {
        const words = form.split(" ");
        const widths = words.map(wide);
        const tries = Array.from({ length: Math.min(most, words.length) }, (_, i) => {
          const { rows, widest } = balanced(widths, space, i + 1);
          return { words, rows, size: Math.floor(Math.min(max, (max * width) / Math.max(1, widest), height / ((i + 1) * 1.12))) };
        });
        return tries.reduce((a, b) => (b.size > a.size ? b : a));
      });
      ruler.textContent = "";
      const { words, rows, size } = all.find((t) => t.size >= min) ?? all.at(-1)!;
      let from = 0;
      const next = { rows: rows.map((n) => words.slice(from, (from += n)).join(" ")), size: Math.max(min, size) };
      setSet((now) => (now.size === next.size && now.rows.join("\n") === next.rows.join("\n") ? now : next));
    };
    measure();
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => document.fonts?.removeEventListener?.("loadingdone", measure);
  }, [key, width, height, max, min, most]);
  const line = set.size * 1.12;
  const top = (height - line * set.rows.length) / 2;
  return (
    <span className={cn(styles.rows, className)} style={{ width, height, fontSize: set.size, lineHeight: `${line}px`, textAlign: left ? "left" : "center" }}>
      {set.rows.map((row, i) => (
        <span key={i} style={{ top: top + line * i, left: at(0, top + line * (i + 0.5), mid) }}>
          <Words text={row} />
        </span>
      ))}
      <span ref={probe} aria-hidden="true" className={styles.probe} style={{ fontSize: max }} />
    </span>
  );
}
