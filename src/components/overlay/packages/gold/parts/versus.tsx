"use client";

/**
 * Two sides facing each other over the card's edges, as in the bar: at the
 * outer ends their crests on their enamel, on the glass what each of them
 * has, and the blade between. Beside a photo there is half the room: then the
 * crests stand over the names, as on the opener, and the figures under them.
 */

import { useContext, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { LookParts, VersusHalf } from "../../parts";
import { teamForms } from "../../shared";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Art, enamel, glass, LEAN, slab } from "../draw";
import { inTwo, Name, Shine, Squeeze } from "../letters";
import { Beyond } from "./card";
import css from "./faces.module.css";
import { Figure } from "./figure";

const WIDE = { height: 214, field: 250, crest: 206 };
const NARROW = { height: 406, field: 260, crest: 188 };

export const Versus: LookParts["Versus"] = ({ left, right, middle = "v" }) => {
  const beyond = useContext(Beyond);
  const narrow = beyond.right < beyond.left;
  const { height: h } = narrow ? NARROW : WIDE;
  return (
    <div className={cn(css.versus, narrow && css.narrow)} style={{ height: h, marginLeft: -beyond.left, marginRight: -beyond.right, "--cut": `${(h * LEAN) / 2}px` } as CSSProperties}>
      <Half half={left} at="left" narrow={narrow} />
      <Half half={right} at="right" narrow={narrow} />
      <Art box={[-140, -40, 280, h + 80]} style={{ left: "calc(50% - 140px)" }}>
        {(pen) => (
          <>
            <path d={slab(-12, 16, 0, h)} opacity={0.55} filter={pen.soft(8)} />
            {pen.blade(0, -16, h + 16, 6)}
            <path d={slab(-34, 34, h / 2 - 28, h / 2 + 34, h / 2)} opacity={0.6} filter={pen.soft(6)} />
            {pen.double(-31, h / 2 - 31, h / 2 + 31, -1, { w: 2.8, gap: 3, hair: 1.2, fill: pen.gold(h / 2 - 31, h / 2 + 31) })}
            {pen.double(31, h / 2 - 31, h / 2 + 31, 1, { w: 2.8, gap: 3, hair: 1.2, fill: pen.gold(h / 2 - 31, h / 2 + 31) })}
            <path d={slab(-32, 32, h / 2 - 31, h / 2 + 31)} fill={pen.edge(-46, 46, 1)} />
            <path d={slab(-31, 31, h / 2 - 29, h / 2 + 29)} fill={pen.down(h / 2 - 29, h / 2 + 29, [[0, g("ball-0")], [0.3, g("ball-1")], [1, g("night")]])} />
          </>
        )}
      </Art>
      <span className={css.middle} style={{ top: h / 2 }}>
        <Shine>{middle}</Shine>
      </span>
    </div>
  );
};

function Half({ half: { team, value, note, strong }, at, narrow }: { half: VersusHalf; at: "left" | "right"; narrow: boolean }) {
  const { height: h, field, crest } = narrow ? NARROW : WIDE;
  const left = at === "left";
  const lean = Math.round(h * LEAN);
  /** Measured from the outer end, whichever that is. */
  const part = (from: number, to: number) => slab(left ? from : -to, left ? to : -from, 0, h);
  const lines = value ? (team.name.length > 22 && !narrow ? inTwo(team.name) : [team.name]) : inTwo(team.name);
  const ink = inkOf(team.no);
  return (
    <div className={cn(css.half, css[at], strong && css.strong)} data-strong={strong}>
      {/* It goes on to where the cut has its other end. */}
      <div className={css.ground} style={{ [left ? "right" : "left"]: -lean / 2, clipPath: `polygon(${lean}px 0, 100% 0, calc(100% - ${lean}px) 100%, 0 100%)` }}>
        <Art box={[left ? 0 : -1200, 0, 1200, h]} style={left ? undefined : { left: "auto", right: 0 }}>
          {(pen) => (
            <>
              {glass(pen, part(-300, 1500), 0, h)}
              {narrow ? (
                <>
                  {enamel(pen, team.no, left ? -300 : -1500, left ? 1500 : 300, 0, field, h / 2)}
                  <path d={`M-1500 ${field}H1500V${field + 2}H-1500Z`} fill={g("gap")} />
                </>
              ) : (
                <>
                  <path d={part(-300, field + 4)} fill={g("gap")} />
                  {enamel(pen, team.no, left ? -300 : -field, left ? field : 300, 0, h)}
                  {[[10, 7], [23, 4.4], [33.5, 2.4]].map(([from, w]) => (
                    <path key={from} d={part(field + from!, field + from! + w!)} fill={ink("glow")} />
                  ))}
                </>
              )}
              <path d={part(narrow ? 330 : 520, narrow ? 420 : 610)} fill="#fff" opacity={0.05} />
            </>
          )}
        </Art>
        <span className={css.foot} />
      </div>
      <Art box={[left ? -20 : -lean - 20, 0, lean + 40, h]} style={left ? undefined : { left: "auto", right: -20 }}>
        {(pen) => pen.double(left ? lean / 2 : -lean / 2, 0, h, left ? -1 : 1, { w: 3.4, gap: 3.8, hair: 1.4 })}
      </Art>
      <span className={css.halfCrest} style={narrow ? { top: 14, [left ? "left" : "right"]: `calc(50% + ${46 - crest * 0.405}px)` } : { top: (h - crest) / 2, [left ? "left" : "right"]: 150 - crest * 0.405 }}>
        <Crest team={team} size={crest} />
      </span>
      <div className={css.said}>
        <div className={css.halfName} style={{ color: narrow ? ink("ink") : undefined }}>
          {lines.map((line, i) => (
            <span key={i} className={css.line}>
              <Name forms={lines.length > 1 ? line : teamForms(team.name, team.code)} max={value ? (lines.length > 1 ? 28 : 36) : 58} min={value ? 22 : 30} />
            </span>
          ))}
        </div>
        {value && (
          <div className={cn(css.line, css.value)}>
            <Squeeze max={/^\d/.test(value) ? 90 : 56} min={40} wide={80}>
              <Figure value={value} whole={value.length > 6} />
            </Squeeze>
          </div>
        )}
        {note?.split(" · ").map((line) => (
          <span key={line} className={css.note}>
            {line}
          </span>
        ))}
      </div>
    </div>
  );
}
