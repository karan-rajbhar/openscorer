"use client";

/**
 * The look's materials, painted: pearl, navy lacquer in a steel rim, vivid
 * enamel, turned steel. Everything is painted once onto a canvas, in the
 * coordinates of the 1920x1080 picture, and moves as one picture from then on:
 * a bar alone is some five thousand shapes.
 */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { mix } from "../shared";
import { drawRose, foldInk, smooth, stopsOf } from "./rose";
import type { Theme } from "./theme";

export type Pen = CanvasRenderingContext2D;
/** Left, top, width, height, px of the picture. */
export type Place = readonly [number, number, number, number];
export type Paint<T> = (g: Pen, by: T) => void;

/** Paints `by` onto `canvas`, `place` being the part of the picture that is on it. */
export function paintOn<T>(canvas: HTMLCanvasElement, [x, y, width, height]: Place, paint: Paint<T>, by: T, scale = 1): void {
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const g = canvas.getContext("2d");
  if (!g) return;
  g.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  paint(g, by);
}

/** A painted picture at its place. It is painted anew only when what it is painted `by` changes. */
export function Art<T>({ at, paint, by, className, style }: { at: Place; paint: Paint<T>; by: T; className?: string; style?: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [left, top, width, height] = at;
  const key = JSON.stringify(by);
  useLayoutEffect(() => {
    // OBS shows one px for one px; a preview on a sharp screen gets two.
    if (canvas.current) paintOn(canvas.current, [left, top, width, height], paint, JSON.parse(key) as T, Math.min(2, window.devicePixelRatio || 1));
  }, [left, top, width, height, paint, key]);
  return <canvas ref={canvas} aria-hidden="true" className={className} style={{ position: "absolute", left, top, width, height, ...style }} />;
}

/** `alpha` (0 to 1) of a "#rrggbb". */
export const clear = (hex: string, alpha: number) => hex + Math.round(alpha * 255).toString(16).padStart(2, "0");

/** "#fff 0%, #000 100%" from one point to another. */
export function gradient(g: Pen, x0: number, y0: number, x1: number, y1: number, run: string): CanvasGradient {
  const fill = g.createLinearGradient(x0, y0, x1, y1);
  for (const { hue, at } of stopsOf(run)) fill.addColorStop(at, hue);
  return fill;
}

export function radial(g: Pen, x: number, y: number, radius: number, run: string): CanvasGradient {
  const fill = g.createRadialGradient(x, y, 0, x, y, radius);
  for (const { hue, at } of stopsOf(run)) fill.addColorStop(at, hue);
  return fill;
}

export function fill(g: Pen, shape: Path2D, paint: string | CanvasGradient, alpha = 1): void {
  g.globalAlpha = alpha;
  g.fillStyle = paint;
  g.fill(shape);
  g.globalAlpha = 1;
}

export function line(g: Pen, shape: Path2D, paint: string | CanvasGradient, width: number, alpha = 1): void {
  g.globalAlpha = alpha;
  g.strokeStyle = paint;
  g.lineWidth = width;
  g.stroke(shape);
  g.globalAlpha = 1;
}

export function within(g: Pen, shape: Path2D, draw: () => void): void {
  g.save();
  g.clip(shape);
  draw();
  g.restore();
}

/** Only the soft shadow of a shape: the shape itself is drawn far outside the picture. */
export function shadow(g: Pen, shape: Path2D, colour: string, blur: number, down = 0): void {
  const { a: scale } = g.getTransform();
  const far = 6000;
  g.save();
  g.shadowColor = colour;
  g.shadowBlur = blur * 2 * scale;
  g.shadowOffsetX = far * scale;
  g.shadowOffsetY = down * scale;
  g.translate(-far, 0);
  g.fill(shape);
  g.restore();
}

export function box(x: number, y: number, width: number, height: number): Path2D {
  const path = new Path2D();
  path.rect(x, y, width, height);
  return path;
}

export function disc(x: number, y: number, radius: number): Path2D {
  const path = new Path2D();
  path.arc(x, y, radius, 0, 2 * Math.PI);
  return path;
}

const PEARL = "#ffffff 0%, #fcfdff 12%, #f1f4fa 50%, #ebeff7 52%, #cfd7e9 100%";
const METAL = "#ffffff 0%, #c3cde4 40%, #f6f8fd 52%, #8793b8 100%";
/** The seam between the steel and what it holds. */
export const SEAM = "#03061f";
export const SHADE = "#04082a";

/** The signature shape: an arched upper edge like the front of a stage, sides that lean in towards the foot. `i`: how far inside the edge. */
export const archPath =
  (x: number, y: number, width: number, height: number, { sag = 14, left = 20, right = left }: { sag?: number; left?: number; right?: number } = {}) =>
  (i = 0): string => {
    const [a, b, t, d] = [x + i, x + width - i, y + i, y + height - i];
    return `M${a} ${t + sag}Q${(a + b) / 2} ${t - sag} ${b} ${t + sag}L${b - right} ${d}H${a + left}Z`;
  };
export const arched = (...shape: Parameters<typeof archPath>) => (i = 0) => new Path2D(archPath(...shape)(i));

/** White enamel with a bright upper edge, as a stretch of the ribbon. */
export const pearl = (g: Pen, y: number, height: number) => gradient(g, 0, y, 0, y + height, PEARL);
export const metal = (g: Pen, y: number, height: number) => gradient(g, 0, y, 0, y + height, METAL);

/** The rose as one feels it in a material, not as one sees it: tone on tone. */
export function relief(g: Pen, [x, y, width, height]: Place, { at, radius, petals, alpha, lit, shade }: { at: readonly [number, number]; radius: number; petals: number; alpha: number; lit: string; shade: string }): void {
  const ink = foldInk(lit, shade);
  drawRose(g, { x: at[0], y: at[1], petals, radius, from: 1, box: [x, y, x + width, y + height], paint: () => ({ ink, alpha }) });
}

/** Navy lacquer in a steel rim. `inner` is painted on it, inside the rim. */
export function lacquer(g: Pen, edge: (i?: number) => Path2D, [x, y, width, height]: Place, c: Theme, inner?: () => void): void {
  shadow(g, edge(-1), clear(SHADE, 0.6), 12, 10);
  fill(g, edge(-1), c.ink, 0.8);
  fill(g, edge(), metal(g, y, height));
  fill(g, edge(3), SEAM);
  fill(g, edge(4), gradient(g, 0, y, 0, y + height, `${c.lacquer1} 0%, ${c.lacquer2} 34%, ${c.lacquer3} 100%`));
  within(g, edge(4), () => {
    glow(g, [x, y - 8, width, height * 0.8], c);
    relief(g, [x, y, width, height], { at: [x + width / 2, y + height * 2.2], radius: Math.max(width * 0.72, 500), petals: 52, alpha: 0.1, lit: c.fold1, shade: c.fold2 });
    inner?.();
    line(g, edge(4.8), rimLight(g, y, height), 1.6);
  });
}

/** Light that falls on lacquer from above. */
export function glow(g: Pen, [x, y, width, height]: Place, c: Theme): void {
  g.save();
  g.beginPath();
  g.rect(x, y, width, height);
  g.clip();
  g.translate(x + width / 2, y);
  g.scale(width / 2, height * 0.9);
  g.fillStyle = radial(g, 0, 0, 1, `${clear(c.glow, 0.75)} 0%, ${clear(c.glow, 0)} 100%`);
  g.fillRect(-1, 0, 2, 1.2);
  g.restore();
}

/** The bright line inside a rim, strongest at the top. */
export const rimLight = (g: Pen, y: number, height: number) => gradient(g, 0, y, 0, y + height, "#cfdafff2 0%, #8ea6ff59 30%, #8ea6ff1f 100%");

/** Vivid enamel: what matters now. `bright`: where along it the light stands. */
export function enamel(g: Pen, [x, y, width, height]: Place, c: Theme, bright = 0.42): void {
  const place = box(x, y, width, height);
  fill(g, place, gradient(g, x, 0, x + width, 0, `${c.vivid1} 0%, ${c.vivid2} ${bright * 100}%, ${c.vivid1} 100%`));
  within(g, place, () => relief(g, [x, y, width, height], { at: [x + width / 2, y + 420], radius: Math.max(900, width * 0.8), petals: 64, alpha: 0.12, lit: c.fold3, shade: c.fold4 }));
  fill(g, box(x, y, width, height / 2), gradient(g, 0, y, 0, y + height / 2, "#ffffff57 0%, #ffffff00 100%"), 0.4);
  fill(g, box(x, y, width, 1.5), "#ffffff", 0.65);
  fill(g, box(x, y + height - 1.5, width, 1.5), "#12063f", 0.6);
}

/** Turned steel: light from above, with the small bright flashes a lathe leaves. */
export function steel(g: Pen, x: number, y: number, outer: number, inner: number): void {
  const wedges = 90;
  for (let i = 0; i < wedges; i++) {
    const [a, b] = [(i / wedges) * 2 * Math.PI, ((i + 1) / wedges) * 2 * Math.PI];
    const at = (a + b) / 2;
    const flash = (where: number, width: number) => Math.exp(-((((at - where + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) ** 2) / width);
    const light = 0.4 + 0.36 * (-Math.sin(at) * 0.9 - Math.cos(at) * 0.43) + 0.42 * flash(-2.2, 0.09) + 0.34 * flash(0.75, 0.05) + 0.2 * flash(-0.6, 0.03) - 0.16 * flash(-1.35, 0.05) - 0.12 * flash(2.4, 0.1);
    g.fillStyle = mix("#5f6c9c", "#ffffff", Math.min(1, Math.max(0, light)));
    g.beginPath();
    g.arc(x, y, outer, a - 0.006, b + 0.006);
    g.arc(x, y, inner, b + 0.006, a - 0.006, true);
    g.fill();
  }
}

/** Rings that leave the middle at one steady angle, so that petals grow as they fly out. */
export const spiral = (first: number, petals: number, degrees: number) => (ring: number) => first * Math.exp((ring * Math.PI) / petals / Math.tan((degrees * Math.PI) / 180));

/** The relief in the ribbon: strongest near the middle, nothing where names stand. */
export function silk(g: Pen, [x, y, width, height]: Place, at: readonly [number, number], first: number, c: Theme, alpha: (away: number) => number): void {
  const ink = foldInk("#ffffff", c.silk);
  drawRose(g, {
    x: at[0],
    y: at[1],
    petals: 40,
    radius: spiral(first, 40, 36),
    to: 44,
    box: [x, y, x + width, y + height],
    paint: (petal) => {
      const a = alpha(Math.abs(petal.x - at[0]));
      return a > 0.01 ? { ink, alpha: a } : null;
    },
  });
}

export { smooth };
