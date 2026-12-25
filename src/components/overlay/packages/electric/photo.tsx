"use client";

/**
 * A player in a frame that leans: their photo in the light of their side, or
 * a figure against the lamps where nobody has taken one.
 */

import type { PersonMark, SideNo } from "../parts";
import { useImageFallback } from "../shared/use-image-fallback";
import { el, paint } from "./colour";
import styles from "./electric.module.css";
import { Art, at, ref, Stops, useArtId, type Box } from "./material";

export type Point = readonly [x: number, y: number];
const round = (v: number) => Math.round(v * 100) / 100;

/** The look's own shape: both sides lean, the top climbs to the right by `rise`. Its x count at the height `mid`. */
const shard = ({ x1, x2, y1, y2 }: Box, rise: number, mid: number): [Point, Point, Point, Point] => [
  [at(x1, y1 + rise, mid), y1 + rise],
  [at(x2, y1, mid), y1],
  [at(x2, y2, mid), y2],
  [at(x1, y2, mid), y2],
];

/** The outline of head, cap and shoulders, 600 by 600. */
const FIGURE = "M40 600C44 500 96 458 206 432L240 416L246 370C228 352 216 326 214 296L200 236C180 236 182 220 196 212C188 90 412 90 404 212C418 220 420 236 400 236L386 296C384 326 372 352 354 370L360 416L394 432C504 458 556 500 560 600Z";

function Figure({ side, x, y, size }: { side: SideNo | null; x: number; y: number; size: number }) {
  const c = paint(side);
  const id = useArtId();
  const k = size / 600;
  return (
    <>
      <radialGradient id={`${id}l`}>
        <Stops list={[[0, "#fff", 0.95], [0.4, c("lamp-hot"), 0.8], [1, c("lamp-hot"), 0]]} />
      </radialGradient>
      <linearGradient id={`${id}f`} x1={0} x2={0} y1={0} y2={1}>
        <Stops list={[[0, c("figure-hot")], [0.5, c("figure")], [1, c("figure-foot")]]} />
      </linearGradient>
      <linearGradient id={`${id}s`} x1={0} x2={0} y1={0} y2={1}>
        <Stops list={[[0, "#fff"], [0.5, "#fff", 0.75], [1, "#fff", 0.1]]} />
      </linearGradient>
      <circle cx={x + size / 2} cy={y + size * 0.36} r={size * 0.46} fill={ref(`${id}l`)} />
      <path d={FIGURE} transform={`translate(${x} ${y}) scale(${k})`} fill={ref(`${id}f`)} stroke={ref(`${id}s`)} strokeWidth={1.6 / k} />
    </>
  );
}

/** Every colour goes out of a photo but the night's. */
const Nightfall = ({ id }: { id: string }) => (
  <filter id={id} colorInterpolationFilters="sRGB">
    <feColorMatrix type="saturate" values="0" />
    <feComponentTransfer>
      <feFuncR type="table" tableValues=".03 .43 .8 1" />
      <feFuncG type="table" tableValues=".01 .37 .76 .98" />
      <feFuncB type="table" tableValues=".17 .62 .93 1" />
    </feComponentTransfer>
  </filter>
);

export interface FrameProps extends Box {
  person: Pick<PersonMark, "photo" | "side">;
  rise: number;
  mid: number;
  /** What its rim is lit in. */
  rim?: string;
  /** The rim's width: 1 in the bar. */
  scale?: number;
  /** A rim at the foot too. */
  closed?: boolean;
  /** Its light is off: out. */
  off?: boolean;
  /** Where its corners stand, in a picture that climbs. */
  bend?: (point: Point) => Point;
}

/**
 * A photo is a square, and its middle circle is what somebody placed there to
 * be seen. So the frame shows all of the circle's height that it can, and
 * what lies outside of it turns into the side's colour.
 */
export function Frame({ person, rise, mid, rim = "#dfe3ff", scale = 1, closed = false, off = false, bend = (p) => p, ...box }: FrameProps) {
  const img = useImageFallback(person.photo);
  const id = useArtId();
  const c = paint(person.side);
  const list = shard(box, rise, mid).map(bend);
  const [left, top] = [Math.min(...list.map((p) => p[0])), Math.min(...list.map((p) => p[1]))];
  const [width, height] = [Math.max(...list.map((p) => p[0])) - left, Math.max(...list.map((p) => p[1])) - top];
  const own = list.map(([x, y]): Point => [x - left, y - top]);
  const [a, b, d, e] = own as [Point, Point, Point, Point];
  const tall = (d[1] - b[1] + e[1] - a[1]) / 2;
  const size = Math.max(tall * 1.1, (box.x2 - box.x1) * 1.14);
  const [cx, cy] = [(a[0] + b[0] + d[0] + e[0]) / 4, (a[1] + b[1] + d[1] + e[1]) / 4 + tall * 0.02];
  const w = 1.5 * scale;
  const inner: Point[] = [e, [a[0] + w, a[1] + w], [b[0] - w, b[1] + w], [d[0] - w, d[1]], ...(closed ? [e] : [])];
  const figure = tall * 1.14;
  return (
    <span aria-hidden="true" data-avatar="" className={styles.frame} style={{ left, top, width, height }}>
      <span className={styles.shot} style={{ clipPath: `polygon(${own.map(([x, y]) => `${round(x)}px ${round(y)}px`).join(", ")})`, background: c("film-deep") }}>
        {img.show && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.photo!} alt="" onError={img.onError} style={{ left: round(cx - size / 2), top: round(cy - size / 2), width: round(size), height: round(size), filter: off ? ref(`${id}o`) : undefined }} />
        )}
        <Art width={width} height={height}>
          {off && <Nightfall id={`${id}o`} />}
          <linearGradient id={`${id}v`} x1={0} x2={0} y1={0} y2={1}>
            {img.show ? (
              <Stops list={[[0, c("film-hot"), 0.4], [0.18, c("film-hot"), 0], [0.76, c("film-foot"), 0], [0.96, c("film-foot"), 0.72], [1, c("film-deep"), 0.88]]} />
            ) : (
              <Stops list={[[0, c("film-hot")], [0.55, c("film-main")], [1, c("film-foot")]]} />
            )}
          </linearGradient>
          <linearGradient id={`${id}t`} x1={0} x2={0} y1={0} y2={1}>
            <Stops list={[[0.72, c("film-foot"), 0], [1, c("film-foot"), 0.9]]} />
          </linearGradient>
          <radialGradient id={`${id}r`} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={size * 0.56}>
            <Stops list={[[0, c("film-main"), 0], [0.7, c("film-main"), 0], [0.88, c("film-main"), 0.6], [1, c("film-main")]]} />
          </radialGradient>
          {img.show && <rect width={width} height={height} fill={ref(`${id}r`)} />}
          <rect width={width} height={height} fill={ref(`${id}v`)} />
          {!img.show && <Figure side={person.side} x={cx - figure / 2 + tall * 0.03} y={(a[1] + b[1]) / 2 - tall * 0.114} size={figure} />}
          {!img.show && <rect width={width} height={height} fill={ref(`${id}t`)} />}
        </Art>
      </span>
      <Art width={width} height={height}>
        <linearGradient id={`${id}e`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={height}>
          <Stops list={[[0, "#fff"], [0.3, rim], [0.85, rim, closed ? 1 : 0.7], [1, rim, closed ? 0.9 : 0.2]]} />
        </linearGradient>
        <polyline points={inner.map(([x, y]) => `${round(x)},${round(y)}`).join(" ")} fill="none" stroke={ref(`${id}e`)} strokeWidth={3 * scale} />
      </Art>
    </span>
  );
}

/** The rims of who is live and of who waits. */
export const RIM = { live: el("volt"), waits: el("hair") };
