"use client";

/**
 * A card: a sheet of midnight glass with one corner taken off by the cut. Its
 * head is a field of the side's enamel with their crest, the score stands on
 * the same plate as in the bar, and what it comes to stands in the foot.
 */

import { createContext, memo, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { CardFoot, CardProps, Forms, SideNo, StarMark } from "../../parts";
import { Fit, nameForms, Numbers } from "../../shared";
import { g, inkOf } from "../colours";
import { Crest } from "../crest";
import { Art, enamel, glass, slab, SPOT } from "../draw";
import { inTwo, Name } from "../letters";
import { Root } from "../root";
import { apart, Figure, Ticked } from "./figure";
import css from "./parts.module.css";
import { Blade } from "./portrait";
import { Sponsor } from "./sponsor";

const WIDTH = { wide: 1656, mid: 1480, slim: 1040 } as const;
/** The head, and how far the plate stands out over it and under it. */
const HEAD = 130;
const PLATE = { top: -14, foot: 136 };
/** The corner that the cut takes off, and how wide that is. */
const CORNER = { height: 150, width: 70 };

/** How far a row that stands out goes past its table, px: over the card's edges, or not into the table beside it. */
export const Beyond = createContext({ left: 14, right: 22 });
const EDGE = 84;

type Plate = NonNullable<CardProps["figure"]>;

/** Of a digit, a point, a letter: about how wide they are, for a size of one. */
const wide = (text: string, letter: number) => [...text].reduce((sum, c) => sum + (/\d/.test(c) ? 0.5 : /[.\s-]/.test(c) ? 0.27 : letter), 0);

/** What stands beside the figure takes two lines where it is more than a word. */
const TWO = 116;

function plateWidth({ value, note, label }: Plate): number {
  const [number, words] = note ? apart(note) : [null, ""];
  const beside = Math.max(number ? wide(number, 0.5) * 46 : 0, Math.min(TWO, wide(words, 0.66) * 24), wide(label ?? "", 0.7) * 26);
  return Math.round(Math.min(620, 150 + wide(value, 0.5) * 98 + (/^\d+-\d+$/.test(value) ? 24 : 0) + beside));
}

const Head = memo(function Head({ width, side, cut, plate }: { width: number; side: SideNo | null; cut: number; plate: number | null }) {
  const [x0, x1] = [-34, width + 4];
  const m = HEAD / 2;
  const field = plate === null ? x1 : cut;
  return (
    <Art box={[-70, -40, width + 140, 220]}>
      {(pen) => (
        <>
          <path d={slab(x0, x1, 10, HEAD + 6)} opacity={0.5} filter={pen.soft(9)} />
          {pen.double(x0, 0, HEAD, -1, { w: 3.2, gap: 3.6, hair: 1.4 })}
          {plate === null && pen.double(x1, 0, HEAD, 1, { w: 3.2, gap: 3.6, hair: 1.4 })}
          <path d={slab(x0 - 1, x1 + 1, -1.5, HEAD + 1.5)} fill={g("gap")} />
          {glass(pen, slab(x0, x1, 0, HEAD), 0, HEAD)}
          {enamel(pen, side, x0, field, 0, HEAD, m)}
          {[[field - 420, 150], [field - 230, 30], [field - 130, 74]].map(([from, w]) => (
            <path key={from} d={slab(from!, from! + w!, 0, HEAD)} fill="#fff" opacity={0.07} />
          ))}
          {plate !== null &&
            [[0, 3], [11, 8], [25, 5], [36.5, 2.6]].map(([from, w], i) => <path key={from} d={slab(field + from!, field + from! + w!, 0, HEAD)} fill={i ? inkOf(side)("glow") : g("gap")} />)}
          <path d={slab(x0, x1, 0, 1.8)} transform={`translate(${m * 0.466} 0)`} fill={pen.over(x0, x1, [[0, "#fff", 0.8], [0.2, g("lit"), 0.6], [0.42, "#fff"], [0.7, g("lit"), 0.5], [1, "#fff", 0.75]])} />
          <ellipse cx={width * 0.4} cy={1} rx={150} ry={2.8} fill={pen.spot(SPOT)} />
          <path d={slab(x0, x1, HEAD - 4.6, HEAD, m)} fill={g("gap")} opacity={0.7} />
          <path d={slab(x0, x1, HEAD - 2.6, HEAD, m)} fill={pen.keel(x0, x1, [0.24, 0.62])} />
        </>
      )}
    </Art>
  );
});

const Ground = memo(function Ground({ from, to }: { from: number; to: number }) {
  const { top, foot } = PLATE;
  const lamp = (from + to) / 2 + 12;
  const face = slab(from + 1, to - 1, top + 4, foot - 3.6);
  return (
    <Art box={[from - 60, top - 30, to - from + 120, foot - top + 60]}>
      {(pen) => (
        <>
          <path d={slab(from - 14, to + 10, top + 8, foot + 6)} opacity={0.65} filter={pen.soft(10)} />
          {pen.double(from, top, foot, -1, { w: 3.8, gap: 4, hair: 1.6 })}
          {pen.double(to, top, foot, 1, { w: 3.8, gap: 4, hair: 1.6 })}
          <path d={slab(from - 1, to + 1, top, foot)} fill={pen.over(from, to, [[0, g("steel-2")], [0.14, g("steel-1")], [0.3, g("metal-4")], [0.42, g("metal-1")], [0.48, "#fff"], [0.54, g("metal-1")], [0.66, g("metal-4")], [0.84, g("steel-1")], [1, g("steel-2")]])} />
          <path d={slab(from, to, top + 2.8, foot - 2.6)} fill={g("gap")} />
          <path d={face} fill={g("night")} />
          <path d={face} fill={pen.round(lamp, top - 2, 250, [[0, g("lamp-0"), 0.85], [0.2, g("lamp-0"), 0.42], [0.55, g("lamp-1"), 0.26], [1, g("lamp-1"), 0]], 0.52)} />
          <path d={slab(to - 92, to - 38, top + 4, foot - 3.6)} fill={pen.over(to - 112, to - 18, [[0, g("lit"), 0], [0.5, g("lit"), 0.09], [1, g("lit"), 0]])} />
          <ellipse cx={lamp} cy={top + 1.4} rx={120} ry={3} fill={pen.spot(SPOT)} />
        </>
      )}
    </Art>
  );
});

/** The score, and what it is out of: "18.4" over "overs". */
function Score({ value, note, label }: Plate) {
  const [number, words] = note ? apart(note) : [null, null];
  return (
    <div className={css.score} style={{ fontSize: value.length > 9 ? 52 : value.length > 6 ? 84 : 98 }}>
      <Figure value={value} />
      {(note || label) && (
        <span className={css.under}>
          {label && <em>{label}</em>}
          {number && <b>{number}</b>}
          {words && <span style={{ maxWidth: TWO + 8 }}>{words}</span>}
        </span>
      )}
    </div>
  );
}

/** What the card is: on one line, or on two where even its shortest form has no room (two long names, beside a score). */
function Title({ forms, room, max }: { forms: Forms; room: number; max: number }) {
  const last = [forms].flat().at(-1)!;
  const lines = wide(last, 0.56) * 36 > room ? inTwo(last) : [];
  if (lines.length < 2) return <Name forms={forms} max={max} min={36} wide={84} className={css.title} />;
  return lines.map((line) => <Name key={line} forms={line} max={40} min={30} wide={76} className={css.title} />);
}

/** The sheet under everything: from behind the head to the foot, whose lower right corner the cut takes off. */
const Sheet = ({ top, foot }: { top: number; foot: boolean }) => (
  <div className={css.sheet} style={{ top }}>
    <div className={css.shadow} />
    <div className={css.pane} style={{ clipPath: `polygon(0 0, 100% 0, 100% calc(100% - ${CORNER.height}px), calc(100% - ${CORNER.width}px) 100%, 0 100%)` }}>
      <span className={css.light} />
      {foot && <span className={css.well} />}
      <span className={css.edges} />
    </div>
    <Art box={[0, 0, 110, CORNER.height + 20]} style={{ left: "auto", right: 0, top: "auto", bottom: -10 }}>
      {(pen) => pen.double(75, 10, CORNER.height + 10, 1, { w: 4, gap: 4, hair: 1.6 })}
    </Art>
  </div>
);

/** A few facts, who was the best of the match, and at the end what it comes to. */
function Foot({ facts = [], end, star }: CardFoot & { star?: StarMark }) {
  const said = [end ?? []].flat();
  return (
    <footer className={css.foot}>
      <div className={css.footFacts}>
        {star && (
          <span className={css.footFact}>
            <span>{star.label}</span>
            <Name forms={nameForms(star.person.name)} max={36} min={26} style={{ flex: `0 0 ${Math.min(380, star.person.name.length * 22 + 14)}px` }} />
            <b>{star.value}</b>
            {star.note && <small>{star.note}</small>}
          </span>
        )}
        {facts.map((f) => (
          <span key={f.label} className={css.footFact}>
            <span>{f.label}</span>
            {/^[\d.]/.test(String(f.value)) ? <b>{f.value}</b> : <strong>{f.value}</strong>}
            {f.note && <small>{f.note}</small>}
          </span>
        ))}
      </div>
      {said.length > 0 && (
        // Its numbers are larger than its words: a little room for each.
        <Fit forms={said.map((text) => text.replace(/\d/g, "$&\u2009"))} max={36} min={said.length > 1 ? 30 : 24} className={css.end} style={{ flexBasis: said[0]!.length * 22 + 30, maxWidth: facts.length || star ? "60%" : undefined }}>
          {(form) => <Numbers text={said[form]!} />}
        </Fit>
      )}
    </footer>
  );
}

interface ShellProps extends Omit<CardProps, "stars" | "figure"> {
  width: number;
  figure?: CardProps["figure"];
  star?: StarMark;
  /** In the place of the crest: a photo, larger. */
  lead?: ReactNode;
  /** Where the words of the head begin. */
  from?: number;
  beyond?: { left: number; right: number };
}

export function Shell({ label, side, width, eyebrow, title, sub, crest, figure, star, foot, sponsor, lead, from = crest ? 158 : 40, beyond = { left: EDGE, right: EDGE }, size, children }: ShellProps) {
  const over = sponsor ? 80 : crest || lead ? 62 : eyebrow ? 44 : 14;
  const plate = figure ? width + 28 - plateWidth(figure) : null;
  const cut = plate === null ? width : plate - (size === "slim" ? 86 : 130);
  const last = !!foot || !!star;
  const ink = inkOf(side);
  const plateOf = sponsor && (sponsor.logoUrl ? 236 : Math.round(Math.min(460, Math.max(236, sponsor.name.length * 12 + 64))));
  return (
    <Root label={label}>
      <div className={css.veil} />
      <div className={css.frame}>
        <div className={cn(css.card, size === "wide" && css.wide)} style={{ width, left: crest || lead ? Math.min(16, (1708 - width) / 2) : 0, paddingTop: over }}>
          <Sheet top={over + HEAD / 2} foot={last} />
          <header className={css.head} style={{ height: HEAD, color: ink("ink") }}>
            <div className={css.ground}>
              <Head width={width} side={side} cut={cut} plate={plate} />
            </div>
            {eyebrow && (
              <div className={css.eyebrow} style={{ left: from, width: width - from - (plateOf ? plateOf - 4 : 20) }}>
                <Ticked forms={eyebrow} max={26} min={22} two />
              </div>
            )}
            <div className={css.titles} style={{ left: from, width: cut - from - (plate === null ? 40 : 60) }}>
              <Title forms={title} room={cut - from - (plate === null ? 40 : 60)} max={sub ? 66 : 74} />
              {sub && <Ticked forms={sub} max={27} min={22} className={css.sub} />}
            </div>
            {figure && (
              <div className={css.plate} style={{ "--from": `${plate!}px` } as CSSProperties}>
                <Ground from={plate!} to={width + 28} />
                <div className={css.onPlate} style={{ left: plate! + 12, width: width + 28 - plate! - 24 }}>
                  <Score {...figure} />
                </div>
              </div>
            )}
            {crest && !lead && (
              <div className={css.headCrest}>
                <Crest team={crest} size={244} />
              </div>
            )}
            {lead}
            {sponsor && (
              <div className={css.headSponsor}>
                <Sponsor sponsor={sponsor} width={plateOf!} height={56} />
              </div>
            )}
          </header>
          <div className={css.body}>
            <Beyond.Provider value={beyond}>{children}</Beyond.Provider>
          </div>
          {last && <Foot {...foot} star={star} />}
        </div>
      </div>
    </Root>
  );
}

/** Those who stand out, with their photos: one blade from top to foot, or two parts of it. */
const Stars = ({ stars }: { stars: readonly StarMark[] }) => (
  <div className={cn(css.stars, stars.length === 1 && css.alone)}>
    <div className={css.lean}>
      {stars.map((s) => (
        <Blade key={s.person.name} person={s.person} className={css.star}>
          <span className={css.starName}>
            {s.label && <small>{s.label}</small>}
            <span>
              <Name forms={nameForms(s.person.name).slice(-1)} max={30} min={22} />
              <b>{s.value}</b>
            </span>
          </span>
        </Blade>
      ))}
    </div>
  </div>
);

export function Card({ size = "mid", stars = [], children, ...card }: CardProps) {
  const seen = size === "mid" ? stars.filter((s) => s.person.photo).slice(0, 2) : [];
  const star = seen.length ? undefined : stars.find((s) => s.label);
  return (
    <Shell {...card} size={size} width={seen.length ? WIDTH.wide : WIDTH[size]} star={star} beyond={size === "wide" ? { left: 14, right: 22 } : { left: EDGE, right: seen.length ? 36 : EDGE }}>
      {seen.length ? (
        <div className={css.withStars}>
          <div>{children}</div>
          <Stars stars={seen} />
        </div>
      ) : (
        children
      )}
    </Shell>
  );
}
