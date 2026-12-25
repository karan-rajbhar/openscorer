"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { Forms } from "../parts";

/**
 * The shared `Fit` for a family that has narrow letters too: a line that is
 * too long gets narrower letters first, then smaller ones, then its next
 * form. Only the last form is ever cut.
 */
export function Narrow({
  forms,
  size,
  least = size * 0.86,
  wide = 92,
  narrow = 78,
  hug,
  className,
  style,
  children: draw = (text) => text,
}: {
  forms: Forms;
  /** Of the letters, px, and the smallest they may get. */
  size: number;
  least?: number;
  /** How wide they are, %: this family has them from 75 to 125. */
  wide?: number;
  narrow?: number;
  /** It is as wide as its letters, and so wide at the most (else as its place is). */
  hug?: number;
  className?: string;
  style?: CSSProperties;
  /** Draws a form where it is more than its letters: its numbers larger. */
  children?: (text: string) => ReactNode;
}) {
  const texts = typeof forms === "string" ? [forms] : forms;
  const key = texts.join("\n");
  const box = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ form: 0, size, stretch: wide });

  useLayoutEffect(() => {
    const pick = (ruler: HTMLElement, room: number) => {
      const all = [...ruler.children] as HTMLElement[];
      for (const [form, line] of all.entries()) {
        for (let stretch = wide; stretch >= narrow; stretch -= 3) {
          ruler.style.fontStretch = `${stretch}%`;
          // Its width is a rounded one: half a pixel too much cuts the last letter.
          if (line.offsetWidth < room) return { form, size, stretch };
        }
        ruler.style.fontStretch = `${narrow}%`;
        // They do not shrink quite evenly.
        const smaller = Math.floor((size * room * 0.99 * 2) / line.offsetWidth) / 2;
        if (smaller >= least) return { form, size: smaller, stretch: narrow };
      }
      return { form: all.length - 1, size: least, stretch: narrow };
    };
    const measure = () => {
      const room = hug ?? box.current?.clientWidth;
      if (!room || !probe.current) return;
      const next = pick(probe.current, room);
      setFit((now) => (now.form === next.form && now.size === next.size && now.stretch === next.stretch ? now : next));
    };
    measure();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (box.current) watcher?.observe(box.current);
    document.fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      watcher?.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [key, size, least, wide, narrow, hug]);

  return (
    <span ref={box} className={cn("relative block min-w-0 overflow-x-clip", className)} style={{ ...style, maxWidth: hug }}>
      {/* Cut at its sides only: Tamil and Hindi signs reach over and under a tight line. Measured in whole pixels: it ends in dots only at its smallest, else half a pixel would cost the last letter. */}
      <span className={cn("block overflow-x-clip whitespace-nowrap", fit.size <= least && "text-ellipsis")} style={{ fontSize: fit.size, fontStretch: `${fit.stretch}%` }}>
        {draw(texts[fit.form] ?? texts[0] ?? "")}
      </span>
      <span ref={probe} aria-hidden="true" className="invisible absolute left-0 top-0 whitespace-nowrap" style={{ fontSize: size }}>
        {texts.map((text) => (
          <span key={text} className="absolute left-0 top-0">
            {draw(text)}
          </span>
        ))}
      </span>
    </span>
  );
}
