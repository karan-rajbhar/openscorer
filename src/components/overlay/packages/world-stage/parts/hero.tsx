"use client";

/**
 * One person, large: their photo in the window of a stage with the rose in
 * bloom behind it, and beside it the name on lacquer, the number it is about
 * on enamel, the rest on pearl. Without a photo their side's medallion stands
 * in the middle of the rose.
 */
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { HeroProps } from "../../parts";
import { drawBloom } from "../bloom";
import { Medallion } from "../emblems";
import { Name } from "../letters";
import { useMotion } from "../live";
import { Art, arched, box, clear, enamel, fill, gradient, lacquer, metal, pearl, relief, SHADE, shadow, within, type Paint, type Pen, type Place } from "../paint";
import { SponsorMark } from "../sponsor";
import s from "../stage.module.css";
import { useTheme, type Theme } from "../theme";
import { useWindow, Window } from "../window";
import { Night } from "./card";
import h from "./hero.module.css";
import { Grown, halved, Title } from "./letters";
import { Portrait } from "./marks";

const FRAME = { x: 168, y: 262, width: 480, height: 566 } as const;
const [X, Y] = [FRAME.x + FRAME.width / 2, FRAME.y + FRAME.height / 2];
/** The stage beside it begins behind the window and leans in towards its foot. */
const [LEFT, RIGHT, FOOT, LEAN] = [600, 1776, FRAME.y + FRAME.height, 0.22];
/** How high name, number and the rest are. */
const [HEAD, STRIP, REST] = [156, 172, 150];

/** All of it, also what lies beside the picture: it grows, and no edge may be seen on the way. */
const ROSE: Place = [X - 790, Y - 790, 1580, 1580];
const paintRose = (g: Pen, { c }: { c: Theme }) =>
  drawBloom(g, { x: X, y: Y, petals: 34, radius: 1010, loose: 410, to: 690, fly: 60, turn: 1, shrink: 0.6, thin: 0.85, core: 180, lit: c.lit, shade: c.shade }, [0, 14], ROSE);

/** One step of the stage, between two heights. `top`: of all of it. */
interface At {
  y: number;
  height: number;
  top: number;
}

/** Its outline: its end follows the lean of the whole. */
function outline({ y, height, top }: At): Path2D {
  const end = (at: number) => RIGHT - 2 - (at - top) * LEAN;
  return new Path2D(`M${LEFT} ${y}H${end(y)}L${end(y + height)} ${y + height}H${LEFT}Z`);
}

function paintRest(g: Pen, { c, ...at }: At & { c: Theme }): void {
  const { y, height } = at;
  const shape = outline(at);
  shadow(g, shape, clear(SHADE, 0.7), 14, 14);
  fill(g, outline({ ...at, height: height + 3 }), metal(g, y, height));
  within(g, shape, () => {
    fill(g, shape, pearl(g, y, height));
    relief(g, [LEFT, y, RIGHT - LEFT, height], { at: [X, Y], radius: 1700, petals: 56, alpha: 0.24, lit: "#ffffff", shade: c.silk });
    fill(g, box(LEFT, y + height - 7, RIGHT - LEFT, 7), gradient(g, LEFT, 0, RIGHT, 0, `${c.vivid1} 0%, ${c.vivid2} 45%, ${c.vivid1} 100%`));
    fill(g, box(LEFT, y + height - 8, RIGHT - LEFT, 1), "#ffffff");
  });
}

function paintStrip(g: Pen, { c, ...at }: At & { c: Theme }): void {
  const shape = outline(at);
  shadow(g, shape, clear(SHADE, 0.6), 10, 8);
  within(g, shape, () => enamel(g, [LEFT, at.y, RIGHT - LEFT, at.height], c, 0.5));
}

const paintName = (g: Pen, { c, y, height }: At & { c: Theme }): void =>
  lacquer(g, arched(LEFT, y, RIGHT - LEFT, height, { sag: 14, left: 0, right: height * LEAN }), [LEFT, y, RIGHT - LEFT, height], c);

function Step({ paint, className, children, ...at }: At & { paint: Paint<At & { c: Theme }>; className?: string; children: ReactNode }) {
  const c = useTheme();
  return (
    <div className={cn(h.step, className)}>
      <Art at={[LEFT - 32, at.y - 40, RIGHT - LEFT + 70, at.height + 90]} paint={paint} by={{ ...at, c }} />
      <div className={h.on} style={{ top: at.y, height: at.height }}>
        {children}
      </div>
    </div>
  );
}

export function Hero({ label, person, crest, eyebrow, title, sub, figure, facts, foot, sponsor }: HeroProps) {
  const c = useTheme();
  const moves = useMotion();
  const photo = useWindow(person.photo);
  const all = [...facts, ...(foot?.facts ?? [])];
  const strip = sub || figure ? STRIP : 0;
  const top = FOOT - HEAD - strip - (all.length ? REST : 0);
  // With a photo in the window their crest stands at the end of the name.
  const small = !!photo && !!crest;
  const event = eyebrow ? ((eyebrow.length > 34 && halved(eyebrow.split(" · ")[0]!)) || [eyebrow]) : [];
  return (
    <section aria-label={label} className={cn(s.look, h.hero, !moves && s.still)}>
      <Night />
      <Art at={ROSE} paint={paintRose} by={{ c }} className={h.blooms} />
      {all.length > 0 && (
        <Step paint={paintRest} y={FOOT - REST} height={REST} top={top} className={h.rest}>
          <dl className={h.facts}>
            {all.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>
                  <Grown forms={String(f.value)} max={56} min={30} className={h.value} />
                  {f.note && <small>{f.note}</small>}
                </dd>
              </div>
            ))}
          </dl>
        </Step>
      )}
      {strip > 0 && (
        <Step paint={paintStrip} y={top + HEAD} height={strip} top={top} className={h.strip}>
          <span className={h.about}>
            {sub && <Grown forms={sub} max={46} min={30} className={h.sub} />}
            {foot?.end && <Grown forms={foot.end} max={30} min={22} />}
          </span>
          {figure && (
            <span className={h.figure}>
              <Name forms={figure.value} max={146} min={72} className={h.number} />
              {figure.note && <small>{figure.note}</small>}
            </span>
          )}
        </Step>
      )}
      <Step paint={paintName} y={top} height={HEAD} top={top} className={h.head}>
        <span className={h.who}>
          <Title forms={title} max={94} min={54} room={small ? 500 : 640} />
        </span>
        <span className={cn(h.of, small && h.beside)}>
          {crest && <Grown forms={[crest.name, crest.code]} max={29} min={22} className={h.team} />}
          {event.map((line) => (
            <Grown key={line} forms={line} max={24} min={22} className={h.event} />
          ))}
        </span>
      </Step>
      {photo ? (
        <Window {...photo} {...FRAME} className={h.mark} />
      ) : crest ? (
        <Medallion x={X} y={Y} r={236} team={crest} className={h.lands} />
      ) : (
        <Portrait person={person} width={FRAME.width} height={FRAME.height} className={h.mark} style={{ position: "absolute", left: FRAME.x, top: FRAME.y }} />
      )}
      {small && <Medallion x={RIGHT - 108} y={top + HEAD / 2} r={82} team={crest} className={h.seal} />}
      {sponsor && <SponsorMark sponsor={sponsor} least={22} className={h.sponsor} />}
    </section>
  );
}
