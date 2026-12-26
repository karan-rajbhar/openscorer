"use client";

/**
 * What everything here is drawn with. The mark of the look is one cut, always
 * at 65 degrees: {@link slab} is a strip between two such cuts, a blade is
 * polished gold along one of them: a broad edge, a gap, a hair. A drawing
 * stands on the picture's own 1920x1080 and is still; what moves is the whole
 * of it.
 */

import { Fragment, useId, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { SideNo } from "../parts";
import { g, inkOf } from "./colours";
import css from "./gold.module.css";

/** How far the cut leans for every pixel of its height. */
export const LEAN = 1 / Math.tan((65 * Math.PI) / 180);

const round = (n: number) => Math.round(n * 100) / 100;

/** Where the cut that passes `x` at the height `m` is at the height `y`. */
export const lean = (x: number, y: number, m: number) => round(x - (y - m) * LEAN);

/** A strip from `y0` to `y1` between the cuts that pass `x0` and `x1` at the height `m`. */
export const slab = (x0: number, x1: number, y0: number, y1: number, m = (y0 + y1) / 2) =>
  `M${lean(x0, y0, m)} ${y0}L${lean(x1, y0, m)} ${y0}L${lean(x1, y1, m)} ${y1}L${lean(x0, y1, m)} ${y1}Z`;

export type Stop = readonly [at: number, colour: string, alpha?: number];

const stopsOf = (stops: readonly Stop[]) => stops.map(([at, colour, alpha], i) => <stop key={i} offset={round(at)} stopColor={colour} stopOpacity={alpha} />);

/** Holds what a drawing refers to (gradients, clips, soft edges), each of them once. */
export class Pen {
  private readonly made = new Map<string, { id: string; def: ReactElement }>();
  constructor(private readonly name: string) {}

  get defs(): ReactNode {
    return [...this.made.values()].map(({ id, def }) => <Fragment key={id}>{def}</Fragment>);
  }

  private ref(kind: string, what: unknown, draw: (id: string) => ReactElement): string {
    const key = kind + JSON.stringify(what);
    const known = this.made.get(key);
    if (known) return `url(#${known.id})`;
    const id = `${this.name}${this.made.size}`;
    this.made.set(key, { id, def: draw(id) });
    return `url(#${id})`;
  }

  /** From `y0` down to `y1`. */
  down(y0: number, y1: number, stops: readonly Stop[]) {
    return this.ref("down", [y0, y1, stops], (id) => (
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y0} y2={y1}>
        {stopsOf(stops)}
      </linearGradient>
    ));
  }

  /** From `x0` over to `x1`. */
  over(x0: number, x1: number, stops: readonly Stop[]) {
    return this.ref("over", [x0, x1, stops], (id) => (
      <linearGradient id={id} gradientUnits="userSpaceOnUse" y1={0} y2={0} x1={x0} x2={x1}>
        {stopsOf(stops)}
      </linearGradient>
    ));
  }

  /** From the upper left corner of what it fills to the lower right one. */
  slant(stops: readonly Stop[]) {
    return this.ref("slant", stops, (id) => (
      <linearGradient id={id} x1={0} y1={0} x2={1} y2={1}>
        {stopsOf(stops)}
      </linearGradient>
    ));
  }

  /** Around a point; `flat`: how much lower than wide. */
  round(cx: number, cy: number, r: number, stops: readonly Stop[], flat = 1) {
    return this.ref("round", [cx, cy, r, stops, flat], (id) => (
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r} gradientTransform={flat === 1 ? undefined : `translate(${cx} ${cy}) scale(1 ${flat}) translate(${-cx} ${-cy})`}>
        {stopsOf(stops)}
      </radialGradient>
    ));
  }

  /** A spot in the middle of what it fills. */
  spot(stops: readonly Stop[], [cx, cy, r]: [number, number, number] = [0.5, 0.5, 0.5]) {
    return this.ref("spot", [stops, cx, cy, r], (id) => (
      <radialGradient id={id} cx={cx} cy={cy} r={r}>
        {stopsOf(stops)}
      </radialGradient>
    ));
  }

  /** Fine lines along the cut, `gap` px apart. */
  lines(gap: number, width: number, alpha: number, colour = g("lit")) {
    return this.ref("lines", [gap, width, alpha, colour], (id) => (
      <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform="rotate(25)">
        <rect width={width} height={gap} fill={colour} fillOpacity={alpha} />
      </pattern>
    ));
  }

  clip(d: string) {
    return this.ref("clip", d, (id) => (
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
    ));
  }

  /** A mask over a square at `x`, `y`: white shows it, black does not. */
  fade(way: "over" | "down", x: number, y: number, size: number, stops: readonly Stop[]) {
    const fill = way === "over" ? this.over(x, x + size, stops) : this.down(y, y + size, stops);
    return this.ref("fade", [fill, x, y, size], (id) => (
      <mask id={id} maskUnits="userSpaceOnUse" x={x} y={y} width={size} height={size}>
        <rect x={x} y={y} width={size} height={size} fill={fill} />
      </mask>
    ));
  }

  /** A photo in cold steel: only light and dark are left of it, and its lights stay lights. */
  cold() {
    return this.ref("cold", 0, (id) => (
      <filter id={id} colorInterpolationFilters="sRGB">
        <feColorMatrix values=".34 .56 .1 0 0 .34 .56 .1 0 0 .34 .56 .1 0 0 0 0 0 1 0" />
        <feComponentTransfer>
          <feFuncR type="table" tableValues=".02 .18 .48 .82 1" />
          <feFuncG type="table" tableValues=".03 .23 .54 .86 1" />
          <feFuncB type="table" tableValues=".1 .35 .67 .93 1" />
        </feComponentTransfer>
      </filter>
    ));
  }

  soft(by: number) {
    return this.ref("soft", by, (id) => (
      <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation={by} />
      </filter>
    ));
  }

  /** Polished gold lit from above: the glint, the shade, and the glint again. */
  gold(y0: number, y1: number) {
    return this.down(y0, y1, [
      [0, g("metal-0")],
      [0.14, g("metal-2")],
      [0.4, g("metal-5")],
      [0.56, g("metal-6")],
      [0.66, g("metal-4")],
      [0.82, g("metal-1")],
      [1, g("metal-6")],
    ]);
  }

  /** An outline: gold where the light falls on it, steel below. */
  steel(y0: number, y1: number) {
    return this.down(y0, y1, [
      [0, g("metal-0")],
      [0.16, g("metal-2")],
      [0.36, g("metal-4")],
      [0.5, g("steel-2")],
      [0.62, g("steel-3")],
      [0.76, g("steel-1")],
      [0.88, g("steel-0")],
      [1, g("steel-2")],
    ]);
  }

  /** A thin edge of steel along the foot, with a glint of gold at each of `glints` (0 to 1). */
  keel(x0: number, x1: number, glints: readonly number[] = [0.5]) {
    const stops: Stop[] = glints.flatMap((at) => [
      [at - 0.16, g("steel-2")],
      [at - 0.07, g("metal-4")],
      [at, g("metal-0")],
      [at + 0.07, g("metal-4")],
      [at + 0.16, g("steel-2")],
    ]);
    return this.over(x0, x1, [[0, g("steel-1")], ...stops, [1, g("steel-1")]]);
  }

  /** A thin edge of gold with its glints, `times` over its length. */
  edge(x0: number, x1: number, times = 2) {
    const stops: Stop[] = [[0, g("metal-6")]];
    for (let i = 0; i < times; i++) {
      const at = (part: number) => (i + part) / times;
      stops.push([at(0.22), g("metal-4")], [at(0.44), g("metal-1")], [at(0.5), "#fff"], [at(0.56), g("metal-1")], [at(0.8), g("metal-5")]);
    }
    return this.over(x0, x1, [...stops, [1, g("metal-6")]]);
  }

  /** The double edge at the cut that passes `x`: a broad line, a gap, and a hair on the side `dir`. */
  double(x: number, y0: number, y1: number, dir: 1 | -1, { m = (y0 + y1) / 2, w = 2.6, gap = 3.4, hair = 1.2, fill = this.steel(y0, y1) } = {}) {
    const [a, b] = dir > 0 ? [x, x + w + gap] : [x - w, x - w - gap - hair];
    return (
      <>
        <path d={slab(a, a + w, y0, y1, m)} fill={fill} />
        <path d={slab(b, b + hair, y0, y1, m)} fill={fill} opacity={0.85} />
      </>
    );
  }

  /** The blade itself: gold with two faces, one in the light, in a dark bed. */
  blade(x: number, y0: number, y1: number, w: number, m = (y0 + y1) / 2) {
    return (
      <>
        <path d={slab(x - w - 1.8, x + w + 1.8, y0 - 1, y1 + 1, m)} fill={g("gap")} opacity={0.8} />
        <path d={slab(x - w, x, y0, y1, m)} fill={this.down(y0, y1, [[0, g("metal-0")], [0.18, g("metal-2")], [0.4, g("metal-3")], [0.5, g("metal-0")], [0.62, g("metal-3")], [0.86, g("metal-1")], [1, g("metal-4")]])} />
        <path d={slab(x, x + w, y0, y1, m)} fill={this.down(y0, y1, [[0, g("metal-3")], [0.2, g("metal-5")], [0.45, g("metal-6")], [0.52, g("metal-4")], [0.7, g("metal-6")], [1, g("metal-7")]])} />
      </>
    );
  }
}

/** A drawing over the part `[x, y, width, height]` of the picture. */
export function Art({ box: [x, y, width, height], className, style, children }: { box: readonly [number, number, number, number]; className?: string; style?: CSSProperties; children: (pen: Pen) => ReactNode }) {
  const pen = new Pen(useId());
  const shapes = children(pen);
  return (
    <svg aria-hidden="true" className={cn(css.art, className)} viewBox={`${x} ${y} ${width} ${height}`} style={{ left: x, top: y, width, height, ...style }}>
      <defs>{pen.defs}</defs>
      {shapes}
    </svg>
  );
}

/** Glass under the light from above: brighter at its upper edge, its lower half in the shade. */
export const glass = (pen: Pen, d: string, y0: number, y1: number) => (
  <>
    <path d={d} fill={g("night")} />
    <path d={d} fill={pen.down(y0, y1, [[0, g("sky"), 0.22], [0.08, g("sky"), 0.1], [0.3, g("sky"), 0.035], [0.49, g("sky"), 0.01], [0.5, g("shade"), 0.14], [1, g("shade"), 0.6]])} />
  </>
);

/** A side's colour from edge to edge, with fine lines along the cut and the light on its upper edge. */
export const enamel = (pen: Pen, side: SideNo | null, x0: number, x1: number, y0: number, y1: number, m = (y0 + y1) / 2) => {
  const ink = inkOf(side);
  const d = slab(x0, x1, y0, y1, m);
  return (
    <>
      <path d={d} fill={pen.down(y0, y1, [[0, ink("enamel-0")], [0.45, ink("enamel-1")], [1, ink("enamel-2")]])} />
      <path d={d} fill={pen.lines(6, 1, 0.07, "#fff")} />
      <path d={slab(x0, x1, y0, y0 + 1.6, m)} fill="#fff" opacity={0.75} />
    </>
  );
};

/** A light on an edge, for a flat ellipse. */
export const SPOT: readonly Stop[] = [[0, "#fff"], [0.3, "#fff", 0.75], [1, "#fff", 0]];

/** The bat of who is on strike. */
export const Bat = ({ className, style }: { className?: string; style?: CSSProperties }) => {
  const id = useId();
  return (
    <svg aria-hidden="true" viewBox="-14 -14 28 28" className={className} style={style}>
      <defs>
        <linearGradient id={id}>{stopsOf([[0, g("metal-1")], [0.45, g("gold")], [1, g("metal-5")]])}</linearGradient>
      </defs>
      <g transform="rotate(40)">
        <path d="M-1.7 -13.2Q0 -14.2 1.7 -13.2V-4.6L3.9 -2.4V10.2Q3.9 13 0 13T-3.9 10.2V-2.4L-1.7 -4.6Z" fill={`url(#${id})`} />
        <path d="M0 -3.4V11" stroke={g("metal-6")} strokeOpacity={0.55} />
      </g>
    </svg>
  );
};
