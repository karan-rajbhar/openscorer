"use client";

import { useRef, type ReactNode } from "react";
import { CARD_BODY, type CardProps, type Forms, type SideNo } from "../../parts";
import { CANVAS, CARD } from "../../shared";
import { Painted } from "../canvas";
import { useMoves } from "../change";
import { useAir } from "../colours";
import { Medal } from "../medal";
import { Narrow } from "../narrow";
import { outline, swingAt } from "../paint";
import { SponsorMark, Stats } from "./bits";
import { cutAt, FOOT, GAP, HEAD, HEM, paintFacts, paintFoot, paintHead, paintHem, paintPlace, paintSheet, ROUND, type Cut } from "./card-paint";
import css from "./card.module.css";
import { SheetContext, useBox } from "./sheet";
import { StarLine, Tile } from "./tile";

/** Between the sheet's edges and what stands on it; at the right end from the foot of the S. */
const PAD = { left: 44, right: 26, head: 22, foot: 14 } as const;
/** Beside the sheet, where somebody stands out: what a table gives to them. */
const GIVEN = 40;
const MEDAL = 156;
/** How far the medal's middle is from the card's edge. */
const HUNG = 34;
/** From the last letter of a title to the seam of its silk, and from there to the next words. */
const SILK = 50;
const FREE = 96;
/** A sponsor's field at the end of a head. */
const PLACE = 236;
const LETTERS = 400;

const first = (forms: Forms) => (typeof forms === "string" ? forms : forms[0]);
export const isNeed = (forms: Forms | null | undefined) => !!forms && /\bneeds?\b/i.test(first(forms) ?? "");

/** The numbers of a sentence larger than its words. */
export const numbered = (text: string) => text.split(/(\d[\d.-]*)/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

/** The S of a card and what comes of it: how wide its pieces are, and where the S is `y` px under its top. */
interface Form {
  cut: Cut;
  /** Of the pieces; of the whole card, with who stands beside them. */
  whole: number;
  full: number;
  at: (y: number) => number;
}

function formOf(width: number, high: number, beside: boolean): Form {
  const lean = Math.round(Math.min(116, Math.max(56, high * 0.134)));
  const cut = { mid: PAD.left + width + PAD.right + lean / 2, lean, high };
  const whole = Math.ceil(cut.mid + lean / 2);
  return { cut, whole, full: beside ? CARD.width : whole, at: (y) => swingAt(cut.mid, lean, y / high) };
}

/** The ground: the picture as at dusk, both sides' silk in two of its corners. */
export function Ground({ side }: { side: SideNo | null }) {
  const air = useAir();
  const [one, two] = [air.side(side ?? 1), air.side(side === 2 ? 1 : 2)];
  return (
    <>
      <div className={css.dusk} />
      <Painted width={CANVAS.width} height={HEM} paint={paintHem} from={{ dye: one, back: false }} className={css.hem} />
      <Painted y={CANVAS.height - HEM} width={CANVAS.width} height={HEM} paint={paintHem} from={{ dye: two, back: true }} className={css.hemBack} />
      <div className={css.night} />
    </>
  );
}

export function Card({ label, side, eyebrow, title, sub, crest, figure, size = "mid", stars = [], foot, sponsor, children }: CardProps) {
  const moves = useMoves();
  const body = useRef<HTMLDivElement>(null);
  const { h } = useBox(body);
  const beside = size === "mid" ? stars.slice(0, 2) : [];
  const line = beside.length ? null : stars[0];
  const width = CARD_BODY[size] - (beside.length ? GIVEN : 0);
  const place = size === "slim" ? null : sponsor;
  const end = foot?.end ?? null;
  const hasFoot = !!(foot?.facts?.length || figure || end || line);
  const high = HEAD + GAP + h + (hasFoot ? GAP + FOOT : 0);
  const form = formOf(width, high, beside.length > 0);
  const { cut, full } = form;
  // Whose score stands at the foot: the title says it already where the card is only about them.
  const whose = figure?.label ?? (figure && crest && first(title) === crest.name ? crest.code : null);
  return (
    <div className={css.stage} data-still={moves ? undefined : ""}>
      <Ground side={side} />
      <section aria-label={label} className={css.card} style={{ left: Math.round((CANVAS.width - full) / 2), top: Math.max(70, Math.round((CANVAS.height - high) / 2)), width: full, height: high }}>
        {/* What it comes to stands beside the title where a score has the foot. */}
        <Head form={form} side={side} eyebrow={eyebrow} title={title} sub={sub} crest={crest} above={figure ? end : null} sponsor={beside.length ? null : place} room={size === "slim" ? 320 : LETTERS} />
        <Sheet form={form} side={side} h={h} width={width}>
          <div ref={body} className={css.content} style={{ width, margin: `0 0 0 ${PAD.left}px`, padding: `${PAD.head}px 0 ${PAD.foot}px` }}>
            {children}
          </div>
        </Sheet>
        {hasFoot && <Foot form={form} side={side} y={HEAD + GAP + h + GAP} figure={figure} whose={whose} end={figure ? null : end} facts={foot?.facts ?? []} star={line} width={width} />}
        {beside.map((star, i) => {
          const tall = ((place ? high - FOOT - GAP : high) - GAP * (beside.length - 1)) / beside.length;
          return <Tile key={i} star={star} cut={cut} y={Math.round(i * (tall + GAP))} h={Math.round(tall)} right={full} single={beside.length === 1} no={i} side={star.person.side ?? side} />;
        })}
        {beside.length > 0 && place && <TileSponsor form={form} sponsor={place} />}
        {crest && (
          <span className={css.medal} style={{ left: HUNG - MEDAL / 2, top: (HEAD - MEDAL) / 2 }}>
            <Medal team={crest} size={MEDAL} />
          </span>
        )}
      </section>
    </div>
  );
}

// ---- the head --------------------------------------------------------------------

interface HeadProps extends Pick<CardProps, "side" | "eyebrow" | "title" | "sub" | "crest" | "sponsor"> {
  form: Form;
  /** What it comes to. */
  above: Forms | null;
  /** For what stands beside the title, px. */
  room: number;
}

function Head({ form: { cut, whole, at }, side, eyebrow, title, sub, crest, above, sponsor, room: most }: HeadProps) {
  const air = useAir();
  const [words, about] = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const [{ w }, { w: beside }] = [useBox(words), useBox(about)];
  const dye = air.side(side);
  // From its right end: the sponsor, which innings it is and what is needed, and what is left for the title.
  const field = sponsor ? Math.round(at(HEAD / 2) - PLACE) : null;
  const stop = (field ?? at(HEAD / 2)) - 40;
  const from = crest ? HUNG + MEDAL / 2 + 30 : PAD.left;
  const room = Math.floor(stop - from - SILK - (beside ? beside + FREE : 40));
  // With nothing beside the title its silk has half of the head.
  const zone = Math.max(from + w + SILK, sub || above ? 0 : Math.round((field ?? whole) * 0.52));
  const need = isNeed(above) && beside ? { x: Math.round(stop - beside - 30), mat: air.material("call") } : null;
  return (
    <header className={css.head} style={{ height: HEAD, width: whole }}>
      <Painted
        width={whole}
        height={HEAD}
        pad={30}
        paint={paintHead}
        from={{ cut, ink: air.material("ink"), lamp: air.lamp, dye, zone, need, sponsor: field ? { x: field, mat: air.material("pearl") } : null }}
      />
      <div ref={words} className={css.words} style={{ left: from, maxWidth: room, color: dye.on }} data-light={dye.on === "#ffffff" ? undefined : ""}>
        {eyebrow && <Narrow forms={eyebrow} size={22} least={22} wide={96} narrow={75} hug={room} className={css.eyebrow} />}
        <Narrow forms={title} size={eyebrow ? 52 : 56} least={40} wide={100} narrow={77} hug={room} className={css.title} />
      </div>
      {(sub || above) && (
        <div ref={about} className={css.about} data-halves={sub && above ? "" : undefined} style={{ right: whole - stop, maxWidth: most }}>
          {sub && (above ? <Narrow forms={[...new Set([sub, sub.split(" · ")[0]!])]} size={24} least={22} wide={98} narrow={75} hug={most} className={css.which} /> : <Which text={sub} room={most} />)}
          {above && (
            <Narrow forms={above} size={27} least={22} wide={98} narrow={75} hug={most} className={css.above} style={{ color: need ? "var(--air-call-on)" : undefined }}>
              {numbered}
            </Narrow>
          )}
        </div>
      )}
      {field && sponsor && (
        <div className={css.place} style={{ left: field + 34, width: PLACE - 66 }}>
          <SponsorMark sponsor={sponsor} width={PLACE - 66} height={76} />
        </div>
      )}
    </header>
  );
}

/** "Second innings" over "Target 157": the first one brighter. A sentence breaks in two. */
function Which({ text, room }: { text: string; room: number }) {
  const [one, ...rest] = text.split(" · ");
  if (!rest.length && text.length > 29) return <span className={css.sentence}>{text}</span>;
  return (
    <>
      <Narrow forms={one!} size={26} least={22} wide={98} narrow={75} hug={room} className={css.which} />
      {rest.length > 0 && <Narrow forms={rest.join(" · ")} size={26} least={22} wide={98} narrow={75} hug={room} className={css.more} />}
    </>
  );
}

// ---- the sheet -------------------------------------------------------------------

function Sheet({ form: { cut, whole }, side, h, width, children }: { form: Form; side: SideNo | null; h: number; width: number; children: ReactNode }) {
  const air = useAir();
  const y = HEAD + GAP;
  const clip = outline({ y: 0, h, left: { x: 0, round: ROUND }, right: cutAt(cut, y), round: ROUND });
  return (
    <div className={css.body} style={{ top: y, height: h, width: whole }}>
      {h > 0 && <Painted width={whole} height={h} pad={30} paint={paintSheet} from={{ cut, y, h, mat: air.material("pearl"), dye: air.side(side) }} />}
      <div className={css.sheet} style={{ clipPath: h ? `path("${clip}")` : undefined }}>
        <SheetContext.Provider value={{ width, before: PAD.left, after: PAD.right + cut.lean, head: PAD.head, foot: PAD.foot }}>{children}</SheetContext.Provider>
      </div>
    </div>
  );
}

// ---- the foot --------------------------------------------------------------------

interface FootProps extends Pick<CardProps, "side" | "figure"> {
  form: Form;
  y: number;
  /** The side a score is of, where the title is something else or they are not the card's own. */
  whose: string | null;
  end: Forms | null;
  facts: NonNullable<NonNullable<CardProps["foot"]>["facts"]>;
  star: NonNullable<CardProps["stars"]>[number] | null | undefined;
  width: number;
}

/** Facts on pearl, no wider than they are; the score, or what it comes to, on all the rest. */
function Foot({ form: { cut, whole, at }, side, y, figure, whose, end, facts, star, width }: FootProps) {
  const air = useAir();
  const [told, code, made] = [useRef<HTMLDivElement>(null), useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const [{ w: toldW }, { w: codeW }, { w: madeW }] = [useBox(told), useBox(code), useBox(made)];
  const right = at(cut.high) - 30;
  const plate = !!(figure || end);
  const most = Math.round(right - madeW - (whose ? codeW + 92 : 0) - 58);
  const inkAt = facts.length || star ? Math.min(most, PAD.left + toldW + 78) : 0;
  const need = isNeed(end);
  const other = figure?.label && side ? ((3 - side) as SideNo) : side;
  const [pearl, ink] = [air.material("pearl"), air.material(need ? "call" : "ink")];
  return (
    <footer className={css.foot} style={{ top: y, height: FOOT, width: whole }}>
      {plate ? (
        <Painted width={whole} height={FOOT} pad={30} paint={paintFoot} from={{ cut, y, at: inkAt, mat: pearl, ink, lamp: need ? "#ffffff" : air.lamp, dye: whose ? air.side(other) : null, zone: codeW + 80 }} />
      ) : (
        <Painted width={whole} height={FOOT} pad={30} paint={paintFacts} from={{ cut, y, mat: pearl, dye: air.side(side) }} />
      )}
      <div className={css.facts} style={{ left: PAD.left, right: whole - (plate ? most - 34 : right) }}>
        <div ref={told} className={css.told}>
          {star && <StarLine star={star} />}
          {facts.length > 0 && <Stats items={facts} />}
        </div>
      </div>
      {plate && (
        <div className={css.total} style={{ left: inkAt ? inkAt + 58 : PAD.left, right: whole - right }}>
          {whose && (
            <span ref={code} className={css.code} style={{ color: air.side(other).on }}>
              {whose}
            </span>
          )}
          <span ref={made} className={css.made}>
            {figure && <b className={css.value}>{figure.value}</b>}
            {figure?.note && <span className={css.note}>{figure.note}</span>}
            {end && (
              <Narrow forms={end} size={42} least={26} wide={100} narrow={75} hug={inkAt ? Math.round(width * 0.6) : width} className={css.end} style={{ color: need ? "var(--air-call-on)" : undefined }}>
                {numbered}
              </Narrow>
            )}
          </span>
        </div>
      )}
    </footer>
  );
}

/** The sponsor under those who stand out: the head beside them is full. */
function TileSponsor({ form: { cut, full }, sponsor }: { form: Form; sponsor: NonNullable<CardProps["sponsor"]> }) {
  const air = useAir();
  const y = cut.high - FOOT;
  const [x, left] = [1, y / cut.high].map((part) => Math.ceil(swingAt(cut.mid, cut.lean, part)) + GAP) as [number, number];
  const width = full - left - 48;
  return (
    <div className={css.under} style={{ top: y, height: FOOT }}>
      <Painted x={x} width={full - x} height={FOOT} pad={30} paint={paintPlace} from={{ cut, y, right: full, mat: air.material("pearl") }} />
      <div className={css.place} style={{ left: left + 24, width }}>
        <SponsorMark sponsor={sponsor} width={width} height={72} />
      </div>
    </div>
  );
}
