/**
 * The big word: wide and black in lacquer, with a body in the side's second
 * colour behind it and streaks of light through it. Drawn once, moved as a
 * whole. Any word can be drawn, a milestone's own too.
 */

import { INK_LINE, paint, type Paint } from "./colour";
import styles from "./electric.module.css";
import { at, LEAN, ref, Stops, useArtId } from "./material";

/** How wide each letter is at 118 and at 92 % of the family's width, in hundredths of its size. */
const WIDE = "A84/66 B75/63 C83/67 D79/66 E68/55 F64/53 G87/71 H84/69 I32/30 J43/38 K82/66 L60/50 M99/83 N84/68 O87/71 P72/61 Q91/74 R78/64 S73/60 T68/58 U79/65 V86/69 W111/96 X83/70 Y82/68 Z70/58 077/60 146/42 266/56 368/57 473/63 568/57 671/59 767/58 870/58 971/59 -41/40";
const LETTERS = new Map(WIDE.split(" ").map((entry) => [entry[0], entry.slice(1).split("/").map(Number)] as const));
/** How high its capitals are, as a part of their size. */
export const CAP = 0.728;
/** Every letter comes a little nearer to the next. */
const TIGHT = -0.014;

/** How wide a word is, as a part of its letters' size. */
export function wordWidth(word: string, stretch: number): number {
  const part = (stretch - 92) / 26;
  return [...word.toUpperCase()].reduce((sum, letter) => {
    const [wide, narrow] = LETTERS.get(letter) ?? (letter === " " ? [20, 18] : [80, 66]);
    return sum + (narrow! + (wide! - narrow!) * part) / 100 + TIGHT;
  }, 0);
}

interface ShoutProps {
  word: string;
  /** Its left foot. */
  x: number;
  y: number;
  /** Letter size and width: from the room there is, see {@link sized}. */
  size: number;
  stretch?: number;
  /** Whose second colour its body has. */
  side: Paint;
  face?: keyof typeof FACES;
}

/** As large as `width` allows and `most` asks: the widest cut that still fits, so that a long word gets narrower before it gets small. */
export function sized(word: string, width: number, most: number): { size: number; stretch: number } {
  for (let stretch = 118; ; stretch -= 2) {
    const size = width / wordWidth(word, stretch);
    if (size >= most || stretch <= 78) return { size: Math.min(size, most), stretch };
  }
}

/** A word is its letters' colour at the top, light, a horizon, and light again. */
const FACES = {
  volt: ["#f3fbff", "#c9f1ff", "#4fd4ff", "#c4f2ff"],
  ice: ["#ffffff", "#e9ebff", "#a9b0e2", "#dfe3ff"],
};

export function Shout({ word, x, y, size, stretch = 118, side, face = "volt" }: ShoutProps) {
  const id = useArtId();
  const c = paint(side);
  const cap = size * CAP;
  const depth = 2 * Math.round(4 + size * 0.0165);
  const width = wordWidth(word, stretch) * size;
  const steps = Array.from({ length: Math.ceil(depth / 2) }, (_, i) => depth - i * 2);
  const letters = { style: { fontSize: size, fontStretch: `${stretch}%`, letterSpacing: TIGHT * size } };
  const copy = (dx: number, dy: number, colour: string, stroke: number, opacity?: number) => <use key={dx} href={`#${id}w`} x={dx} y={dy} fill={colour} stroke={colour} strokeWidth={stroke} strokeLinejoin="round" opacity={opacity} />;
  const lean = "skewX(-3.4)";
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <text id={`${id}w`} data-deco="" className={styles.shout} transform={lean} {...letters}>
          {word}
        </text>
        <clipPath id={`${id}c`}>
          <use href={`#${id}w`} />
        </clipPath>
        <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1={0} y1={-cap} x2={0} y2={0}>
          <Stops list={[[0, "#fff"], [0.3, FACES[face][0]!], [0.52, FACES[face][1]!], [0.535, FACES[face][2]!], [0.8, FACES[face][3]!], [1, "#fff"]]} />
        </linearGradient>
        <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1={0} y1={-cap} x2={0} y2={0}>
          <Stops list={[[0, "#fff"], [1, "#fff", 0.25]]} />
        </linearGradient>
        <filter id={`${id}s`} x="-10%" y="-20%" width="120%" height="150%">
          <feGaussianBlur stdDeviation={size * 0.03} />
        </filter>
      </defs>
      <g filter={ref(`${id}s`)}>{copy(-depth * 0.8, depth * 1.7, "#02000f", size * 0.05, 0.5)}</g>
      {steps.map((i) => copy(-i * 0.5, i, i > depth - 2 ? c("body-c") : i > depth / 2 ? c("body-b") : c("body-a"), size * 0.034))}
      {copy(0, 0, INK_LINE, size * 0.034)}
      <text className={styles.shout} transform={lean} {...letters} fill={ref(`${id}f`)} stroke="#fff" strokeWidth={size * 0.012} strokeLinejoin="round" paintOrder="stroke">
        {word}
      </text>
      <g clipPath={ref(`${id}c`)} fill={ref(`${id}l`)}>
        {([[0.13, 0.05, 0.75], [0.2, 0.012, 0.7], [0.52, 0.035, 0.7], [0.86, 0.06, 0.65], [0.94, 0.014, 0.6]] as const).map(([from, wide, opacity]) => (
          <path key={from} d={`M${at(width * from, -cap, -cap / 2)} ${-cap}h${width * wide}l${-LEAN * cap} ${cap}h${-width * wide}Z`} opacity={opacity} />
        ))}
      </g>
    </g>
  );
}
