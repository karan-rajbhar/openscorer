"use client";

/** What stands for somebody or something on a card: a photo in the look's window or in a steel ring, a side's crest or its code, the match's own mark, a sponsor. */
import { useId, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { SponsorItem } from "../../../types";
import type { PersonMark, TeamMark } from "../../parts";
import { AvatarSlot } from "../../shared";
import { useImageFallback } from "../../shared/use-image-fallback";
import { dome, Medallion, medallion, useSide } from "../emblems";
import { Name } from "../letters";
import { Art, arched, box, clear, disc, fill, gradient, line, metal, radial, relief, SEAM, SHADE, shadow, steel, within, type Pen } from "../paint";
import { drawRose, foldInk } from "../rose";
import { inLight, inLightFor, lettersOn, useTheme, type Theme } from "../theme";
import { Under, type Size } from "./ground";
import { halved } from "./letters";
import p from "./parts.module.css";

// ---- photos ---------------------------------------------------------------------

const frameOf = ({ width }: Size) => ({ sag: width * 0.05, left: width * 0.05 }) as const;
const windowOf = (size: Size) => arched(0, 0, size.width, size.height, frameOf(size));

/** Head and shoulders of a cricketer in a cap, 600 wide and high. */
const FIGURE =
  "M46 610C52 508 104 462 208 438C232 430 244 416 246 384C228 364 216 336 213 304C202 300 197 282 197 258C184 255 181 240 184 226C176 132 226 92 300 92C374 92 424 132 416 226C419 240 416 255 403 258C403 282 398 300 387 304C384 336 372 364 354 384C356 416 368 430 392 438C496 462 548 508 554 610Z";

type FrameBy = Size & { c: Theme; main: string; empty: boolean };

/** The window: a steel rim, and where there is no photo a figure against the light, in the side's colour. */
function paintWindow(g: Pen, { c, main, empty, ...size }: FrameBy): void {
  const { width, height } = size;
  const edge = windowOf(size);
  shadow(g, edge(-1), clear(SHADE, 0.6), 10, 8);
  fill(g, edge(-1), c.ink, 0.85);
  fill(g, edge(0), metal(g, 0, height));
  fill(g, edge(4), SEAM);
  if (!empty) return fill(g, edge(5), c.lacquer3);
  const [light, dark] = [inLight(main, 0.16), inLight(main, -0.7)];
  fill(g, edge(5), gradient(g, 0, 0, 0, height, `${light} 0%, ${main} 34%, ${dark} 100%`));
  within(g, edge(5), () => {
    const [x, y] = [width / 2, height * 0.42];
    const ink = foldInk(inLight(main, 0.45), inLight(main, -0.45));
    drawRose(g, { x, y, petals: 34, radius: Math.max(width, height) * 1.1, from: 1, box: [0, 0, width, height], paint: () => ({ ink, alpha: 0.34 }) });
    fill(g, box(0, 0, width, height), radial(g, x, y * 0.92, width * 0.62, "#ffffff9e 0%, #ffffff3d 48%, #ffffff00 100%"));
    const scale = Math.min(width, height) / 600;
    g.save();
    g.translate(width / 2 - 300 * scale, height - 600 * scale);
    g.scale(scale, scale);
    const figure = new Path2D(FIGURE);
    line(g, figure, "#ffffff", 9, 0.75);
    fill(g, figure, gradient(g, 0, 90, 0, 610, `${inLight(main, -0.82)} 0%, #04071c 100%`));
    g.restore();
    fill(g, box(0, height * 0.7, width, height * 0.3), gradient(g, 0, height * 0.7, 0, height, `${clear(c.lacquer3, 0)} 0%, ${clear(c.lacquer3, 0.9)} 100%`));
  });
  line(g, edge(6), "#ffffff", 1.6, 0.4);
}

/** The glass before a photo; at its foot it melts into the lacquer. */
function paintGlass(g: Pen, { c, ...size }: Size & { c: Theme }): void {
  const { width, height } = size;
  const edge = windowOf(size);
  within(g, edge(5), () => {
    const foot = height * 0.6;
    fill(g, box(0, foot, width, height - foot), gradient(g, 0, foot, 0, height, `${clear(c.lacquer3, 0)} 0%, ${clear(c.lacquer3, 0.5)} 60%, ${clear(c.lacquer3, 0.96)} 100%`));
    fill(g, box(0, 0, width, height * 0.4), gradient(g, 0, 0, 0, height * 0.4, "#ffffff52 0%, #ffffff00 100%"), 0.35);
  });
  line(g, edge(6), "#ffffff", 1.6, 0.4);
}

/** A photo is a square of which its owner chose the middle circle: all of its width is to be seen. */
export function Portrait({ person, width, height, className, style }: { person: PersonMark; width: number; height: number; className?: string; style?: CSSProperties }) {
  const c = useTheme();
  const { main } = useSide(person.side);
  const img = useImageFallback(person.photo);
  const size = { width, height };
  const { sag, left } = frameOf(size);
  const inner = `M5 ${5 + sag}Q${width / 2} ${5 - sag} ${width - 5} ${5 + sag}L${width - 5 - left} ${height - 5}H${5 + left}Z`;
  const side = Math.max(width, height * 0.9);
  if (width < 80) return <Face person={person} r={Math.min(width, height) / 2} />;
  return (
    <span className={cn(p.box, className)} style={{ ...size, ...style }} data-avatar="" aria-hidden="true">
      <Art at={[-24, -24, width + 48, height + 60]} paint={paintWindow} by={{ ...size, c, main, empty: !img.show }} />
      {img.show && (
        <>
          <span className={p.pane} style={{ clipPath: `path("${inner}")` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={person.photo!} alt="" onError={img.onError} style={{ position: "absolute", left: (width - side) / 2, top: width * 0.02, width: side, height: side, maxWidth: "none", objectFit: "cover" }} />
          </span>
          <Art at={[0, 0, width, height]} paint={paintGlass} by={{ ...size, c }} />
        </>
      )}
    </span>
  );
}

function paintRing(g: Pen, { r, main }: { r: number; main: string }): void {
  const inner = r * 0.88;
  shadow(g, disc(0, 0, r), clear(SHADE, 0.6), 3, r * 0.1);
  fill(g, disc(0, 0, r + 0.8), "#0b1446", 0.8);
  steel(g, 0, 0, r, inner);
  fill(g, disc(0, 0, inner), "#0b1446");
  fill(g, disc(0, 0, inner - 1), gradient(g, 0, -r, 0, r, `${inLight(main, 0.2)} 0%, ${main} 40%, ${inLight(main, -0.7)} 100%`));
}

/** The light on what lies in a ring. */
const paintDome = (g: Pen, { r }: { r: number }) => dome(g, 0, 0, r, 0.7);

/** A photo as a round medallion. */
export function Face({ person, r, className }: { person: PersonMark; r: number; className?: string }) {
  const { main } = useSide(person.side);
  const inner = r * 0.88 - 1;
  const image = { position: "absolute", left: r - inner, top: r - inner, width: 2 * inner, height: 2 * inner, maxWidth: "none", borderRadius: "50%", objectFit: "cover" } as const;
  return (
    <AvatarSlot
      url={person.photo}
      name={person.name}
      className={cn(p.box, className)}
      style={{ width: 2 * r, height: 2 * r }}
      imgStyle={image}
      fallback={
        <svg viewBox="0 0 600 600" style={image}>
          <path d={FIGURE} fill="#04071c" stroke="#fff" strokeOpacity=".6" strokeWidth="16" />
        </svg>
      }
    >
      <Art at={[-8, -8, 2 * r + 16, 2 * r + 16]} paint={paintRingAt} by={{ r, main }} style={{ zIndex: -1 }} />
      <Art at={[0, 0, 2 * r, 2 * r]} paint={paintDomeAt} by={{ r }} />
    </AvatarSlot>
  );
}

/** Both are drawn round the origin; a face stands in a box. */
function paintRingAt(g: Pen, by: { r: number; main: string }): void {
  g.translate(by.r, by.r);
  paintRing(g, by);
}
function paintDomeAt(g: Pen, by: { r: number }): void {
  g.translate(by.r, by.r);
  paintDome(g, { r: by.r * 0.88 });
}

// ---- sides ----------------------------------------------------------------------

export const Crest = ({ team, size }: { team: TeamMark; size: number }) => (
  <span className={p.box} style={{ width: size, height: size }}>
    <Medallion x={size / 2} y={size / 2} r={size / 2} team={team} />
  </span>
);

/** A small tab of enamel in a side's colour. */
function paintCode(g: Pen, { width, height, main, letters }: Size & { main: string; letters: string }): void {
  const edge = arched(0, 0, width, height, { sag: 3, left: 4 });
  shadow(g, edge(0), clear(SHADE, 0.45), 2.5, 2);
  fill(g, edge(0), metal(g, 0, height));
  fill(g, edge(1.6), gradient(g, 0, 0, 0, height, `${inLightFor(main, 0.24, letters)} 0%, ${main} 46%, ${inLightFor(main, -0.4, letters)} 100%`));
  within(g, edge(1.6), () => relief(g, [0, 0, width, height], { at: [width / 2, height * 2], radius: 220, petals: 34, alpha: 0.12, lit: "#ffffff", shade: "#02041c" }));
}

/** A side in a row: its logo in a small ring, else the code on its colour. */
export function SideMark({ team, height }: { team: TeamMark; height: number }) {
  const img = useImageFallback(team.logo);
  const { main, trim } = useSide(team.no);
  const letters = lettersOn(main, trim);
  if (img.show) return <Crest team={team} size={height * 1.2} />;
  return (
    <span className={p.code} style={{ height, color: letters }}>
      <Under paint={paintCode} by={{ main, letters }} out={6} />
      <Name forms={team.code.toUpperCase()} max={Math.min(27, Math.round(height * 0.62))} min={22} />
    </span>
  );
}

// ---- the match's own mark, and sponsors -----------------------------------------

/** A gold cup with a ball on it. */
export function Cup({ size, className }: { size: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="36 38 168 172" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff4c4" />
          <stop offset=".42" stopColor="#e9b53a" />
          <stop offset=".55" stopColor="#fff4c4" />
          <stop offset="1" stopColor="#8d5b0e" />
        </linearGradient>
        <radialGradient id={`${id}b`} cx=".35" cy=".3" r=".85">
          <stop stopColor="#ff7a6b" />
          <stop offset=".5" stopColor="#c81f2a" />
          <stop offset="1" stopColor="#5b0712" />
        </radialGradient>
      </defs>
      <path d="M74 56H44c0 34 14 52 38 56M166 56h30c0 34-14 52-38 56" fill="none" stroke={`url(#${id}g)`} strokeWidth="11" strokeLinecap="round" />
      <path d="M74 44h92v46c0 40-20 64-46 70-26-6-46-30-46-70zM112 156h16v28h-16zM86 184h68l8 22H78z" fill={`url(#${id}g)`} />
      <circle cx="120" cy="88" r="27" fill={`url(#${id}b)`} stroke="#fff" strokeWidth="3" />
      <path d="M101 72q18 16 0 34M139 72q-18 16 0 34" fill="none" stroke="#fff" strokeWidth="2.6" strokeDasharray="4 3" />
    </svg>
  );
}

const paintSeal = (g: Pen, { r }: { r: number }) => medallion(g, { x: 0, y: 0, r, main: "#131f6b", trim: "#e2b040", logo: false });

/** The match's own mark, where a card is about neither side. */
export const Seal = ({ x, y, r, className }: { x: number; y: number; r: number; className?: string }) => (
  <span className={cn(p.seal, className)} style={{ left: x, top: y }}>
    <Art at={[-r - 12, -r - 12, 2 * r + 24, 2 * r + 24 + r * 0.1]} paint={paintSeal} by={{ r }} />
    <Cup size={r * 1.06} />
  </span>
);

const PLAQUE = "#ffffff 0%, #ffffff 62%, #e3e8f3 100%";

/** White enamel in a steel rim: a logo with a white ground of its own ends nowhere on it. */
function paintPlaque(g: Pen, { width, height }: Size): void {
  const edge = arched(0, 0, width, height, { sag: Math.min(8, height * 0.05), left: Math.min(12, height * 0.09) });
  shadow(g, edge(0), clear(SHADE, 0.4), 6, 4);
  fill(g, edge(0), metal(g, 0, height));
  fill(g, edge(2.6), gradient(g, 0, 0, 0, height, PLAQUE));
  line(g, edge(2.6), "#0b1446", 1, 0.25);
}

export function Sponsor({ sponsor, width, height }: { sponsor: SponsorItem; width: number; height: number }) {
  const img = useImageFallback(sponsor.logoUrl);
  const lines = (sponsor.name.length > 12 && height > 60 && halved(sponsor.name)) || [sponsor.name];
  const size = Math.min(60, Math.round(height * 0.33));
  return (
    <span className={p.sponsor} style={{ width, height }}>
      <Under paint={paintPlaque} by={{}} out={16} />
      {img.show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl!} alt={sponsor.name} onError={img.onError} />
      ) : (
        lines.map((text, i) => <Name key={i} forms={text} max={Math.max(24, size)} min={22} />)
      )}
    </span>
  );
}
