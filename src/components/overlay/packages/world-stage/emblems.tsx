"use client";

/**
 * What stands for a side: its medallion and its crest (for a club without a
 * logo the look's own, with the side's code); and the small marks of the game,
 * the bat and the balls of an over.
 */
import type { CSSProperties } from "react";
import { contrast, lchOf, CrestSlot, ballText, type OverBall, type SideColours } from "../shared";
import type { TeamMark } from "../parts";
import { Digits } from "./letters";
import { Art, box, clear, disc, fill, gradient, line, radial, SEAM, SHADE, shadow, steel, within, type Pen } from "./paint";
import { drawRose, foldInk } from "./rose";
import s from "./stage.module.css";
import { inLight, inLightFor, lettersOn, useTheme } from "./theme";

const DOME = "#ffffff73 0%, #ffffff00 45%, #03061f59 100%";

/** The light on something round, from above. */
export const dome = (g: Pen, x: number, y: number, r: number, alpha = 1) => fill(g, disc(x, y, r), radial(g, x, y - r * 0.8, r * 1.9, DOME), alpha);

/** Both sides' colours, and the look's own for anybody else. */
export function useSide(no: 1 | 2 | null): SideColours {
  const c = useTheme();
  if (no === null) return { main: c.lacquer2, trim: c.onLacquer };
  return no === 1 ? { main: c.main1, trim: c.trim1 } : { main: c.main2, trim: c.trim2 };
}

const PORCELAIN = "#ffffff 0%, #f3f6fc 55%, #b3bfda 100%";
/** A logo that comes on a white square is to end nowhere. */
const WHITE = "#ffffff 0%, #ffffff 78%, #dfe5f1 100%";

/** Steel, a ring in the side's colour with its second one as a line in it, porcelain within, for a logo plain white. */
export function medallion(g: Pen, { x, y, r, main, trim, logo }: { x: number; y: number; r: number; logo: boolean } & SideColours): void {
  const inner = r * 0.9;
  const plate = inner - r * 0.15;
  const under = new Path2D();
  under.ellipse(x, y, r * 1.01, r, 0, 0, 2 * Math.PI);
  shadow(g, under, clear(SHADE, 0.6), 6, r * 0.1);
  fill(g, disc(x, y, r + 0.8), "#0b1446", 0.75);
  steel(g, x, y, r, inner);
  fill(g, disc(x, y, inner), "#0b1446");
  fill(g, disc(x, y, inner - 1.2), main);
  dome(g, x, y, inner - 1.2);
  fill(g, disc(x, y, plate + r * 0.035), trim);
  fill(g, disc(x, y, plate + 0.9), "#0b1446", 0.6);
  fill(g, disc(x, y, plate), radial(g, x, y - plate * 0.28, plate * 1.44, logo ? WHITE : PORCELAIN));
  const shine = new Path2D();
  shine.arc(x, y, plate * 0.975, Math.PI * 0.085, Math.PI * 0.915);
  line(g, shine, "#ffffff", 1.4, 0.9);
}

const paintMedallion = (g: Pen, by: { r: number; logo: boolean } & SideColours) => medallion(g, { x: 0, y: 0, ...by });

export function Medallion({ x, y, r, team, className, style }: { x: number; y: number; r: number; team: TeamMark; className?: string; style?: CSSProperties }) {
  const { main, trim } = useSide(team.no);
  const room = r + 12;
  return (
    <span className={className} style={{ position: "absolute", left: x, top: y, ...style }}>
      <Art at={[-room, -room, 2 * room, 2 * room + r * 0.1]} paint={paintMedallion} by={{ r, main, trim, logo: !!team.logo }} />
      <Crest team={team} height={r * 1.76} round={r * 0.75} />
    </span>
  );
}

/** Around the middle of its place. `round`: the porcelain it lies on, to which a logo is cut: many are full squares. */
export function Crest({ team, height, round }: { team: TeamMark; height: number; round?: number }) {
  const side = round ? round * 1.62 : height;
  return (
    <span className={s.crest} style={{ left: -height / 2, top: -height / 2, width: height, height }}>
      <CrestSlot
        logo={team.logo}
        name={team.name}
        code={team.code}
        className={s.crestSlot}
        imgStyle={{ width: side, height: side, objectFit: "contain", clipPath: round ? `circle(${round}px)` : undefined }}
        fallback={<Shield team={team} height={height * 0.93} />}
      />
    </span>
  );
}

/** The crest of a club without a logo, in a drawing 200 high: a shield of three arcs, `i` inside its edge. */
function shield(i: number): Path2D {
  const [a, b, y, k] = [-84 + i, 84 - i, -84 + i * 0.9, 1 - i / 116];
  return new Path2D(`M${a} ${y + 6}Q0 ${y - 16} ${b} ${y + 6}C${b + 5 * k} ${y + 78 * k} ${b - 14 * k} ${62 - i * 0.55} 0 ${104 - i * 1.32}C${a + 14 * k} ${62 - i * 0.55} ${a - 5 * k} ${y + 78 * k} ${a} ${y + 6}Z`);
}

/** The letters on a side's colour, and how far its light and shade may go so that they can be read. */
function shieldInk({ main, trim }: SideColours) {
  const plain = lettersOn(main, trim);
  const dark = contrast(plain, "#ffffff") > contrast(main, "#ffffff");
  const ink = inLight(plain, dark ? -0.25 : 0.2);
  const tone = (v: number) => inLightFor(main, v, ink);
  return { ink, dark, lit: tone(0.2), low: tone(-0.42), sky: tone(0.35), deep: tone(-0.6) };
}

function paintShield(g: Pen, side: SideColours): void {
  const { main, trim } = side;
  const { dark, lit, low, sky, deep } = shieldInk(side);
  const light = lchOf(trim).l;
  const rim = light < 0.3 ? ["#9aa6c6", "#2c3350", "#7884a6", "#11162c"] : light > 0.93 ? ["#ffffff", "#b8c3dc", "#ffffff", "#8b97b8"] : [inLight(trim, 0.7), trim, inLight(trim, 0.55), inLight(trim, -0.55)];
  shadow(g, shield(-1), clear(SHADE, 0.55), 6, 7);
  fill(g, shield(-0.8), SHADE, 0.55);
  fill(g, shield(0), gradient(g, -84, -96, 84, 104, `${rim[0]} 0%, ${rim[1]} 38%, ${rim[2]} 55%, ${rim[3]} 100%`));
  line(g, shield(1.6), "#ffffff", 1.6, 0.6);
  fill(g, shield(8.8), SHADE, 0.7);
  fill(g, shield(11), main);
  within(g, shield(11), () => {
    const ink = foldInk(lit, low);
    drawRose(g, { x: 0, y: 16, petals: 20, radius: 190, paint: () => ({ ink }), foot: dark ? 0.25 : 0.55, edge: { width: 0.7, alpha: 0.2 } });
    fill(g, box(-90, -100, 180, 210), gradient(g, 0, -100, 0, 110, `${clear(sky, 0.45)} 0%, ${clear(main, 0.35)} 50%, ${clear(deep, 0.8)} 100%`));
    fill(g, new Path2D("M-84 -90H84V-36.5Q0 -58.5 -84 -36.5Z"), SHADE, 0.5);
    const top = new Path2D("M-84 -90H84V-40Q0 -62 -84 -40Z");
    fill(g, top, trim);
    fill(g, top, gradient(g, 0, -90, 0, -40, "#ffffff57 0%, #ffffff00 100%"), 0.8);
    if (light <= 0.93) line(g, new Path2D("M-84 -41Q0 -63 84 -41"), "#ffffff", 1.6, 0.55);
  });
  fill(g, disc(0, -65, 13), SHADE, 0.4);
  fill(g, disc(0, -67, 12.6), "#ffffff");
  fill(g, disc(0, -67, 11), "#c81f2a");
  dome(g, 0, -67, 11);
  g.setLineDash([2.4, 1.7]);
  line(g, new Path2D("M-6.6 -75.4Q.2 -67 -6.6 -58.6M6.6 -75.4Q-.2 -67 6.6 -58.6"), "#ffffff", 1.7);
  g.setLineDash([]);
  line(g, shield(11), "#ffffff", 1.4, 0.3);
}

/** How large a code stands in the shield, and how wide its letters are. */
const CODE: Record<number, readonly [size: number, width: number, y: number]> = { 1: [84, 86, 45], 2: [74, 86, 43], 3: [56, 78, 38], 4: [47, 75, 34] };

function Shield({ team, height }: { team: TeamMark; height: number }) {
  const side = useSide(team.no);
  const { ink, dark, low, deep } = shieldInk(side);
  const code = team.code.toUpperCase();
  const [size, width, y] = CODE[code.length] ?? [42, 75, 31];
  const letters = { x: 0, y, textAnchor: "middle", style: { fontSize: size, fontWeight: 800, fontStretch: `${width}%` } } as const;
  return (
    <span className={s.shield} style={{ transform: `scale(${height / 200})` }}>
      <Art at={[-100, -112, 200, 236]} paint={paintShield} by={side} />
      <svg viewBox="-100 -100 200 200" width="200" height="200">
        <text {...letters} fill={dark ? "#ffffff" : SEAM} opacity="0.5" transform="translate(0 2.8)" data-deco="">
          {code}
        </text>
        <text {...letters} fill={ink} {...(!dark && { stroke: inLight(contrast(low, ink) > contrast(deep, ink) ? low : deep, -0.3), strokeWidth: 2.4, paintOrder: "stroke" })}>
          {code}
        </text>
      </svg>
    </span>
  );
}

/** The bat beside who is on strike. */
export const Bat = ({ size, className }: { size: number; className?: string }) => (
  <svg viewBox="-13 -13 26 26" width={size} height={size} className={className} aria-hidden="true">
    <g transform="translate(1.6 -1.9) rotate(38) scale(.92)">
      <path d="M-3.6 -4.4Q-3.6 -7 0 -7.4Q3.6 -7 3.6 -4.4V9.6Q3.6 12 0 12Q-3.6 12 -3.6 9.6Z" className={s.blade} />
      <path d="M0 -6V11" stroke="#fff" strokeOpacity=".45" />
      <path d="M-1.5 -15.6Q-1.5 -16.8 0 -16.8Q1.5 -16.8 1.5 -15.6V-7H-1.5Z" className={s.handle} />
    </g>
  </svg>
);

/** What a ball looks like by what was made of it. */
const ballClass = ({ kind }: OverBall) => (kind === "four" ? s.four : kind === "six" ? s.six : kind === "wicket" ? s.out : kind === "extra" ? s.extra : s.run);

/** One ball of the over; a dot is a dot. Wider for "nb4". */
export function Ball({ ball, size }: { ball: OverBall; size: number }) {
  const text = ballText(ball);
  return (
    <span className={`${s.ball} ${ballClass(ball)}`} style={{ minWidth: size, height: size, fontSize: size * 0.74, padding: text.length > 1 ? `0 ${size * 0.2}px` : 0 }}>
      {text === "0" ? <i className={s.dot} style={{ width: size * 0.25, height: size * 0.25 }} /> : <Digits>{text}</Digits>}
    </span>
  );
}

/** A dimple where a ball is still to come. */
export const ToCome = ({ size }: { size: number }) => <span className={s.toCome} style={{ width: size, height: size }} />;
