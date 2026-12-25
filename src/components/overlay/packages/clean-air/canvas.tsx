"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Ctx } from "./paint";

/**
 * A picture painted once: when it comes, and when what it is painted from
 * changes. It stands at `x`, `y` of its parent, and the painter counts from
 * where that begins. `paint` is a function outside of components, `from` goes
 * over to it as plain data. `pad`: how far shadows reach out.
 */
export function Painted<T>({
  x = 0,
  y = 0,
  width,
  height,
  pad = 0,
  paint,
  from,
  className,
  style,
}: {
  x?: number;
  y?: number;
  width: number;
  height: number;
  pad?: number;
  paint: (ctx: Ctx, from: T) => void;
  from: T;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = JSON.stringify(from);
  const [left, top, w, h] = [x - pad, y - pad, width + 2 * pad, height + 2 * pad];
  useLayoutEffect(() => {
    const canvas = ref.current;
    // The tests have no canvas.
    if (!canvas || typeof CanvasRenderingContext2D === "undefined") return;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.ceil(w * sharp);
    canvas.height = Math.ceil(h * sharp);
    // Kept by the computer itself: in eight hours a graphics card may start anew, and what only it had would be gone.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(sharp, 0, 0, sharp, -left * sharp, -top * sharp);
    paint(ctx, JSON.parse(data) as T);
  }, [left, top, w, h, paint, data]);
  return <canvas ref={ref} aria-hidden="true" className={className} style={{ position: "absolute", left, top, width: w, height: h, maxWidth: "none", ...style }} />;
}
