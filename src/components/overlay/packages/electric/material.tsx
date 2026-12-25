/**
 * What Electric is made of: enamel in a side's colour, night glass, and
 * light. Drawn once and still: what moves is a whole piece with all that is
 * in it. Within `Lean` everything is drawn upright, and the whole of it then
 * leans forward by the look's one angle.
 */

import { useId, type ReactNode } from "react";
import { el, paint, type Paint } from "./colour";

/** The one angle, 15 degrees: how far an edge goes to the right for each px up. */
export const LEAN = Math.tan((15 * Math.PI) / 180);
/** The x of a leaning edge at the height `y`, when it stands at `x` at the height `mid`. */
export const at = (x: number, y: number, mid: number) => x - LEAN * (y - mid);

/** An id for a gradient that a `url(#...)` can hold. */
export const useArtId = () => useId().replace(/\W/g, "");
export const ref = (id: string) => `url(#${id})`;

type Shade = [offset: number, colour: string, opacity?: number | string];
export const Stops = ({ list }: { list: readonly Shade[] }) => list.map(([offset, colour, opacity], i) => <stop key={i} offset={offset} style={{ stopColor: colour, stopOpacity: opacity }} />);

/** One drawing, as large as its box; what stands out of it is seen too. */
export const Art = ({ width, height, className, children }: { width: number; height: number; className?: string; children: ReactNode }) => (
  <svg aria-hidden="true" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
    {children}
  </svg>
);

/** Its children lean, all on one line: their x counts at the height `mid`. */
export const Lean = ({ mid, children }: { mid: number; children: ReactNode }) => <g transform={`translate(${LEAN * mid} 0) skewX(-15)`}>{children}</g>;

export interface Box {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

const rect = ({ x1, x2, y1, y2 }: Box) => ({ x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) });

/** A box of colours that run from its top to its foot, or `across` it. */
export function Band({ across, stops, opacity, ...box }: Box & { across?: boolean; stops: readonly Shade[]; opacity?: number }) {
  const id = useArtId();
  return (
    <>
      <linearGradient id={id} x1={0} y1={0} x2={across ? 1 : 0} y2={across ? 0 : 1}>
        <Stops list={stops} />
      </linearGradient>
      <rect {...rect(box)} fill={ref(id)} opacity={opacity} />
    </>
  );
}

/** Light that falls off from its middle to all sides, within a box or on its own. */
export function Glow({ cx, cy, rx, ry, stops, box }: { cx: number; cy: number; rx: number; ry: number; stops: readonly Shade[]; box?: Box }) {
  const id = useArtId();
  return (
    <>
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={1} gradientTransform={`translate(${cx} ${cy}) scale(${rx} ${ry})`}>
        <Stops list={stops} />
      </radialGradient>
      {box ? <rect {...rect(box)} fill={ref(id)} /> : <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={ref(id)} />}
    </>
  );
}

/** Light on an upper edge, where the lamps hit it. */
export const Flare = ({ x, y, r, strong = 1 }: { x: number; y: number; r: number; strong?: number }) => (
  <>
    <Glow cx={x} cy={y} rx={r} ry={r * 0.08} stops={[[0, "#fff", 0.4 * strong], [0.5, "#fff", 0.1 * strong], [1, "#fff", 0]]} />
    <Glow cx={x} cy={y} rx={r * 0.8} ry={1.6} stops={[[0, "#fff", strong], [0.6, "#fff", 0.7 * strong], [1, "#fff", 0]]} />
  </>
);

/** Fine lines that one feels more than sees; they come in to the right. */
function Grain({ colour, opacity, gap = 7, ...box }: Box & { colour: string; opacity: number; gap?: number }) {
  const id = useArtId();
  return (
    <>
      <pattern id={`${id}p`} width={gap} height={40} patternUnits="userSpaceOnUse">
        <rect width={gap / 5} height={40} fill={colour} />
      </pattern>
      <linearGradient id={`${id}g`}>
        <Stops list={[[0, "#fff", 0], [1, "#fff"]]} />
      </linearGradient>
      <mask id={`${id}m`} maskUnits="userSpaceOnUse" {...rect(box)}>
        <rect {...rect(box)} fill={ref(`${id}g`)} />
      </mask>
      <rect {...rect(box)} fill={ref(`${id}p`)} opacity={opacity} mask={ref(`${id}m`)} />
    </>
  );
}

const Edge = ({ colour = "#fff", opacity, ...box }: Omit<Box, "y2"> & { colour?: string; opacity: number }) => <rect x={box.x1} y={box.y1} width={box.x2 - box.x1} height={1.5} fill={colour} opacity={opacity} />;

/** Lacquered metal in a side's colour: light on its upper edge, a hard break across it, a deeper foot. */
export function Enamel({
  side,
  lamp,
  safe,
  bend = 0.62,
  streaks = [],
  bays = [],
  seams = [],
  ...box
}: Box & {
  side: Paint;
  /** Where its strong lamp hangs, and how far down that may shine: the letters begin there. */
  lamp?: number;
  safe?: number;
  /** How far down the lacquer breaks. */
  bend?: number;
  /** Reflections: x, width, how strong. */
  streaks?: ReadonlyArray<[x: number, width: number, opacity: number]>;
  /** Deeper parts: from, to, how strong. */
  bays?: ReadonlyArray<[from: number, to: number, opacity: number]>;
  /** Bright joints between two planes. */
  seams?: ReadonlyArray<[x: number, opacity: number]>;
}) {
  const c = paint(side);
  const id = useArtId();
  const { x1, x2, y1, y2 } = box;
  const h = y2 - y1;
  const reach = safe ?? Math.min(h * 0.17, 60);
  return (
    <>
      <Band {...box} stops={[[0, c("top")], [0.5, c("main")], [1, c("foot")]]} />
      <Glow cx={lamp ?? (x1 + x2) / 2} cy={y1} rx={Math.min((x2 - x1) * 0.46, 420)} ry={reach * 1.25} box={{ ...box, y2: y1 + reach * 1.25 }} stops={[[0, c("hot")], [0.4, c("hot"), 0.62], [1, c("hot"), 0]]} />
      <Band {...box} y2={y1 + Math.min(15, h * 0.13)} stops={[[0, "#fff", c("gloss")], [1, "#fff", 0]]} />
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={y1 + h * 0.4} x2={0} y2={y2}>
        <Stops list={[[0, c("deep"), c("break")], [0.55, c("deep"), c("break")], [1, c("deep"), 0]]} />
      </linearGradient>
      <path d={`M${x1} ${y1 + h * bend}L${x2} ${y1 + h * (bend - 0.22)}V${y2}H${x1}Z`} fill={ref(id)} />
      <Grain {...box} colour={c("fine")} opacity={0.06} />
      {streaks.map(([x, width, a]) => (
        <Band key={x} x1={x} x2={x + width} y1={y1} y2={y2} stops={[[0, "#fff", a], [0.7, "#fff", a * 0.2], [1, "#fff", 0]]} />
      ))}
      {bays.map(([from, to, a]) => (
        <Band key={from} x1={Math.max(from, x1)} x2={Math.min(to, x2)} y1={y1} y2={y2} stops={[[0, c("deep"), a * 0.32], [1, c("deep"), a]]} />
      ))}
      {seams.map(([x, a]) => (
        <Band key={x} x1={x} x2={x + 1.6} y1={y1} y2={y2} stops={[[0, "#fff", a], [1, "#fff", a * 0.12]]} />
      ))}
      <Edge {...box} opacity={0.85} />
    </>
  );
}

/** Night glass. Several panes are one sheet: `span` says from where to where its colours run. */
export function Glass({ opacity = 1, span, ...box }: Box & { opacity?: number; span?: readonly [number, number] }) {
  const id = useArtId();
  const [from, to] = span ?? [box.x1, box.x2];
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={from} y1={0} x2={to} y2={0}>
        <Stops list={[[0, el("g0"), opacity], [0.45, el("g1"), opacity], [1, el("g2"), opacity]]} />
      </linearGradient>
      <rect {...rect(box)} fill={ref(id)} />
      <Band {...box} stops={[[0, el("sheen"), el("shine")], [0.42, el("sheen"), 0.04], [0.43, el("shade"), 0.1], [1, el("shade"), el("dim")]]} />
      <Grain {...box} colour={el("hair")} opacity={0.09} />
      <Edge {...box} colour={el("hair")} opacity={0.8} />
    </>
  );
}

/** Who is live is lit: electric where the tile begins, periwinkle at its end. Beside a white `side`'s enamel it is dark, with an edge of light. */
export const Lit = ({ side, reach = 74, ...box }: Box & { side?: Paint; reach?: number }) => {
  const c = side === undefined ? el : paint(side);
  return (
    <>
      <Band {...box} across stops={[[0, c("tile-a")], [0.3, c("tile-a")], [1, c("tile-b")]]} />
      <Band {...box} stops={[[0, "#fff", 0.16], [0.5, "#fff", 0.03], [0.51, "#02000f", 0.03], [1, "#02000f", 0.07]]} />
      <Slashes {...box} from={box.x2 - reach} colour="#dfe8ff" opacity={0.3} count={5} />
      <Edge {...box} colour="#d8f8ff" opacity={0.8} />
      <rect x={box.x1 + 1.5} y={box.y1 + 1.5} width={box.x2 - box.x1 - 3} height={box.y2 - box.y1 - 3} fill="none" stroke={c("tile-edge")} strokeWidth={3} />
    </>
  );
};

/** Slashes that gather speed to the right, as many as there is room for. */
export const Slashes = ({ from, colour, opacity, count = 6, scale = 1, ...box }: Box & { from: number; colour: string; opacity: number; count?: number; scale?: number }) =>
  Array.from({ length: count }, (_, i) => {
    const x = from + (i * 9 + i * i * 1.9) * scale;
    const x2 = Math.min(x + (2 + i * i * 0.62) * scale, box.x2);
    return x2 > x && <Band key={i} x1={x} x2={x2} y1={box.y1} y2={box.y2} stops={[[0, colour, opacity * (0.35 + 0.13 * i)], [1, colour, 0]]} />;
  });

/** A solid slat in a side's first or second colour. */
export function Slat({ x, width, side, kind = "slat", y1, y2 }: { x: number; width: number; side: Paint; kind?: "slat" | "edge"; y1: number; y2: number }) {
  const c = paint(side);
  return (
    <>
      <Band x1={x} x2={x + width} y1={y1} y2={y2} stops={[[0, c(`${kind}-a`)], [0.4, c(`${kind}-b`)], [1, c(`${kind}-c`)]]} />
      <Edge x1={x} x2={x + width} y1={y1} opacity={0.6} />
    </>
  );
}

/** The shadow a plate throws on the next one: dark at `from`, gone at `to`. */
export const Cast = ({ from, to, y1, y2, opacity }: { from: number; to: number; y1: number; y2: number; opacity: number }) => {
  const stops: Shade[] = [[0, "#02000f", opacity], [0.4, "#02000f", opacity * 0.42], [1, "#02000f", 0]];
  return <Band across x1={Math.min(from, to)} x2={Math.max(from, to)} y1={y1} y2={y2} stops={from < to ? stops : stops.map(([o, c, a]): Shade => [1 - o, c, a]).reverse()} />;
};

/** A hairline between two columns. */
export const Rule = ({ x, y1, y2, colour = el("ink"), opacity = 0.3 }: { x: number; y1: number; y2: number; colour?: string; opacity?: number }) => <rect x={x - 0.8} y={y1} width={1.6} height={y2 - y1} fill={colour} opacity={opacity} />;

/** The rail with the current in it: at each x a colour. */
export const Rail = ({ x1, x2, y, light }: { x1: number; x2: number; y: number; light: ReadonlyArray<[x: number, colour: string]> }) => (
  <>
    <rect x={x1} y={y} width={x2 - x1} height={5} fill={el("rail")} />
    <Band across x1={x1} x2={x2} y1={y + 1} y2={y + 4.5} stops={light.map(([x, colour]): Shade => [(x - x1) / (x2 - x1), colour])} />
  </>
);

/** What lies under a graphic, soft at its edges. Still, as all that is blurred. */
export function Shadow({ blur = 10, opacity = 0.62, ...box }: Box & { blur?: number; opacity?: number }) {
  const id = useArtId();
  return (
    <>
      <filter id={id} x="-20%" y="-60%" width="140%" height="260%">
        <feGaussianBlur stdDeviation={blur} />
      </filter>
      <rect {...rect(box)} fill="#03010f" opacity={opacity} filter={ref(id)} />
    </>
  );
}
