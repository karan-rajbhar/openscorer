"use client";

/**
 * What the cards and lower thirds lie on: pearl, lacquer and enamel as in the
 * bar, painted once and as large as what stands on them.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "~/lib/utils";
import { Art, arched, box, clear, enamel, fill, glow, gradient, lacquer, line, metal, relief, SHADE, shadow, within, type Paint, type Pen } from "../paint";
import { drawRose, runInk, smooth, type Petal } from "../rose";
import type { Theme } from "../theme";
import p from "./parts.module.css";

export interface Size {
  width: number;
  height: number;
}

/** Paints the whole of the box it lies in, and `out` px round it for what is thrown beyond. */
export function Under<T extends object>({ paint, by, out = 0, className }: { paint: Paint<T & Size>; by: T; out?: number; className?: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const [[width, height], setSize] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = place.current;
    if (!el) return;
    const measure = () => setSize((now) => (now[0] === el.offsetWidth && now[1] === el.offsetHeight ? now : [el.offsetWidth, el.offsetHeight]));
    measure();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watcher?.observe(el);
    return () => watcher?.disconnect();
  }, []);
  return (
    <span ref={place} aria-hidden="true" className={cn(p.under, className)}>
      {!!width && !!height && <Art at={[-out, -out, width + 2 * out, height + 2 * out]} paint={paint} by={{ ...by, width, height }} />}
    </span>
  );
}

const SHEET = "#ffffff 0%, #f4f6fb 50%, #dfe5f1 100%";

/** A card under its head: pearl in a steel edge, `foot` px of lacquer at its end. */
export function paintSheet(g: Pen, { width, height, foot, c }: Size & { foot: number; c: Theme }): void {
  const end = height - foot;
  shadow(g, box(-8, -40, width + 16, height + 50), clear(c.night3, 0.8), 22, 8);
  fill(g, box(-3, 0, width + 6, height + 3), metal(g, 0, height));
  fill(g, box(0, 0, width, end), gradient(g, 0, 0, 0, end, SHEET));
  within(g, box(0, 0, width, end), () => relief(g, [0, 0, width, end], { at: [width + 24, -100], radius: 1900, petals: 44, alpha: 0.2, lit: "#ffffff", shade: c.silk }));
  // The head throws its shadow on it.
  fill(g, box(0, 0, width, 30), gradient(g, 0, 0, 0, 30, `${clear(SHADE, 0.34)} 0%, ${clear(SHADE, 0)} 100%`));
  const all = box(0, end, width, foot);
  fill(g, all, gradient(g, 0, end, 0, height, `${c.lacquer1} 0%, ${c.lacquer2} 34%, ${c.lacquer3} 100%`));
  if (foot > 20) {
    within(g, all, () => {
      glow(g, [0, end, width, foot], c);
      relief(g, [0, end, width, foot], { at: [width / 2, end + 400], radius: 1100, petals: 60, alpha: 0.1, lit: c.fold1, shade: c.fold2 });
    });
    fill(g, box(0, end, width, 1.5), c.fold1, 0.8);
  }
}

/** A plate of lacquer in a steel rim: the head of a card. */
export const paintHead = (g: Pen, { width, height, c }: Size & { c: Theme }): void => lacquer(g, arched(0, 0, width, height, { sag: 15, left: 22 }), [0, 0, width, height], c);

/** Vivid enamel across a row. `wraps`: it is folded round the edges of the card, this far out. */
export function paintBand(g: Pen, { width, height, wraps, c }: Size & { wraps: number; c: Theme }): void {
  if (wraps) for (const [x, to] of [[0, wraps], [width, width - wraps]] as const) fill(g, new Path2D(`M${x} ${height - 1}H${to}V${height + 9}Z`), c.fold4);
  shadow(g, box(0, 2, width, height), clear(SHADE, 0.45), 3);
  enamel(g, [0, 0, width, height], c);
}

/** The same in lacquer, for the best of them where the enamel is another's. */
export function paintLacquerBand(g: Pen, { width, height, wraps, c }: Size & { wraps: number; c: Theme }): void {
  if (wraps) for (const [x, to] of [[0, wraps], [width, width - wraps]] as const) fill(g, new Path2D(`M${x} ${height - 1}H${to}V${height + 9}Z`), c.fold2);
  shadow(g, box(0, 2, width, height), clear(SHADE, 0.45), 3);
  fill(g, box(0, 0, width, height), gradient(g, 0, 0, 0, height, `${c.lacquer1} 0%, ${c.lacquer2} 40%, ${c.lacquer3} 100%`));
  within(g, box(0, 0, width, height), () => relief(g, [0, 0, width, height], { at: [width / 2, 420], radius: 1100, petals: 64, alpha: 0.12, lit: c.fold1, shade: c.fold2 }));
  fill(g, box(0, 0, width, 1.5), c.fold1, 0.8);
}

/** The small stage in a card's foot, with what matters most on it. */
export function paintPlate(g: Pen, { width, height, c }: Size & { c: Theme }): void {
  const edge = arched(0, 0, width, height, { sag: 4, left: 14 });
  shadow(g, edge(0), clear(SHADE, 0.6), 5, 4);
  within(g, edge(0), () => enamel(g, [0, -4, width, height + 8], c, 0.5));
  line(g, edge(0.8), "#ffffff", 1.6, 0.6);
}

interface BloomBy {
  radius: number;
  petals: number;
  /** Px from its middle: where the first petals to be seen stand, where they begin to come loose, where the last ones are. */
  seen?: number;
  loose: number;
  to: number;
  fly: number;
  lit: string;
  shade: string;
  keep?: (petal: Petal) => boolean;
}

/** The rose in bloom behind something: closed near its middle, further out its petals come loose. Its middle is the origin. */
export function paintBloom(g: Pen, { radius, petals, seen = 0, loose, to, fly, lit, shade, keep }: BloomBy): void {
  const ink = runInk(lit, shade);
  drawRose(g, {
    x: 0,
    y: 0,
    petals,
    radius,
    edge: { width: 1.2, alpha: 0.7 },
    veins: 3,
    paint: (petal) => {
      const { far, chance } = petal;
      const off = smooth(loose, to, far);
      if (far > to || (keep && !keep(petal)) || (off > 0.3 && chance(3) < (off - 0.3) * 0.85)) return null;
      return { ink, at: Math.min(1, 0.08 + (0.92 * Math.max(0, far - seen)) / (to - seen)), more: 0.1 };
    },
    loose: ({ far, angle, chance }) => {
      const off = smooth(loose, to, far);
      const out = off * fly * (0.7 + 0.6 * chance(1));
      return { size: 1 - off * 0.55, x: Math.cos(angle) * out, y: Math.sin(angle) * out, turn: off * (chance(2) - 0.5) * 0.5 };
    },
  });
  // The shadow of all of them together, on the picture behind.
  const { a: scale } = g.getTransform();
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "destination-over";
  g.shadowColor = clear(SHADE, 0.45);
  g.shadowBlur = 16 * scale;
  g.shadowOffsetY = 4 * scale;
  g.drawImage(g.canvas, 0, 0);
  g.restore();
}
