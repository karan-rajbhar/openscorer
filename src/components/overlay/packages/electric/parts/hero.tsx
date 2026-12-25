"use client";

/**
 * One person, large: their face or their side's crest in the lamps, their
 * name in enamel, the one number lit, and the others on plates that step
 * along the lean.
 */

import type { FactItem, HeroProps } from "../../parts";
import { Fit } from "../../shared/fit";
import { useImageFallback } from "../../shared/use-image-fallback";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Comes } from "../event-art";
import { Letters, On, Words } from "../letters";
import { Art, at, Enamel, Flare, Glass, Glow, Lean, Lit, Rail, Shadow, Slashes, Slat } from "../material";
import { Frame, RIM } from "../photo";
import { Sponsor } from "./marks";
import { Night } from "./night";

const MID = 540;
const x = (px: number, y: number) => at(px, y, MID);
/** The frame; the plates beside it: their upper edges, their foot, and where they begin, part and end. */
const FACE = { x1: 160, x2: 716, y1: 128, y2: 888 };
const [NAME, BODY, FOOT] = [296, 446, 888];
const [FROM, PART, TO] = [700, 1216, 1776];
const GAP = 4;

/** How wide figures are, in em of their own size. */
const ems = (text: string) => [...text].reduce((sum, letter) => sum + (/\d/.test(letter) ? 0.55 : letter === "&" ? 0.76 : 0.3), 0);

/** The one number it is about. */
function Number({ value, note, x1, x2, y1, y2 }: { value: string; note?: string | null; x1: number; x2: number; y1: number; y2: number }) {
  const size = Math.min(300, (y2 - y1) * 0.7, (x2 - x1 - 96) / ems(value));
  const top = (y1 + y2 - 0.73 * size - (note ? 66 : 0)) / 2;
  const middle = (x1 + x2) / 2 + 8;
  const [line, under] = [top + 0.73 * size, top + 0.73 * size + 66];
  return (
    <>
      <On x={x(middle, line)} y={line} from="center">
        <b className={look.num} style={{ fontSize: size, lineHeight: 0 }}>
          {value}
        </b>
      </On>
      {note && (
        <On x={x(middle, under)} y={under} from="center">
          <span className={look.name} style={{ fontSize: 48 }}>
            <Words text={note} />
          </span>
        </On>
      )}
    </>
  );
}

function Fact({ fact, x1, y1, y2 }: { fact: FactItem; x1: number; y1: number; y2: number }) {
  const size = Math.min(84, (y2 - y1) * 0.74);
  const y = (y1 + y2) / 2 + size * 0.36;
  const label = Math.min(40, Math.max(27, size * 0.56));
  return (
    <>
      <On x={x(x1 + 34, y)} y={y - (size - label) * 0.18}>
        <span className={look.lab} style={{ fontSize: label, color: el("soft") }}>
          {fact.label}
        </span>
      </On>
      <On x={x(TO - 34, y)} y={y} from="end" style={{ gap: 16 }}>
        <b className={look.num} style={{ fontSize: size }}>
          {fact.value}
        </b>
        {fact.note && (
          <span className={look.lab} style={{ fontSize: 27, color: el("soft") }}>
            {fact.note}
          </span>
        )}
      </On>
    </>
  );
}

export function Hero({ label, person, side, crest, eyebrow, title, sub, figure, facts, foot, sponsor }: HeroProps) {
  const face = useImageFallback(person.photo).show || !crest;
  const c = paint(side);
  // One who has neither has the award for something else: then the side's name stands under theirs.
  const more = [...facts, ...(foot?.facts ?? [])];
  const said = foot?.end ?? (figure || more.length ? null : crest?.name);
  const end = said ? FOOT - 92 : FOOT;
  const part = !more.length ? TO : figure ? PART : FROM;
  const high = (end - BODY + GAP) / Math.max(1, more.length);
  const rows = more.map((fact, i) => ({ fact, y1: BODY + i * high, y2: BODY + (i + 1) * high - GAP }));
  // The plates run on under a crest, which has no frame.
  const from = face ? FROM : FROM - 330;
  const [cx, cy, size] = [434, 520, 640];
  return (
    <>
      <Night side={side} />
      <Letters aria-label={label} style={{ inset: 0 }}>
        <Comes how="wipes" ms={60}>
          <Art width={1920} height={1080}>
            <Lean mid={MID}>
              <Shadow x1={from} x2={TO + 26} y1={NAME + 10} y2={FOOT + 8} blur={18} opacity={0.6} />
              <Enamel side={side} x1={from} x2={TO} y1={NAME} y2={BODY - GAP} lamp={1080} streaks={[[1180, 150, 0.14], [1350, 22, 0.14]]} />
              {rows.map(({ y1, y2 }) => (
                <Glass key={y1} x1={part + (figure ? GAP : 0)} x2={TO} y1={y1} y2={y2} span={[FROM, TO]} opacity={0.96} />
              ))}
              {figure && <Lit x1={from} x2={part} y1={BODY} y2={end} reach={190} />}
              {figure && <Slashes x1={from} x2={part} y1={BODY} y2={end} from={part - 210} colour="#fff" opacity={0.18} scale={2} />}
              {said && <Enamel side={side} x1={from} x2={TO} y1={end + GAP} y2={FOOT} lamp={1500} safe={12} />}
              <Slat side={side} x={TO + 5} width={12} y1={NAME} y2={FOOT} />
              <Slat side={side} kind="edge" x={TO + 22} width={6} y1={NAME} y2={FOOT} />
              <Rail x1={face ? FACE.x1 - 30 : from} x2={TO + 28} y={FOOT} light={[[FACE.x1, c("lamp")], [1000, c("lamp")], [1500, el("vio")], [TO, el("volt")]]} />
            </Lean>
            <Flare x={x(1080, NAME)} y={NAME + 0.6} r={330} strong={0.95} />
          </Art>
        </Comes>
        <Comes how="rises" ms={140}>
          {face ? (
            <>
              <Art width={1920} height={1080}>
                <Lean mid={MID}>
                  <Shadow {...FACE} x2={FACE.x2 + 20} y1={FACE.y1 + 40} blur={20} opacity={0.55} />
                  <Slat side={side} kind="edge" x={FACE.x1 - 30} width={6} y1={236} y2={FOOT} />
                  <Slat side={side} x={FACE.x1 - 19} width={12} y1={236} y2={FOOT} />
                </Lean>
              </Art>
              <Frame person={person} {...FACE} rise={62} mid={MID} rim={RIM.live} scale={2} closed />
            </>
          ) : (
            <>
              <Art width={1920} height={1080}>
                <Glow cx={cx} cy={cy} rx={size * 0.86} ry={size * 0.86} stops={[[0, "#fff", 0.6], [0.32, c("hot"), 0.42], [1, c("hot"), 0]]} />
              </Art>
              <Crest team={crest!} size={size} style={{ position: "absolute", left: cx - size * 0.4675, top: cy - size / 2 }} />
            </>
          )}
        </Comes>
        <Comes how="wipes" ms={260}>
          {sub && (
            <On x={x(FROM + 34, NAME - 28)} y={NAME - 28}>
              <Fit forms={sub} max={56} min={34} className={look.head} style={{ width: sponsor ? 720 : 980, color: "#fff" }} />
            </On>
          )}
          {eyebrow && (
            <On x={x(FROM + 36, sub ? NAME - 94 : NAME - 28)} y={sub ? NAME - 94 : NAME - 28}>
              <Fit forms={eyebrow} max={30} min={23} className={look.lab} style={{ width: sponsor ? 700 : 960, color: "#fff" }} />
            </On>
          )}
          {sponsor && (
            <span style={{ position: "absolute", left: x(TO, NAME - 50) - 240, top: NAME - 92 }}>
              <Sponsor sponsor={sponsor} width={240} height={78} />
            </span>
          )}
          <On x={x(FROM + 60, 402)} y={402}>
            <Fit forms={title} max={98} min={48} className={look.head} style={{ width: (face && crest ? 1590 : TO - 40) - FROM - 60, color: c("on") }} />
          </On>
          {face && crest && <Crest team={crest} size={158} style={{ position: "absolute", left: 1662, top: 290 }} />}
        </Comes>
        {figure && (
          <Comes how="wipes" ms={320}>
            <span style={{ color: el("tile-ink") }}>
              <Number {...figure} x1={FROM} x2={part} y1={BODY} y2={end} />
            </span>
          </Comes>
        )}
        {rows.map(({ fact, y1, y2 }, i) => (
          <Comes key={fact.label} how="wipes" ms={360 + i * 32}>
            <Fact fact={fact} x1={part} y1={y1} y2={y2} />
          </Comes>
        ))}
        {said && (
          <On x={x(TO - 36, 858)} y={858} from="end" width={TO - FROM - 90}>
            <Fit forms={said} max={46} min={28} className={look.name} style={{ width: "100%", color: c("on"), textAlign: "right" }} />
          </On>
        )}
      </Letters>
    </>
  );
}
