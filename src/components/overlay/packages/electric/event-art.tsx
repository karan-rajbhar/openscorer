/**
 * What flies in the big pictures: speed, splinters of light, the ball, the
 * bat, the stumps. Each is drawn once and moves as a whole.
 */

import type { CSSProperties, ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { LayoutMode } from "../../types";
import { el, paint, type Paint } from "./colour";
import styles from "./electric.module.css";
import { Art, Band, Glow, Lean, LEAN, ref, Stops, useArtId } from "./material";
import type { Point } from "./photo";

/** In a big picture everything climbs too: so many px for each px to the right, around the picture's middle. */
export const RISE = 0.112;
export const climbed = ([x, y]: Point): Point => [x, y - RISE * (x - 960)];

/** What climbs: its children's own right is up along the slope. */
export const Climb = ({ children }: { children: ReactNode }) => <div className={styles.climb}>{children}</div>;

/** A piece of a picture that comes on its own, `ms` after the first. */
export const Comes = ({ how, ms = 0, children }: { how: "shoots" | "meets" | "lands" | "strikes" | "wipes" | "rises" | "falls"; ms?: number; children: ReactNode }) => (
  <div className={cn(styles.layer, styles[how])} style={{ animationDelay: `${ms}ms` }}>
    {children}
  </div>
);

/** The night over the whole ground, with the sides' lights in it. Where the score stands it falls off (`clear`): that stays lit. */
export function Night({ clear, lights }: { clear?: LayoutMode; lights: ReadonlyArray<readonly [side: Paint, x: number, y: number]> }) {
  const top = clear === "top";
  const [from, to] = top ? [200, 1300] : [-100, clear === "compact" ? 870 : clear ? 946 : 1400];
  const thick = clear ? 0 : 0.1;
  const veil = (y: number, colour: string, opacity: number): [number, string, number] => [Math.max(0, y) / 1080, colour, opacity && opacity + thick];
  return (
    <Comes how="falls">
      <Art width={1920} height={1080}>
        <Band x1={0} x2={1920} y1={0} y2={1080} stops={[veil(from - 90, el("n0"), top ? 0 : 0.8), veil(from, el("n0"), 0.8), veil(from + 420, el("n1"), 0.74), veil(to - 150, el("n0"), 0.84), veil(to - 60, el("n0"), 0.42), veil(to, el("n0"), 0)]} />
        {lights.map(([side, cx, cy]) => (
          <Glow key={cx} cx={cx} cy={top ? cy + 330 : cy} rx={960} ry={top ? 480 : 560} stops={[[0, paint(side)("glow"), 0.34], [1, paint(side)("glow"), 0]]} />
        ))}
        <Lean mid={540}>
          {([[120, 260, 0.13], [900, 130, 0.12], [1180, 420, 0.18], [1700, 60, 0.28], [1790, 8, 0.6], [330, 3, 0.45]] as const).map(([px, width, opacity]) => (
            <Band key={px} x1={px} x2={px + width} y1={Math.max(-10, from - 40)} y2={Math.min(1090, to - 60)} stops={[[0, el("beam"), top ? 0 : opacity], [0.14, el("beam"), opacity], [1, el("beam"), 0]]} />
          ))}
        </Lean>
      </Art>
    </Comes>
  );
}

/** Red means out, for every side. */
const RED = { pale: "#ffd9d2", hot: "#ff5a48", main: "#e0101f", deep: "#8a0a18", dark: "#42040d" };

/** Speed: a long thin line with a bright head on the right. */
export function Dash({ x1, x2, y, h, colour, opacity = 1 }: { x1: number; x2: number; y: number; h: number; colour: string; opacity?: number }) {
  const id = useArtId();
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={0} x2={x2} y2={0}>
        <Stops list={[[0, colour, 0], [0.8, colour, opacity], [1, "#fff", opacity]]} />
      </linearGradient>
      <path d={`M${x1} ${y + h / 2}L${x2 - h} ${y}H${x2}L${x2 - LEAN * h} ${y + h}H${x2 - h}Z`} fill={ref(id)} />
    </>
  );
}

/** Splinters of light, each a small piece of the look's own shape: x, y, width, height, colour. */
export const Splinters = ({ list }: { list: ReadonlyArray<readonly [x: number, y: number, w: number, h: number, colour: string]> }) =>
  list.map(([x, y, w, h, colour]) => <path key={`${x} ${y}`} d={`M${x + LEAN * h} ${y}h${w}l${-LEAN * h} ${h}h${-w}Z`} fill={colour} />);

/** Where the lamps hit a corner of the lacquer: a white core and two thin rays, along the lean and along the slope that it stands on. */
export function Glint({ x, y, r }: { x: number; y: number; r: number }) {
  const ray = (dx: number, dy: number) => {
    const w = (r * 0.028) / Math.hypot(dx, dy);
    return `M${x - dx} ${y - dy}L${x - dy * w} ${y + dx * w}L${x + dx} ${y + dy}L${x + dy * w} ${y - dx * w}Z`;
  };
  return (
    <>
      <Glow cx={x} cy={y} rx={r * 0.62} ry={r * 0.62} stops={[[0, "#fff", 0.95], [0.25, "#fff", 0.45], [1, "#fff", 0]]} />
      <path d={ray(LEAN * r * 0.9, -r * 0.9) + ray(r * 1.25, 0)} fill="#fff" />
    </>
  );
}

/** One thing that flies, around its own middle; `from` is where it comes from, as seen from there. */
function Flying({ x, y, turn, scale = 1, from, delay, className, children }: { x: number; y: number; turn: number; scale?: number; from?: string; delay: number; className?: string; children: ReactNode }) {
  return (
    <span className={className ?? styles.burst} style={{ left: x, top: y, "--from": from, animationDelay: `${delay}ms` } as CSSProperties}>
      <svg aria-hidden="true" width={1} height={1} className={styles.piece}>
        <g transform={`rotate(${turn}) scale(${scale})`}>{children}</g>
      </svg>
    </span>
  );
}

/** A leather ball in the lamps, with its six rows of stitches. */
function Leather({ r }: { r: number }) {
  const id = useArtId();
  const seam = (at: number) => `M${at} ${-r}Q${at * 1.9} 0 ${at} ${r}`;
  return (
    <>
      <radialGradient id={`${id}b`} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={1} gradientTransform={`translate(${-r * 0.32} ${-r * 0.42}) scale(${r * 1.42})`}>
        <Stops list={[[0, "#ffb3a2"], [0.16, "#f4574b"], [0.5, "#c81a29"], [0.82, "#6f0716"], [1, "#35020b"]]} />
      </radialGradient>
      <radialGradient id={`${id}r`} gradientUnits="userSpaceOnUse" cx={-r * 0.12} cy={-r * 0.14} r={r * 1.14}>
        <Stops list={[[0, "#fff", 0], [0.8, "#fff", 0], [0.97, "#bfeaff", 0.7], [1, "#bfeaff", 0]]} />
      </radialGradient>
      <clipPath id={`${id}c`}>
        <circle r={r} />
      </clipPath>
      <circle r={r} fill={ref(`${id}b`)} />
      <g clipPath={ref(`${id}c`)} fill="none" stroke="#fff">
        <path d={seam(-r * 0.05) + seam(r * 0.05)} strokeWidth={r * 0.035} opacity={0.9} />
        <path d={seam(-r * 0.15) + seam(r * 0.15)} strokeWidth={r * 0.075} strokeDasharray={`${r * 0.085} ${r * 0.07}`} opacity={0.95} />
        <path d={seam(-r * 0.27) + seam(r * 0.27)} strokeWidth={r * 0.06} strokeDasharray={`${r * 0.085} ${r * 0.07}`} opacity={0.8} />
      </g>
      <circle r={r} fill={ref(`${id}r`)} />
      <ellipse cx={-r * 0.36} cy={-r * 0.5} rx={r * 0.24} ry={r * 0.13} transform={`rotate(-38 ${-r * 0.36} ${-r * 0.5})`} fill="#fff" opacity={0.5} />
    </>
  );
}

/** The ball's way out of the ground: an arc that is hot in its middle and fine at its beginning. Its lines are gone before they reach the word. */
export function Six({ side }: { side: Paint }) {
  const id = useArtId();
  const [bx, by] = [1330, 96];
  /** A blade of light along the arc: how far above and below the ball it ends, where it begins, how strong. */
  const blade = (up: number, down: number, from: number, colours: [string, string], opacity: number, key: string) => {
    const x0 = 330 + from;
    const y0 = 452 - from * 0.62;
    return (
      <g key={key} opacity={opacity}>
        <linearGradient id={`${id}${key}`} gradientUnits="userSpaceOnUse" x1={x0} y1={y0} x2={bx} y2={by}>
          <Stops list={[[0, colours[0], 0], [0.42, colours[0], 0.22], [0.8, colours[1], 0.8], [1, colours[1]]]} />
        </linearGradient>
        <path d={`M${x0} ${y0}Q${760 + from * 0.4} ${128 - up} ${bx} ${by - up}V${by + down}Q${790 + from * 0.4} ${134 + down * 1.5} ${x0} ${y0}Z`} fill={ref(`${id}${key}`)} />
      </g>
    );
  };
  const line = (up: number, from: number, to: number, width: number, colour: string, opacity: number) => (
    <path key={up} pathLength={100} d={`M330 ${456 + up}Q762 ${126 + up} ${bx} ${by + up}`} fill="none" stroke={colour} strokeWidth={width} strokeDasharray={`0 ${from} ${to - from} 100`} opacity={opacity} />
  );
  return (
    <>
      <div className={styles.trail}>
        <Art width={1920} height={560}>
          {blade(66, 74, 0, [el("volt"), el("volt")], 0.2, "a")}
          {blade(46, 50, 40, [el("volt"), el("volt")], 0.34, "b")}
          {blade(27, 27, 90, [el("volt"), "#a5f3ff"], 0.62, "c")}
          {blade(11, 10, 150, ["#fff", "#fff"], 0.95, "d")}
          {line(-88, 34, 78, 2.4, "#fff", 0.55)}
          {line(-104, 52, 90, 1.6, el("volt"), 0.7)}
          {line(98, 40, 72, 2.2, paint(side)("line"), 0.85)}
          {line(116, 56, 88, 1.6, "#fff", 0.5)}
        </Art>
      </div>
      <Flying x={bx} y={by} turn={24} delay={260} className={styles.fly}>
        <Glow cx={0} cy={0} rx={190} ry={190} stops={[[0, "#fff", 0.85], [0.3, el("volt"), 0.38], [1, el("volt"), 0]]} />
        <Leather r={54} />
      </Flying>
    </>
  );
}

/** A ball for each wicket, on their way one after the other. */
export const Balls = ({ count }: { count: number }) =>
  Array.from({ length: count }, (_, i) => {
    const gap = Math.min(250, 900 / count);
    const [x, y] = climbed([1240 - (count - 1 - i) * gap, 268]);
    return (
      <Flying key={i} x={x} y={y} turn={24 + i * 38} scale={count > 3 ? 0.78 : 0.95} from="-900px, 101px" delay={240 + (count - i) * 60}>
        <Glow cx={0} cy={0} rx={120} ry={120} stops={[[0, "#fff", 0.7], [0.35, el("volt"), 0.32], [1, el("volt"), 0]]} />
        <Leather r={52} />
      </Flying>
    );
  });

/** A stump in the lamps: turned wood in red, grooves, a light and a dark side. It stands on its foot. */
function Stump({ height }: { height: number }) {
  const id = useArtId();
  const r = 15;
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={-r} y1={0} x2={r} y2={0}>
        <Stops list={[[0, RED.deep], [0.12, RED.main], [0.24, RED.pale], [0.34, "#fff"], [0.44, RED.hot], [0.62, RED.main], [0.84, RED.deep], [1, RED.dark]]} />
      </linearGradient>
      <Glow cx={0} cy={-height * 0.62} rx={r * 5} ry={height * 0.5} stops={[[0, RED.hot, 0.5], [1, RED.hot, 0]]} />
      <path d={`M${-r} 0V${-height + 14}Q${-r} ${-height} ${-r + 9} ${-height}H-5V${-height + 7}H5V${-height}H${r - 9}Q${r} ${-height} ${r} ${-height + 14}V0Q0 16 ${-r} 0Z`} fill={ref(id)} />
      {[34, 46, 104, 114, 124].map((y, i) => (
        <g key={y}>
          <path d={`M${-r} ${y - height}Q0 ${y - height + 6} ${r} ${y - height}v${i < 2 ? 6 : 3.4}Q0 ${y - height + (i < 2 ? 12 : 9.4)} ${-r} ${y - height + (i < 2 ? 6 : 3.4)}Z`} fill={RED.dark} opacity={0.72} />
          <path d={`M${-r} ${y - height + (i < 2 ? 7 : 4.4)}Q0 ${y - height + (i < 2 ? 13 : 10.4)} ${r} ${y - height + (i < 2 ? 7 : 4.4)}`} fill="none" stroke="#fff" strokeWidth={1.2} opacity={0.5} />
        </g>
      ))}
    </>
  );
}

/** A bail: turned on a lathe, thick in its middle, with a thin end on each side. */
function Bail() {
  const id = useArtId();
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={-12} x2={0} y2={12}>
        <Stops list={[[0, RED.main], [0.2, RED.pale], [0.32, "#fff"], [0.46, RED.hot], [0.7, RED.main], [1, RED.dark]]} />
      </linearGradient>
      <Glow cx={0} cy={0} rx={110} ry={62} stops={[[0, RED.hot, 0.6], [1, RED.hot, 0]]} />
      <path d="M-58 -4H-38Q-35 -10 -30 -10H-20Q-16 -10 -14 -7Q0 -12 14 -7Q16 -10 20 -10H30Q35 -10 38 -4H58V4H38Q35 10 30 10H20Q16 10 14 7Q0 12 -14 7Q-16 10 -20 10H-30Q-35 10 -38 4H-58Z" fill={ref(id)} />
      <path d="M-29 -10V10M-21 -10V10M21 -10V10M29 -10V10" stroke={RED.dark} strokeWidth={2} opacity={0.6} />
    </>
  );
}

/** The stumps fly apart, and the bails across the whole picture. */
export function Wicket() {
  const fine = useArtId();
  return (
    <>
      <div className={styles.trail} data-back="">
        <Art width={1920} height={560}>
          <linearGradient id={fine} gradientUnits="userSpaceOnUse" x1={1500} y1={0} x2={420} y2={0}>
            <Stops list={[[0, RED.hot, 0], [0.5, RED.hot, 0.55], [1, "#fff", 0.9]]} />
          </linearGradient>
          {["M1470 190Q1180 60 846 128", "M1480 210Q1150 96 846 141", "M1600 130Q1370 30 1176 76", "M1590 150Q1360 62 1176 88"].map((d, i) => (
            <path key={d} d={d} fill="none" stroke={ref(fine)} strokeWidth={i % 2 ? 1.6 : 4} opacity={i % 2 ? 0.7 : 0.9} />
          ))}
          <Splinters list={[[640, 92, 34, 9, RED.hot], [712, 196, 22, 8, "#fff"], [560, 168, 16, 26, RED.main], [930, 60, 26, 8, "#fff"], [470, 74, 22, 8, RED.main], [386, 150, 13, 20, "#fff"], [1010, 176, 30, 9, RED.hot], [268, 96, 20, 7, RED.hot], [1300, 52, 24, 8, "#fff"], [850, 236, 14, 22, RED.main]]} />
        </Art>
      </div>
      {([[1484, 462, 392, -13], [1602, 440, 404, 3], [1716, 430, 392, 19]] as const).map(([x, y, height, turn], i) => (
        <Flying key={x} x={x} y={y} turn={0} delay={170} from={`${-turn}deg`} className={styles.topple}>
          <g transform={`rotate(${turn})`}>
            <Stump height={height - i * 4} />
          </g>
        </Flying>
      ))}
      <Flying x={776} y={136} turn={-31} scale={1.7} from="820px, 30px" delay={360}>
        <Bail />
      </Flying>
      <Flying x={1120} y={84} turn={22} scale={1.25} from="560px, 40px" delay={380}>
        <Bail />
      </Flying>
    </>
  );
}

/** The bat goes up: willow in the lamps, its grip and its label in the side's colours. */
export function Raised({ side }: { side: Paint }) {
  const id = useArtId();
  const c = paint(side);
  return (
    <Flying x={1118} y={330} turn={30} from="-90px, 330px" delay={240}>
      <linearGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1={-48} y1={0} x2={48} y2={0}>
        <Stops list={[[0, "#8d6a3c"], [0.08, "#f7e2b6"], [0.3, "#fff8e6"], [0.49, "#efd6a4"], [0.51, "#d8b57c"], [0.88, "#b98d50"], [1, "#6d4c22"]]} />
      </linearGradient>
      <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1={-13} y1={0} x2={13} y2={0}>
        <Stops list={[[0, c("edge-c")], [0.35, c("edge-a")], [0.6, c("edge-b")], [1, c("edge-c")]]} />
      </linearGradient>
      <Glow cx={0} cy={-150} rx={270} ry={330} stops={[[0, "#fff", 0.45], [0.4, c("glow"), 0.28], [1, c("glow"), 0]]} />
      <rect x={-13} y={60} width={26} height={170} rx={9} fill={ref(`${id}g`)} />
      <path d="M-13 86L13 80M-13 104L13 98M-13 122L13 116M-13 140L13 134M-13 158L13 152" stroke="#02000f" strokeWidth={2.4} opacity={0.32} />
      <path d="M-48 16V-292Q-48 -316 0 -320Q48 -316 48 -292V16Q48 44 26 54Q14 60 13 80H-13Q-14 60 -26 54Q-48 44 -48 16Z" fill={ref(`${id}w`)} />
      <path d="M0 -318V30" stroke="#8d6a3c" strokeWidth={2} opacity={0.5} />
      <path d="M-48 -58L48 -84V-52L-48 -26ZM-48 -14L48 -40V-28L-48 -2Z" fill={c("main")} />
      <path d="M-48 -96L48 -122V-94L-48 -68Z" fill={c("edge")} />
      <path d="M-44 14V-290Q-44 -308 -20 -313" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.9} />
    </Flying>
  );
}

/** The tournament's cup, with the ball in it. */
export function Cup({ size }: { size: number }) {
  const id = useArtId();
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 150 150" className={styles.piece}>
      <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1={34} y1={10} x2={118} y2={60}>
        <Stops list={[[0, "#fff6d2"], [0.28, "#f3c75a"], [0.5, "#b57d1d"], [0.62, "#ffe9a6"], [0.82, "#dca33a"], [1, "#8f5e12"]]} />
      </linearGradient>
      <path d="M38 30H15Q14 72 50 80M112 30H135Q136 72 100 80" fill="none" stroke="#7a5010" strokeWidth={11} />
      <path d="M38 30H15Q14 72 50 80M112 30H135Q136 72 100 80" fill="none" stroke={ref(`${id}g`)} strokeWidth={8} />
      <path d="M32 14H118V48Q118 94 82 104V120H98L106 138H44L52 120H68V104Q32 94 32 48Z" fill={ref(`${id}g`)} stroke="#7a5010" strokeWidth={1.5} />
      <path d="M40 20V50Q41 78 56 91" fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" opacity={0.7} />
      <path d="M32 14H118V21H32ZM52 120H98V124H50Z" fill="#fff" opacity={0.4} />
      <g transform="translate(75 54) rotate(24)">
        <Leather r={21} />
      </g>
    </svg>
  );
}
