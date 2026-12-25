/**
 * The pattern of World Stage: a rose of folded petals. Circles of one size all
 * run through one point; the fields between them are the petals. Each is
 * folded along its middle, one half in the light and one in the shade.
 *
 * A bar has some thousand halves and a SIX many more: too many to stand on the
 * page as elements beside a video. They are drawn once, onto a canvas, in the
 * colours of the day, and from then on only the whole picture moves.
 */
import { mix } from "../shared";

/** The light comes from above, a little from the left. */
const LIGHT = [-0.42, -0.91] as const;

/** One petal, before it is drawn. */
export interface Petal {
  /** Its ring, counted from the middle, and its place in it. */
  ring: number;
  place: number;
  /** From the middle: its angle and how far out it is. */
  angle: number;
  far: number;
  x: number;
  y: number;
  /** 0 to 1, by no rule and the same each time it is drawn. */
  chance: (n: number) => number;
}

/** A colour by `at` (0 to 1: the place on a run of hues) and by how much light falls on it (0 to 1). */
export type Ink = (at: number, light: number) => string;

const STEPS = 48;

/** 0 to 1, by no rule and the same each time. */
export function chance(a: number, b: number, n: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** An ink remembers its colours: a rose asks for some hundred of them some thousand times. */
function remembered(ink: Ink): Ink {
  const known = new Map<number, string>();
  return (at, light) => {
    const a = Math.round(Math.min(1, Math.max(0, at)) * STEPS);
    const l = Math.round(light * STEPS);
    const key = a * 100 + l;
    let colour = known.get(key);
    if (!colour) known.set(key, (colour = ink(a / STEPS, l / STEPS)));
    return colour;
  };
}

/** "#ffd9a6 0%, #ffa468 14%": where each hue of a run stands on it. */
export const stopsOf = (run: string) => run.split(",").map((stop) => stop.trim().split(" ")).map(([hue, at]) => ({ hue: hue!, at: parseFloat(at!) / 100 }));

/** The hue of a run at a place on it; two hues at one place are a step. */
export function along(run: string): (at: number) => string {
  const stops = stopsOf(run);
  return (at) => {
    const next = stops.findIndex((stop) => stop.at >= at);
    if (next < 1) return stops[next < 0 ? stops.length - 1 : 0]!.hue;
    const [a, b] = [stops[next - 1]!, stops[next]!];
    return mix(a.hue, b.hue, (at - a.at) / (b.at - a.at));
  };
}

/** Petals that change their hue from the middle outwards. The shade has another hue than the light, it is never grey. */
export function runInk(lit: string, shade: string): Ink {
  const [light, dark] = [along(lit), along(shade)];
  return remembered((at, share) => mix(dark(at), light(at), share));
}

/** Petals of one colour: a side's, or tone on tone. */
export const foldInk = (lit: string, shade: string): Ink => remembered((_, light) => mix(shade, lit, light));

export interface Rose {
  x: number;
  y: number;
  /** Petals in each ring. */
  petals: number;
  /** Of the outermost ring, or of each ring by its number. */
  radius: number | ((ring: number) => number);
  /** Rings, from and to. */
  from?: number;
  to?: number;
  /** Turned by, radians. */
  turn?: number;
  /** Left, top, right, bottom: what lies outside is not drawn. */
  box?: readonly [number, number, number, number];
  /** Null: this petal is not there. `more`: how far its tip is along from its foot. */
  paint: (petal: Petal) => { ink: Ink; at?: number; more?: number; alpha?: number } | null;
  /** Petals that have come loose: smaller, turned, and flown off. */
  loose?: (petal: Petal) => { size: number; x: number; y: number; turn: number };
  /** How much of the light is left at a petal's foot. */
  foot?: number;
  /** The bright line around each petal. */
  edge?: { width: number; alpha: number };
  /** Fine lines from foot to tip, in each half. */
  veins?: number;
}

type Point = readonly [number, number];
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** What a curve from `a` to `b` has to be drawn towards to run through `through`. */
const pull = (a: Point, through: Point, b: Point): Point => [2 * through[0] - (a[0] + b[0]) / 2, 2 * through[1] - (a[1] + b[1]) / 2];

export function drawRose(g: CanvasRenderingContext2D, rose: Rose): void {
  const { petals, turn = 0, box, foot = 0.78 } = rose;
  const step = (2 * Math.PI) / petals;
  const radius = typeof rose.radius === "function" ? rose.radius : (ring: number) => (rose.radius as number) * Math.sin((Math.PI * Math.min(ring, petals / 2)) / petals);
  const point = (ring: number, angle: number): Point => [rose.x + radius(ring) * Math.cos(angle), rose.y + radius(ring) * Math.sin(angle)];
  // Lines of one strength are drawn in one go, over all petals.
  const edges = new Map<number, Path2D>();
  const veins = new Map<number, Path2D>();
  const linesOf = (all: Map<number, Path2D>, alpha: number) => {
    const key = Math.round(alpha * 20) / 20;
    let path = all.get(key);
    if (!path) all.set(key, (path = new Path2D()));
    return path;
  };

  for (let ring = rose.from ?? 0; ring <= (rose.to ?? Math.floor(petals / 2)) - 2; ring++) {
    for (let place = 0; place < petals; place++) {
      const angle = (place + (ring % 2) / 2) * step + turn;
      const [foot0, tip0] = [point(ring, angle), point(ring + 2, angle)];
      const [x, y] = middle(foot0, tip0);
      if (box) {
        const reach = Math.max(Math.hypot(tip0[0] - foot0[0], tip0[1] - foot0[1]), radius(ring + 1) * step) * 0.75;
        if (x < box[0] - reach || x > box[2] + reach || y < box[1] - reach || y > box[3] + reach) continue;
      }
      const petal: Petal = { ring, place, angle, far: radius(ring + 1), x, y, chance: (n) => chance(place, ring, n) };
      const paint = rose.paint(petal);
      const alpha = paint?.alpha ?? 1;
      if (!paint || alpha <= 0) continue;
      const { ink, at = 0, more = 0 } = paint;
      const off = rose.loose?.(petal) ?? { size: 1, x: 0, y: 0, turn: 0 };
      const [cos, sin] = [Math.cos(off.turn), Math.sin(off.turn)];
      const moved = ([px, py]: Point): Point => {
        const [u, v] = [(px - x) * off.size, (py - y) * off.size];
        return [x + u * cos - v * sin + off.x, y + u * sin + v * cos + off.y];
      };
      const [a, c] = [moved(foot0), moved(tip0)];
      const towards = -Math.sin(angle + off.turn) * LIGHT[0] + Math.cos(angle + off.turn) * LIGHT[1];
      g.globalAlpha = alpha;
      for (const half of [1, -1]) {
        const b = moved(point(ring + 1, angle + (half * step) / 2));
        const p1 = pull(a, moved(point(ring + 0.5, angle + (half * step) / 4)), b);
        const p2 = pull(b, moved(point(ring + 1.5, angle + (half * step) / 4)), c);
        const outline = (path: Path2D | CanvasRenderingContext2D) => {
          path.moveTo(a[0], a[1]);
          path.quadraticCurveTo(p1[0], p1[1], b[0], b[1]);
          path.quadraticCurveTo(p2[0], p2[1], c[0], c[1]);
        };
        const light = 0.5 + 0.5 * towards * half;
        const fill = g.createLinearGradient(c[0], c[1], a[0], a[1]);
        fill.addColorStop(0, ink(at + more, light));
        fill.addColorStop(1, ink(at, light * foot));
        g.fillStyle = fill;
        g.beginPath();
        outline(g);
        g.fill();
        if (rose.edge) outline(linesOf(edges, alpha));
        for (let n = 1; n <= (rose.veins ?? 0); n++) {
          const part = n / (rose.veins! + 1);
          const p = pull(a, [(b[0] - x - off.x) * part + x + off.x, (b[1] - y - off.y) * part + y + off.y], c);
          const path = linesOf(veins, alpha);
          path.moveTo(a[0], a[1]);
          path.quadraticCurveTo(p[0], p[1], c[0], c[1]);
        }
      }
    }
  }
  g.strokeStyle = "#fff";
  for (const [lines, width, strength] of [[veins, 0.8, 0.14], [edges, rose.edge?.width ?? 0, rose.edge?.alpha ?? 0]] as const) {
    g.lineWidth = width;
    for (const [alpha, path] of lines) {
      g.globalAlpha = alpha * strength;
      g.stroke(path);
    }
  }
  g.globalAlpha = 1;
}

/** 0 at `a`, 1 at `b`, softly between them. */
export function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
