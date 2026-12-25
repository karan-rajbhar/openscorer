"use client";

/** The look's letters: lines that fit their place, and figures. */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { Forms } from "../parts";
import { fitOf, Numbers } from "../shared";
import s from "./stage.module.css";

/** Percent. A line that is too long for its place first gets narrower letters. */
const WIDE = 86;
const NARROW = 75;

/**
 * `Fit` for a typeface with a width: what does not fit gets narrower letters,
 * then smaller ones down to `min`, then its next form. `counts`: its figures
 * are larger than its words. `lit`: large letters on lacquer, as {@link Lit}.
 * `like`: a text that has to fit as well, so that two names facing each other
 * have the same letters.
 */
export function Name({ forms, max, min, counts = false, lit = false, like = "", className, style }: { forms: Forms; max: number; min: number; counts?: boolean; lit?: boolean; like?: string; className?: string; style?: CSSProperties }) {
  const texts = typeof forms === "string" ? [forms] : forms;
  const key = texts.join("\n");
  const place = useRef<HTMLSpanElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ form: 0, size: max, width: WIDE });

  // Before the first paint, and again when the place or the fonts change.
  useLayoutEffect(() => {
    const measure = () => {
      const [room, rule] = [place.current?.clientWidth, ruler.current];
      if (!room || !rule) return;
      const wide = (text: string, width: number): number => {
        const other = like && text !== like ? wide(like, width) : 0;
        rule.style.fontStretch = `${width}%`;
        rule.replaceChildren(...text.split(counts ? /(\d+)/ : /$^/).map((part, i) => (i % 2 ? Object.assign(document.createElement("b"), { textContent: part }) : part)));
        // A line may be a part of a pixel longer than it says.
        return Math.max(other, rule.offsetWidth + 1);
      };
      const all = key.split("\n");
      const narrow = all.map((text) => wide(text, NARROW));
      const { form, size } = fitOf(narrow, room, max, min);
      const [least, most] = [narrow[form]!, wide(all[form]!, WIDE)];
      rule.replaceChildren();
      const width = size < max ? NARROW : most <= room ? WIDE : NARROW + Math.floor(((room - least) / (most - least)) * (WIDE - NARROW));
      setFit((now) => (now.form === form && now.size === size && now.width === width ? now : { form, size, width }));
    };
    measure();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (place.current) watcher?.observe(place.current);
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      watcher?.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [key, max, min, counts, like]);

  const text = texts[Math.min(fit.form, texts.length - 1)] ?? "";
  return (
    <span ref={place} className={cn(s.name, counts && s.counts, className)} style={style}>
      <span className={cn(s.fitted, lit && s.lit)} data-text={lit ? text : undefined} style={{ fontSize: fit.size, fontStretch: `${fit.width}%` }}>
        {counts ? <Numbers text={text} /> : lit ? <span>{text}</span> : text}
      </span>
      <span ref={ruler} aria-hidden="true" className={s.ruler} style={{ fontSize: max }} />
    </span>
  );
}

/** A name's place that is as wide as the name, up to the `max-width` of its class: what comes after it stands close to it. */
export const Snug = ({ forms, max, min, className }: { forms: readonly string[]; max: number; min: number; className?: string }) => (
  <span className={cn(s.snug, className)}>
    <Name forms={forms} max={max} min={min} />
    <span className={s.sizer} style={{ fontSize: max }} aria-hidden="true">
      {forms[0]}
    </span>
  </span>
);

/** Figures of one width, with the plain zero: among those the typeface has only one with a stroke through it, and the plain one is as wide. */
export function Digits({ children, className }: { children: string | number; className?: string }) {
  const text = String(children);
  if (!text.includes("0")) return <span className={cn(s.digits, className)}>{text}</span>;
  return (
    <span className={cn(s.digits, className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(/(0+\.?)/).map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part))}
      </span>
    </span>
  );
}

/** Large letters on lacquer, lit from above. Their shadow is a second copy under them (a filter would be worked out anew with every run). */
export const Lit = ({ children, className }: { children: string; className?: string }) => (
  <span className={cn(s.lit, className)} data-text={children}>
    <span>{children}</span>
  </span>
);
