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
  letters = false,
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
  /** There are letters in it: painted again when their font has come. */
  letters?: boolean;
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
    // Kept by the computer itself: in eight hours a graphics card may start anew, and what only it had would be gone.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const draw = () => {
      canvas.width = Math.ceil(w * sharp);
      canvas.height = Math.ceil(h * sharp);
      ctx.setTransform(sharp, 0, 0, sharp, -left * sharp, -top * sharp);
      paint(ctx, JSON.parse(data) as T);
    };
    draw();
    if (!letters) return;
    document.fonts.addEventListener("loadingdone", draw);
    return () => document.fonts.removeEventListener("loadingdone", draw);
  }, [left, top, w, h, paint, data, letters]);
  return <canvas ref={ref} aria-hidden="true" className={className} style={{ position: "absolute", left, top, width: w, height: h, maxWidth: "none", ...style }} />;
}
