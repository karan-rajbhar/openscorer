"use client";

/**
 * Lines of lettering. The typeface has a width of its own to set, so where a
 * name is too long its letters get narrower first (nothing is squashed), then
 * the shorter form takes its place, and only then do they get smaller.
 */

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { Forms } from "../parts";
import { Fit } from "../shared";
import css from "./gold.module.css";

const NARROW = 66;

/** Measures now, before it is painted, and again when the place or the typeface changes. */
function useMeasured(measure: () => void, box: React.RefObject<HTMLElement | null>, key: unknown) {
  const latest = useRef(measure);
  useLayoutEffect(() => {
    latest.current = measure;
  });
  useLayoutEffect(() => {
    const now = () => latest.current();
    now();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(now);
    if (box.current) watcher?.observe(box.current);
    document.fonts?.addEventListener?.("loadingdone", now);
    return () => {
      watcher?.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", now);
    };
  }, [box, key]);
}

interface NameProps {
  forms: Forms;
  max: number;
  min: number;
  /** The width of the letters where there is room, in percent. */
  wide?: number;
  /** Rather smaller than shorter: beside their crest a side's code says nothing new. */
  whole?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Draws the form that fits, where its words differ: no wider than its plain letters. */
  children?: (text: string) => ReactNode;
}

/** What somebody typed, on one line. */
export function Name({ forms, max, min, wide = 82, whole, className, style, children }: NameProps) {
  const texts = typeof forms === "string" ? [forms] : forms;
  const key = texts.join("\n");
  const box = useRef<HTMLSpanElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const [set, setSet] = useState({ form: 0, stretch: wide });
  useMeasured(
    () => {
      const room = box.current?.clientWidth;
      const probe = ruler.current;
      if (!room || !probe) return;
      const widthOf = (text: string, stretch: number) => {
        probe.textContent = text;
        probe.style.fontStretch = `${stretch}%`;
        return probe.offsetWidth + 1;
      };
      let next = { form: 0, stretch: NARROW };
      for (const [form, text] of (whole ? texts.slice(0, 1) : texts).entries()) {
        const least = widthOf(text, NARROW);
        if (least > room) continue;
        const most = widthOf(text, wide);
        next = { form, stretch: most <= room ? wide : Math.floor(NARROW + ((wide - NARROW) * (room - least)) / (most - least)) };
        break;
      }
      probe.textContent = "";
      setSet((now) => (now.form === next.form && now.stretch === next.stretch ? now : next));
    },
    box,
    `${key}|${max}|${wide}`,
  );
  return (
    <span ref={box} className={cn(css.name, className)} style={style}>
      <span ref={ruler} aria-hidden="true" className={css.ruler} style={{ fontSize: max }} />
      <Fit key={`${set.form}-${set.stretch}`} forms={texts.slice(set.form)} max={max} min={min} style={{ fontStretch: `${set.stretch}%` }}>
        {children && ((form) => children(texts[set.form + form]!))}
      </Fit>
    </span>
  );
}

/** Words and figures on one line, their sizes in em: narrower, then smaller, until they have room. */
export function Squeeze({ max, min, wide = 86, className, children }: { max: number; min: number; wide?: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  useMeasured(
    () => {
      const room = box.current?.clientWidth;
      const it = line.current;
      if (!room || !it) return;
      const widthAt = (stretch: number, size: number) => {
        it.style.fontStretch = `${stretch}%`;
        it.style.fontSize = `${size}px`;
        return it.offsetWidth;
      };
      const most = widthAt(wide, max);
      if (most <= room) return;
      const least = widthAt(NARROW, max);
      if (least > room) widthAt(NARROW, Math.max(min, (max * room) / least));
      else widthAt(Math.floor(NARROW + ((wide - NARROW) * (room - least)) / (most - least)), max);
    },
    box,
    children,
  );
  return (
    <span ref={box} className={cn(css.squeeze, className)}>
      <span ref={line} style={{ fontStretch: `${wide}%`, fontSize: max }}>
        {children}
      </span>
    </span>
  );
}

/** A name in two lines, cut at the space nearest its middle; one word stays one. */
export function inTwo(name: string): string[] {
  const at = [...name.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
  return at === undefined ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/** A large figure with light on it: its face, and under it its shadow. */
export const Shine = ({ children, className }: { children: string | number; className?: string }) => (
  <span className={cn(css.shine, className)} data-text={children}>
    <span data-clip-text="">{children}</span>
  </span>
);

/** A line hung on its baseline `y`, whatever the letters' own measures are: from `x`, up to `x` (`end`) or around it; `w`: no wider than that. Letters over 110 px need more room over it (`high`). */
export function At({ x, y, w, high = 100, to = "start", className, children }: { x: number; y: number; w?: number; high?: number; to?: "start" | "end" | "middle"; className?: string; children: ReactNode }) {
  const width = w ?? 900;
  const left = to === "start" ? x : to === "end" ? x - width : x - width / 2;
  return (
    <div className={cn(css.at, className)} style={{ left, top: y - high, width, "--high": `${high}px`, justifyContent: to === "start" ? "flex-start" : to === "end" ? "flex-end" : "center" } as CSSProperties}>
      {children}
    </div>
  );
}
