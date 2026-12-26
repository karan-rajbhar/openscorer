"use client";

/**
 * A card over the picture: its head in enamel, its rows on the night, its foot
 * with what it all comes to, and at its leaning end the one who stands out.
 */

import type { CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { SponsorItem } from "../../../types";
import type { CardFoot, CardProps, FactItem, Forms, SideNo, StarMark, TeamMark } from "../../parts";
import { Fit } from "../../shared";
import { nameForms } from "../../shared/fit";
import { useImageFallback } from "../../shared/use-image-fallback";
import { el, paint } from "../colour";
import { Crest } from "../crest";
import look from "../electric.module.css";
import { Figures, Letters, Words } from "../letters";
import { Art, at, Band, Enamel, Flare, Glow, Lean, LEAN, Lit, Rail, ref as url, Shadow, Slat, Stops, useArtId } from "../material";
import { Frame, RIM } from "../photo";
import { Sponsor } from "./marks";
import { Night } from "./night";
import css from "./parts.module.css";
import { Plate } from "./plate";
import { useSheet } from "./sheet";

const HEAD = 116;
const FOOT = 82;
const RAIL = 5;
const GAP = 4;
/** The player at the card's end, and how far their picture stands out over its head. */
const PHOTO = { width: 372, over: 34, rise: 40 } as const;
/** From where to where a card reaches at its middle. `framed`: beside a player. */
const SPAN = { wide: [72, 1766], framed: [92, 1378], mid: [275, 1645], chart: [270, 1730], slim: [477, 1443] } as const;

/** The lines of a card, px from its upper left corner. */
interface Lines {
  side: SideNo | null;
  right: number;
  height: number;
  mid: number;
  /** Where the foot begins. */
  foot: number;
  start: (y: number) => number;
  end: (y: number) => number;
}

/** "28 balls": the number, and under it small what it counts. */
function Note({ text, size }: { text: string; size: number }) {
  const [, count = text, unit] = /^([\d.]+) (\D+)$/.exec(text) ?? [];
  return (
    <span className={cn(css.pair, look.lab)} style={{ fontSize: size, lineHeight: 1.05 }}>
      <span>{count}</span>
      {unit && <span style={{ fontSize: 22 }}>{unit}</span>}
    </span>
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

/** A name without a logo takes what half of its letters need. */
const mountFor = ({ logoUrl, name }: SponsorItem) => (logoUrl ? 190 : Math.max(180, Math.min(320, 60 + name.length * 6.4)));

/** Head and foot, one after the other in the same light. */
function Grounds({ at: { side, right, height, foot, start, end }, bay, footed }: { at: Lines; bay: boolean; footed: boolean }) {
  const c = paint(side);
  const [first, last] = [end(HEAD / 2), end(foot + FOOT / 2)];
  const from = footed ? start(foot + FOOT / 2) : start(height);
  const slats = (x: number, y1: number, y2: number) => (
    <>
      <Slat side={side} kind="edge" x={x - 20} width={5} y1={y1} y2={y2} />
      <Slat side={side} x={x - 12} width={9} y1={y1} y2={y2} />
    </>
  );
  return (
    <>
      <Lean mid={height / 2}>
        <Shadow x1={start(height / 2) - 14} x2={right} y1={10} y2={height + 8} blur={16} opacity={0.5} />
      </Lean>
      <Lean mid={HEAD / 2}>
        {slats(0, 0, HEAD)}
        <Enamel side={side} x1={0} x2={first} y1={0} y2={HEAD} lamp={first * 0.4} streaks={[[first * 0.56, 120, 0.13], [first * 0.56 + 140, 18, 0.13]]} bays={bay ? [[-20, 136, 0.95]] : []} seams={bay ? [[136, 0.55]] : []} />
      </Lean>
      <Flare x={first * 0.38} y={0.6} r={230} strong={0.95} />
      {footed && (
        <>
          <Lean mid={foot + FOOT / 2}>
            {slats(from, foot, foot + FOOT)}
            <Enamel side={side} x1={from} x2={last} y1={foot} y2={foot + FOOT} lamp={last - 170} safe={12} streaks={[[last - 238, 40, 0.13]]} />
          </Lean>
          <Flare x={last - 170} y={foot + 0.6} r={150} strong={0.9} />
        </>
      )}
      <Rail x1={from - 20} x2={end(height) + 6} y={height - RAIL} light={[[from, c("lamp")], [last - 400, c("lamp")], [last - 60, el("vio")], [last, el("volt")]]} />
    </>
  );
}

/** Whose card, which match and for whom; on a slim one also the number it is about. */
function Head({ of: { side, title, sub, eyebrow, crest, figure, sponsor }, width, slim }: { of: Omit<CardProps, "children">; width: number; slim: boolean }) {
  const lines = eyebrow && !slim ? linesOf(eyebrow) : [];
  const under = slim && eyebrow ? [[sub, eyebrow].filter(Boolean).join(" · "), sub ?? eyebrow] : sub;
  return (
    <header className={css.head} style={{ height: HEAD, width, padding: `0 34px 0 ${crest ? 168 : 34}px`, color: paint(side)("on") }}>
      {crest && <Crest team={crest} size={crest.logo ? 146 : 136} style={{ position: "absolute", left: crest.logo ? -2 : 4, top: "50%", transform: `translateY(${crest.logo ? -50 : -54}%)` }} />}
      <div className={css.title}>
        <Fit forms={title} max={56} min={34} className={look.head} style={{ marginLeft: 4, lineHeight: 1.12 }} />
        {under && <Fit forms={under} max={27} min={22} className={look.lab} style={{ marginLeft: -8 }} />}
      </div>
      {lines.length > 0 && (
        <span className={cn(css.where, look.lab)}>
          {lines.map((line, i) => (
            <span key={line} style={{ paddingRight: Math.round(i * 31 * LEAN) }}>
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
  );
}

const FootFact = ({ fact: { label, value, note } }: { fact: FactItem }) => (
  <span className={css.fact}>
    <span className={look.lab} style={{ fontSize: 25 }}>
      {label}
    </span>
    <b className={look.num} style={{ fontSize: 40 }}>
      {value}
    </b>
    {note && (
      <span className={look.lab} style={{ fontSize: 22 }}>
        {note}
      </span>
    )}
  </span>
);

/** "Need 19 from 8 balls" in the longest form there is room for, its figures large. */
function Statement({ forms, letters, alone, last }: { forms: Forms; letters: number; alone: boolean; last: boolean }) {
  const all = typeof forms === "string" ? [forms] : forms;
  const said = alone ? all : all.slice(Math.max(0, all.findIndex((form) => form.length <= letters)));
  const place: CSSProperties = alone ? { flex: "1 1 0", textAlign: "center" } : { flex: `0 1 ${said[0]!.length * 14.6}px`, marginRight: last ? 34 : 4 };
  return (
    <Fit forms={said.map((form) => `${form}\u2003`)} max={alone ? 34 : 29} min={22} className={cn(look.name, css.end)} style={place}>
      {(i) => <Words text={said[i]!} />}
    </Fit>
  );
}

/** Who, and how many. "28 balls" stands after the figure; more than that ("5 inns · SR 141.4") under the name. */
function Star({ star: { person, label, value, note }, max }: { star: StarMark; max: number }) {
  const short = !!note && note.length <= 10;
  const more = label ?? (short ? null : note);
  return (
    <>
      <span className={css.title}>
        {label && <Fit forms={label} max={22} min={22} className={look.lab} />}
        <Fit forms={nameForms(person.name)} max={more ? Math.min(34, max) : max} min={24} className={look.name} style={{ lineHeight: 1.1 }} />
        {!label && more && <Fit forms={[more, ...more.split(" · ")]} max={22} min={22} className={look.lab} />}
      </span>
      <b className={look.num} style={{ fontSize: 56 }}>
        {value}
      </b>
      {short && <Note text={note} size={28} />}
    </>
  );
}

/** A few facts in the shade, then what it comes to in the light. */
function Foot({ at: { side, foot: top, start, end }, foot, figure, star, letters }: { at: Lines; foot?: CardFoot | null; figure: CardProps["figure"]; star: StarMark | null; letters: number }) {
  const c = paint(side);
  const [from, to] = [start(top + FOOT / 2), end(top + FOOT / 2)];
  const alone = !foot?.facts && !figure && !star;
  return (
    <footer className={css.foot} style={{ left: from, top, height: FOOT, width: to - from, color: c("on") }}>
      {!alone && (
        <span className={css.bay} style={{ "--c-deep": c("deep") } as CSSProperties}>
          <span className={css.facts}>
            {foot?.facts?.map((fact) => (
              <FootFact key={fact.label} fact={fact} />
            ))}
          </span>
        </span>
      )}
      {foot?.end && <Statement forms={foot.end} letters={letters} alone={alone} last={!figure && !star} />}
      {figure && (
        <span className={css.sum}>
          <span className={cn(css.pair, look.lab)} style={{ fontSize: 24 }}>
            {figure.label && <span>{figure.label}</span>}
            {figure.note && <span>{figure.note}</span>}
          </span>
          <b className={look.total} style={{ fontSize: 64 }}>
            <Figures>{figure.value}</Figures>
          </b>
        </span>
      )}
      {star && (
        <span className={css.best}>
          <Plate kind="lit" />
          <Star star={star} max={34} />
        </span>
      )}
    </footer>
  );
}

/** Nobody has their photo: the side's crest stands alone in the lamps. */
function CrestFrame({ at: { side, mid }, team, x1, x2, y1, y2 }: { at: Lines; team: TeamMark; x1: number; x2: number; y1: number; y2: number }) {
  const id = useArtId();
  const c = paint(side);
  const middle = (y1 + y2) / 2 + 8;
  const cx = at((x1 + x2) / 2, middle, mid);
  const corners = [[at(x1, y2, mid), y2], [at(x1, y1 + PHOTO.rise, mid), y1 + PHOTO.rise], [at(x2, y1, mid), y1], [at(x2, y2, mid), y2]].join(" ");
  const box = { x1: x1 - 200, x2: x2 + 200, y1, y2 };
  return (
    <>
      <Art width={1} height={1}>
        <clipPath id={`${id}c`}>
          <polygon points={corners} />
        </clipPath>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1={0} y1={y1} x2={0} y2={y2}>
          <Stops list={[[0, "#fff"], [0.3, el("volt")], [1, el("volt"), 0.3]]} />
        </linearGradient>
        <g clipPath={url(`${id}c`)}>
          <Band {...box} stops={[[0, c("film-main")], [0.5, c("film-foot")], [1, c("film-deep")]]} />
          <Glow cx={cx} cy={middle - 30} rx={380} ry={520} stops={[[0, "#fff", 0.55], [0.36, c("film-hot"), 0.55], [1, c("film-hot"), 0]]} />
          <Lean mid={mid}>
            <Band x1={x1 + 30} x2={x1 + 90} y1={y1} y2={y2} stops={[[0, "#fff", 0.16], [1, "#fff", 0]]} />
            <Band x1={x1 + 104} x2={x1 + 116} y1={y1} y2={y2} stops={[[0, "#fff", 0.16], [1, "#fff", 0]]} />
            <Band x1={x2 - 110} x2={x2 - 20} y1={y1} y2={y2} stops={[[0, "#fff", 0.14], [1, "#fff", 0]]} />
          </Lean>
        </g>
        <polyline points={corners} fill="none" stroke={url(`${id}r`)} strokeWidth={4.8} />
      </Art>
      <Crest team={team} size={Math.min(330, (y2 - y1) * 0.5)} style={{ position: "absolute", left: cx, top: middle, transform: "translate(-50%, -50%)" }} />
    </>
  );
}

/** The one who stands out, as high as the card, with their own lit plate at its foot. */
function Beside({ at: lines, star, crest }: { at: Lines; star: StarMark; crest?: TeamMark | null }) {
  const { side, right, height, mid, foot } = lines;
  const photo = useImageFallback(star.person.photo);
  const x1 = right + 14;
  const x2 = x1 + PHOTO.width;
  const frame = { x1, x2, y1: -PHOTO.over, y2: foot + 6 };
  const slats = { side, y1: 6 - PHOTO.over, y2: height - RAIL };
  return (
    <div className={css.beside}>
      <Art width={right} height={height}>
        <Lean mid={mid}>
          <Shadow x1={x1 + 8} x2={x2 + 26} y1={0} y2={height + 8} blur={16} opacity={0.6} />
          <Slat {...slats} x={x2 + 4} width={9} />
          <Slat {...slats} kind="edge" x={x2 + 17} width={5} />
        </Lean>
      </Art>
      {photo.show || !crest ? <Frame person={star.person} {...frame} rise={PHOTO.rise} mid={mid} rim={RIM.live} scale={1.6} /> : <CrestFrame at={lines} team={crest} {...frame} />}
      <Art width={right} height={height}>
        <Lean mid={mid}>
          <Lit x1={x1} x2={x2} y1={foot} y2={foot + FOOT} reach={80} />
          <Rail x1={x1} x2={x2 + 22} y={foot + FOOT} light={[[x1, el("volt")], [(x1 + x2) / 2, "#fff"], [x2, el("volt")]]} />
        </Lean>
      </Art>
      <span className={css.star} style={{ left: at(x1, foot + FOOT / 2, mid) + 26, top: foot, width: PHOTO.width - 50, height: FOOT }}>
        <Star star={star} max={38} />
      </span>
    </div>
  );
}

export function Card({ children, ...card }: CardProps) {
  const { label, side, crest, figure, size = "mid", stars: [star = null] = [], foot } = card;
  const { ref, height, whole } = useSheet(HEAD);
  const slim = size === "slim";
  const beside = size === "mid" && star;
  const [from, to] = SPAN[beside ? "framed" : whole && size === "mid" ? "chart" : size];
  const [right, mid] = [to - from, height / 2];
  const lines: Lines = { side, right, height, mid, foot: height - RAIL - FOOT, start: (y) => (whole ? at(0, y, HEAD / 2) : 0), end: (y) => at(right, y, mid) };
  const total = slim ? null : figure;
  const best = beside ? null : star;
  const footed = !!(foot ?? total ?? best);
  const under = RAIL + GAP + (footed ? FOOT : 0);
  return (
    <>
      <Night side={side} />
      <Letters aria-label={label} style={{ left: from + (whole && slim ? 24 : 0), top: Math.round(540 + (beside ? 8 : 0) - mid), width: right }}>
        <div ref={ref} className={css.sheet} style={{ paddingTop: HEAD + GAP, paddingBottom: under }}>
          {beside && <Beside at={lines} star={beside} crest={crest} />}
          <div aria-hidden="true" className={css.grounds}>
            <Art width={right} height={height}>
              <Grounds at={lines} bay={!!crest} footed={footed} />
            </Art>
          </div>
          <Head of={card} width={lines.end(HEAD / 2)} slim={slim} />
          {/* The columns stand upright: they end where the lowest row does. */}
          <div data-body="" className={css.body} style={{ paddingRight: Math.max(0, Math.round(LEAN * (mid - under - 30))) }}>
            {children}
            <Plate className={css.pane} />
          </div>
          {footed && <Foot at={lines} foot={foot} figure={total} star={best} letters={size === "wide" ? 44 : 30} />}
        </div>
      </Letters>
    </>
  );
}
