"use client";

/**
 * A card over the picture: its head in enamel, its rows on the night, its foot
 * with what it all comes to, and at its leaning end the one who stands out.
 */

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { SponsorItem } from "../../../types";
import type { CardProps, FactItem, Forms, SideNo, StarMark, TeamMark } from "../../parts";
import { Fit } from "../../shared";
import { nameForms } from "../../shared/fit";
import { useImageFallback } from "../../shared/use-image-fallback";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Figures, Letters, Words } from "../letters";
import { Art, at, Band, Enamel, Flare, Glow, Lean, LEAN, Lit, Rail, ref as url, Shadow, Slat, Stops, useArtId, type Box } from "../material";
import { Frame, RIM } from "../photo";
import { Sponsor } from "./marks";
import { Night } from "./night";
import css from "./parts.module.css";

const HEAD = 116;
const FOOT = 82;
const RAIL = 5;
const GAP = 4;
/** Where a card's rows begin, and where its leaning end stands at its middle. `framed`: beside a player. */
const SPAN = { wide: [72, 1766], framed: [92, 1378], mid: [230, 1690], slim: [477, 1443] } as const;
const PHOTO = 372;

/**
 * How high the card is. Everything that reaches its right side ends on its one
 * leaning line: how far that is from each plate is worked out here.
 */
function useSheet(right: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(760);
  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    const lay = () => {
      const all = sheet.offsetHeight;
      if (!all) return;
      setHeight(all);
      const body = sheet.querySelector<HTMLElement>(`[data-body]`)!;
      const edge = body.clientWidth - parseFloat(getComputedStyle(body).paddingRight);
      for (const plate of body.querySelectorAll<HTMLElement>("[data-plate]")) {
        const box = plate.parentElement!;
        let [x, y] = [box.offsetWidth, box.offsetHeight / 2];
        for (let e: HTMLElement | null = box; e && e !== sheet; e = e.offsetParent as HTMLElement | null) [x, y] = [x + e.offsetLeft, y + e.offsetTop];
        plate.style.setProperty("--end", `${x >= edge - 1 ? Math.round(at(right, y, all / 2) - x) : 0}px`);
      }
    };
    lay();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(lay);
    watch?.observe(sheet);
    return () => watch?.disconnect();
  });
  return { ref, height };
}

/** Nobody has their photo: the side's crest stands alone in the lamps. */
function CrestFrame({ team, side, x1, x2, y1, y2, mid }: Box & { team: TeamMark; side: SideNo | null; mid: number }) {
  const id = useArtId();
  const c = paint(side);
  const [my, rise] = [(y1 + y2) / 2 + 8, 40];
  const cx = at((x1 + x2) / 2, my, mid);
  const corners = [[at(x1, y2, mid), y2], [at(x1, y1 + rise, mid), y1 + rise], [at(x2, y1, mid), y1], [at(x2, y2, mid), y2]] as const;
  const box = { x1: x1 - 200, x2: x2 + 200, y1, y2 };
  return (
    <>
      <Art width={1} height={1}>
        <clipPath id={`${id}c`}>
          <polygon points={corners.join(" ")} />
        </clipPath>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1={0} y1={y1} x2={0} y2={y2}>
          <Stops list={[[0, "#fff"], [0.3, el("volt")], [1, el("volt"), 0.3]]} />
        </linearGradient>
        <g clipPath={url(`${id}c`)}>
          <Band {...box} stops={[[0, c("film-main")], [0.5, c("film-foot")], [1, c("film-deep")]]} />
          <Glow cx={cx} cy={my - 30} rx={380} ry={520} stops={[[0, "#fff", 0.55], [0.36, c("film-hot"), 0.55], [1, c("film-hot"), 0]]} />
          <Lean mid={mid}>
            {[[30, 60, 0.16], [104, 12, 0.16], [262, 90, 0.14]].map(([x, w, a]) => (
              <Band key={x} x1={x1 + x!} x2={x1 + x! + w!} y1={y1} y2={y2} stops={[[0, "#fff", a], [1, "#fff", 0]]} />
            ))}
          </Lean>
        </g>
        <polyline points={corners.join(" ")} fill="none" stroke={url(`${id}r`)} strokeWidth={4.8} />
      </Art>
      <Crest team={team} size={Math.min(330, (y2 - y1) * 0.5)} style={{ position: "absolute", left: cx, top: my, transform: "translate(-50%, -50%)" }} />
    </>
  );
}

/** "28 balls": the number, and what it counts small under it. */
function Note({ text, size }: { text: string; size: number }) {
  const [, count, unit] = /^([\d.]+) (\D+)$/.exec(text) ?? [null, text, null];
  return (
    <span className={cn(css.pair, look.lab)} style={{ fontSize: size, lineHeight: 1.05 }}>
      <span>{count}</span>
      {unit && <span style={{ fontSize: 22 }}>{unit}</span>}
    </span>
  );
}

const Star = ({ star: { person, label, value, note }, max }: { star: StarMark; max: number }) => (
  <>
    <span className={css.title}>
      {label && <Fit forms={label} max={22} min={22} className={look.lab} />}
      <Fit forms={nameForms(person.name)} max={max} min={24} className={look.name} />
    </span>
    <b className={look.num} style={{ fontSize: 56 }}>
      <Figures>{value}</Figures>
    </b>
    {note && <Note text={note} size={28} />}
  </>
);

const FootFact = ({ fact: { label, value, note } }: { fact: FactItem }) => (
  <span className={css.fact}>
    <span className={look.lab} style={{ fontSize: 25 }}>
      {label}
    </span>
    <b className={look.num} style={{ fontSize: 40 }}>
      <Figures>{value}</Figures>
    </b>
    {note && (
      <span className={look.lab} style={{ fontSize: 22 }}>
        {note}
      </span>
    )}
  </span>
);

/** "Need 19 from 8 balls" in the longest form that a foot has room for, its figures large. */
function Statement({ forms, room, last }: { forms: Forms; room: number; last: boolean }) {
  const all = typeof forms === "string" ? [forms] : forms;
  const from = Math.max(0, all.findIndex((form) => form.length <= room));
  const said = all.slice(from);
  return (
    <Fit forms={said.map((form) => `${form}\u2003`)} max={29} min={22} className={cn(look.name, css.end)} style={{ flex: `0 1 ${said[0]!.length * 14.6}px`, marginRight: last ? 34 : 4 }}>
      {(i) => <Words text={said[i]!} />}
    </Fit>
  );
}

/** "Metro T20 League · Final" on two lines; a long name is broken near its middle. */
function linesOf(text: string): string[] {
  return text.split(" · ").flatMap((part) => {
    const spaces = [...part.matchAll(/ /g)].map((m) => m.index);
    if (part.length <= 27 || !spaces.length) return [part];
    const cut = spaces.reduce((a, b) => (Math.abs(b - part.length / 2) < Math.abs(a - part.length / 2) ? b : a));
    return [part.slice(0, cut), part.slice(cut + 1)];
  });
}

/** A name without a logo takes as much as half of its letters need. */
const mountFor = ({ logoUrl, name }: SponsorItem) => (logoUrl ? 190 : Math.max(180, Math.min(320, 60 + name.length * 6.4)));

export function Card({ label, side, eyebrow, title, sub, crest, figure, size = "mid", stars: [star] = [], foot, sponsor, children }: CardProps) {
  const slim = size === "slim";
  const wide = size === "wide";
  const beside = !!star && !wide;
  const [from, to] = SPAN[beside && !slim ? "framed" : size];
  const right = to - from;
  const { ref, height } = useSheet(right);
  const mid = height / 2;
  const end = (y: number) => at(right, y, mid);
  const footed = !!foot || (!slim && !!figure) || (wide && !!star);
  const under = footed ? FOOT + RAIL + GAP : RAIL + GAP;
  const y = height - RAIL - FOOT;
  const [headEnd, footEnd] = [end(HEAD / 2), end(y + FOOT / 2)];
  const c = paint(side);
  const [p1, p2] = [right + 14, right + 14 + PHOTO];
  const photo = useImageFallback(star?.person.photo);
  const total = !slim && figure;
  const lines = eyebrow && !slim ? linesOf(eyebrow) : [];
  return (
    <>
      <Night side={side} />
      <Letters aria-label={label} style={{ left: from, top: Math.round(540 + (beside ? 8 : 0) - mid), width: right }}>
        <div ref={ref} className={css.sheet} style={{ paddingTop: HEAD + GAP, paddingBottom: under } as CSSProperties}>
          <Art width={right} height={height}>
            <Shadow x1={-14} x2={right} y1={10} y2={height + 8} blur={16} opacity={0.55} />
            {beside && (
              <Lean mid={mid}>
                <Shadow x1={p1 - 6} x2={p2 + 16} y1={0} y2={height + 8} blur={16} opacity={0.6} />
              </Lean>
            )}
            <Lean mid={HEAD / 2}>
              <Slat side={side} kind="edge" x={-20} width={5} y1={0} y2={HEAD} />
              <Slat side={side} x={-12} width={9} y1={0} y2={HEAD} />
              <Enamel side={side} x1={0} x2={headEnd} y1={0} y2={HEAD} lamp={headEnd * 0.4} streaks={[[headEnd * 0.56, 120, 0.13], [headEnd * 0.56 + 140, 18, 0.13]]} bays={crest ? [[-20, 136, 0.95]] : []} seams={crest ? [[136, 0.55]] : []} />
            </Lean>
            <Flare x={headEnd * 0.38} y={0.6} r={230} strong={0.95} />
            {footed && (
              <>
                <Lean mid={y + FOOT / 2}>
                  <Slat side={side} kind="edge" x={-20} width={5} y1={y} y2={y + FOOT} />
                  <Slat side={side} x={-12} width={9} y1={y} y2={y + FOOT} />
                  <Enamel side={side} x1={0} x2={footEnd} y1={y} y2={y + FOOT} lamp={footEnd - 170} safe={12} streaks={[[footEnd - 238, 40, 0.13]]} />
                </Lean>
                <Flare x={footEnd - 170} y={y + 0.6} r={150} strong={0.9} />
              </>
            )}
            <Rail x1={-20} x2={end(height) + 6} y={height - RAIL} light={[[0, c("lamp")], [footEnd - 400, c("lamp")], [footEnd - 60, el("vio")], [footEnd, el("volt")]]} />
          </Art>
          <header className={css.head} style={{ top: 0, height: HEAD, width: headEnd, padding: `0 ${slim ? 40 : 34}px 0 ${crest ? 168 : 34}px`, gap: 28, color: c("on") }}>
            {crest && <Crest team={crest} size={crest.logo ? 146 : 136} style={{ position: "absolute", left: crest.logo ? -2 : 4, top: "50%", transform: `translateY(${crest.logo ? -50 : -54}%)` }} />}
            <div className={css.title}>
              <Fit forms={title} max={56} min={34} className={look.head} style={{ marginLeft: 4, lineHeight: 1.12 }} />
              {(sub || (slim && eyebrow)) && <Fit forms={slim && eyebrow ? [[sub, eyebrow].filter(Boolean).join(" · "), sub ?? eyebrow] : sub!} max={27} min={22} className={look.lab} style={{ marginLeft: -8 }} />}
            </div>
            {lines.length > 0 && (
              <span className={cn(css.where, look.lab)} style={{ fontSize: 25, lineHeight: "31px" }}>
                {lines.map((line, i) => (
                  <span key={i} style={{ paddingRight: Math.round(i * 31 * LEAN) }}>
                    {line}
                  </span>
                ))}
              </span>
            )}
            {sponsor && !slim && <Sponsor sponsor={sponsor} width={mountFor(sponsor)} height={78} />}
            {slim && figure && (
              <span className={css.sum}>
                <b className={look.total} style={{ fontSize: 72 }}>
                  <Figures>{figure.value}</Figures>
                </b>
                {figure.note && <Note text={figure.note} size={30} />}
              </span>
            )}
          </header>
          <div data-body="" className={css.body} style={{ paddingRight: Math.max(0, Math.round(LEAN * (mid - under - 30))) }}>
            {children}
          </div>
          {footed && (
            <footer className={css.foot} style={{ top: y, height: FOOT, width: footEnd, color: c("on") }}>
              <span className={css.bay} style={{ "--c-deep": c("deep") } as CSSProperties}>
                <span className={css.facts}>
                  {foot?.facts?.map((fact) => (
                    <FootFact key={fact.label} fact={fact} />
                  ))}
                </span>
              </span>
              {foot?.end && <Statement forms={foot.end} room={beside || slim ? 30 : 44} last={!total} />}
              {total && (
                <span className={css.sum}>
                  <span className={cn(css.pair, look.lab)} style={{ fontSize: 24 }}>
                    {total.label && <span>{total.label}</span>}
                    {total.note && <span>{total.note}</span>}
                  </span>
                  <b className={look.total} style={{ fontSize: 64 }}>
                    <Figures>{total.value}</Figures>
                  </b>
                </span>
              )}
            </footer>
          )}
          {beside && (
            <>
              {photo.show || !crest ? (
                <Frame person={star.person} x1={p1} x2={p2} y1={-34} y2={y + 6} rise={40} mid={mid} rim={RIM.live} scale={1.6} />
              ) : (
                <CrestFrame team={crest} side={side} x1={p1} x2={p2} y1={-34} y2={y + 6} mid={mid} />
              )}
              <Art width={right} height={height}>
                <Lean mid={mid}>
                  <Slat side={side} x={p2 + 4} width={9} y1={-28} y2={height - RAIL} />
                  <Slat side={side} kind="edge" x={p2 + 17} width={5} y1={-28} y2={height - RAIL} />
                  <Lit x1={p1} x2={p2} y1={y} y2={y + FOOT} reach={80} />
                  <Rail x1={p1} x2={p2 + 22} y={y + FOOT} light={[[p1, el("volt")], [(p1 + p2) / 2, "#fff"], [p2, el("volt")]]} />
                </Lean>
              </Art>
              <span className={css.star} style={{ left: at(p1, y + FOOT / 2, mid) + 26, top: y, width: PHOTO - 50, height: FOOT }}>
                <Star star={star} max={38} />
              </span>
            </>
          )}
        </div>
      </Letters>
    </>
  );
}
