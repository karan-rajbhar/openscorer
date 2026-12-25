"use client";

import { Children, isValidElement, useContext, useRef, type CSSProperties, type ReactNode } from "react";
import type { FactItem, LookParts, SideNo, TeamMark, ThirdProps } from "../../parts";
import { ballText, CANVAS, overBall, SAFE, thirdAnchor } from "../../shared";
import { useImageFallback } from "../../shared/use-image-fallback";
import { Painted } from "../canvas";
import { useMoves } from "../change";
import { useAir, type Dye } from "../colours";
import { Medal } from "../medal";
import { Narrow } from "../narrow";
import { outline } from "../paint";
import { Ball } from "../said";
import saidCss from "../said.module.css";
import { Facts } from "./bits";
import { isNeed, numbered } from "./card";
import { RowContext, useBox } from "./sheet";
import { leanOf, paintPhoto, paintShare, paintThird, photoShape } from "./third-paint";
import css from "./third.module.css";

/** How high the ink is, alone and with pearl under it; and that, where it is one line of words. */
const HIGH = { alone: 106, ink: 98, pearl: 84, words: 64 } as const;
/** From the last letter of the name to the seam of its silk, and from there to the figure. */
const SILK = 44;
const TAIL = 92;

/** What stands under a title, where that is one line of facts, or one of words. */
const factsOf = (lines: readonly ReactNode[]) => (lines.length === 1 && isValidElement<{ label?: string | null; items: readonly FactItem[] }>(lines[0]) && lines[0].type === Facts ? lines[0].props : null);
const noteOf = (lines: readonly ReactNode[]) => (lines.length === 1 && isValidElement<{ text: string }>(lines[0]) && lines[0].type === Note ? lines[0].props.text : null);

/**
 * What stands on ink, beside the name, and what under it. Two lines of facts:
 * this innings and the other. One or two short facts need no second row.
 * Somebody who has done nothing yet stands there with the first of their
 * figures of the tournament.
 */
function settle(children: ReactNode, figure: ThirdProps["figure"]): { figure: ThirdProps["figure"]; of?: string | null; upper: ReactNode; lower: ReactNode[] } {
  const lines = Children.toArray(children);
  const facts = factsOf(lines);
  if (figure && (lines.length > 1 || (facts && facts.items.length < 3 && facts.items.every((f) => !f.note && String(f.value).length < 8)))) return { figure, upper: lines[0], lower: lines.slice(1) };
  const [first, ...rest] = facts?.label ? facts.items : [];
  if (!figure && first && rest.length > 1) return { figure: { value: String(first.value), note: first.label }, of: facts!.label, upper: null, lower: [<Facts key="rest" items={rest} />] };
  return { figure, upper: null, lower: lines };
}

/** A side as letters and silk; somebody who is out: in the colour of a wicket. */
function useDye(side: SideNo | null, tone: ThirdProps["tone"]): Dye {
  const air = useAir();
  if (tone !== "wicket") return air.side(side);
  const { face } = air.material("wicket");
  return { silk: face[1], trim: "#ffffff", live: face[1], on: "#ffffff", strip: face[1] };
}

export function Third({ label, layout, side, tone = "plain", eyebrow, title, figure: given, person, crest, children }: ThirdProps) {
  const air = useAir();
  const moves = useMoves();
  const dye = useDye(side, tone);
  const { show, onError } = useImageFallback(person?.photo);
  const [words, made, row] = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const [{ w: wordsW }, { w: madeW }, { w: rowW }] = [useBox(words), useBox(made), useBox(row)];

  const { figure, of, upper, lower } = settle(children, given);
  // What is needed stands on the one bright field there is.
  const note = noteOf(lower);
  const need = !!note && isNeed(note);
  const high = note && note.length < 72 ? HIGH.words : HIGH.pearl;
  const h = lower.length ? HIGH.ink + high : HIGH.alone;
  const ink = lower.length ? HIGH.ink : h;
  const lean = leanOf(h);

  // At its left end the photo, or the crest; beside a photo that stands on the other end.
  const photo = show ? Math.round(h * 1.08) : null;
  const medal = crest ? (show ? 118 : Math.min(150, h + 24)) : 0;
  const x = crest && !show ? 38 : 0;
  const from = show ? photo! + lean / 2 + 26 : crest ? medal + 26 : 40;
  const under = show ? photo! + 26 : from;
  const most = layout === "compact" ? 1160 : 1480;
  const last = show && crest ? 104 : 34;
  const beside = madeW ? TAIL + madeW : 0;
  const room = Math.floor(most - from - SILK - beside - last - lean);
  // As wide as its name and figure need it, and what stands under them.
  const sides = under + 40 + lean;
  const base = Math.max(figure || lower.length ? 700 : 520, from + wordsW + SILK + (beside || 60) + last + lean / 2);
  const width = Math.round(Math.max(base, lower.length ? sides + rowW : 0));

  return (
    <section aria-label={label} className={css.third} data-still={moves ? undefined : ""} style={{ ...thirdAnchor(layout), width, height: h }}>
      <div className={css.plate}>
        <Painted width={width} height={h} pad={36} paint={paintThird} from={{ x, w: width, h, ink, photo, zone: from - x + wordsW + SILK, dye, mat: { ink: air.material("ink"), pearl: air.material("pearl"), call: need ? air.material("call") : null }, lamp: air.lamp }} />
        {show && photo && (
          <>
            <span className={css.photo} style={{ clipPath: `path("${outline(photoShape(photo, h))}")` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={person!.photo!} alt="" onError={onError} style={{ width: photo + lean / 2, height: photo + lean / 2, top: -(photo + lean / 2 - h) * 0.4, background: air.side(side).silk }} />
            </span>
            <Painted width={photo + lean} height={h} paint={paintPhoto} from={{ at: photo, h }} />
          </>
        )}
      </div>
      <div ref={words} className={css.words} style={{ left: from, height: ink - 3, maxWidth: room, color: dye.on }} data-light={dye.on === "#ffffff" ? undefined : ""}>
        {eyebrow && <Narrow forms={shorter(eyebrow, crest)} size={24} least={22} wide={96} narrow={75} hug={room} className={css.eyebrow} />}
        <Narrow forms={title} size={eyebrow ? 50 : 56} least={38} wide={100} narrow={77} hug={room} className={css.title}>
          {tone === "plain" && !person ? numbered : undefined}
        </Narrow>
      </div>
      {(figure || upper) && (
        <div ref={made} className={css.made} style={{ right: last + lean / 2, height: ink - 2 }}>
          {figure && <b className={css.value}>{figure.value}</b>}
          {upper ? <RowContext.Provider value={{ note: figure?.note ?? null, ink: true, width: 0 }}>{upper}</RowContext.Provider> : figure?.note && <Aside text={figure.note} of={of} />}
        </div>
      )}
      {lower.length > 0 && (
        <div className={css.under} data-need={need ? "" : undefined} style={{ left: under, top: ink + 2, height: high - 4 }}>
          <div ref={row} className={css.row} style={{ maxWidth: most - sides }}>
            <RowContext.Provider value={{ note: null, ink: false, width: Math.floor(base - sides) }}>{lower}</RowContext.Provider>
          </div>
        </div>
      )}
      {crest && (
        <span className={css.medal} style={show ? { right: -30 + lean / 4, top: -26 } : { left: 0, top: (h - medal) / 2 }}>
          <Medal team={crest} size={medal} />
        </span>
      )}
    </section>
  );
}

/** What stands over a title: without its second half, with the side's code. */
const shorter = (text: string, crest: TeamMark | null | undefined) => {
  const [one] = text.split(" · ") as [string];
  return [...new Set([text, one, crest && one === crest.name ? crest.code : one])];
};

/** "28 balls" in two lines beside a figure: the number over its word. Or its word over what it is of: "Runs, this tournament". */
function Aside({ text, of }: { text: string; of?: string | null }) {
  const [, number, word] = of ? [null, text, of] : (/^([\d.]+) (\S+)$/.exec(text) ?? []);
  return (
    <span className={css.aside} data-words={of ? "" : undefined}>
      {number ? (
        <>
          <b>{number}</b> {word}
        </>
      ) : (
        text
      )}
    </span>
  );
}

/** Chips as large as their number allows. */
export const Balls: LookParts["Balls"] = ({ tokens, toCome = 0, size = "third" }) => {
  const row = useContext(RowContext);
  const all = tokens.length + toCome;
  const [most, gap] = size === "card" ? [94, 16] : [54, 10];
  const room = size === "card" ? 880 : Math.min(1000, row?.width ?? 1000);
  const chip = Math.max(40, Math.min(most, Math.floor(room / all) - gap));
  const shown = tokens.slice(-Math.floor(room / (chip + gap)));
  return (
    <ol aria-label="Balls" className={css.balls} data-card={size === "card" ? "" : undefined} style={{ gap }}>
      {shown.map((token, i) => (
        <li key={i} style={{ "--no": i } as CSSProperties}>
          <Ball text={ballText(overBall(token))} size={chip} />
        </li>
      ))}
      {Array.from({ length: toCome }, (_, i) => (
        <li key={`to-come-${i}`} style={{ "--no": shown.length + i } as CSSProperties}>
          <span className={saidCss.dent} style={{ width: chip, height: chip }} />
        </li>
      ))}
    </ol>
  );
};

/** Two parts of one whole, the S between them. A small part keeps the room its words need. */
export const Share: LookParts["Share"] = ({ part, left, right, size = "third" }) => {
  const row = useContext(RowContext);
  const box = useRef<HTMLDivElement>(null);
  const [one, two] = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const [{ w: full }, { w: oneW }, { w: twoW }] = [useBox(box), useBox(one), useBox(two)];
  const air = useAir();
  const card = size === "card";
  const h = card ? 76 : 56;
  const same = left.side === right.side;
  const colours = [air.side(left.side).strip, same ? air.material("ink").face[1] : air.side(right.side).strip] as const;
  const at = Math.round(Math.min(Math.max((full * part) / 100, oneW + 24), full - twoW - 24));
  const letters = (side: SideNo | null, other = false) => ({ color: other ? "var(--air-ink-on)" : `var(--air-side${side ?? 0}-strip-on)` });
  return (
    <div ref={box} className={css.share} data-card={card ? "" : undefined} style={{ width: card ? "100%" : Math.max(720, row?.width ?? 0), height: h }}>
      {full > 0 && <Painted width={full} height={h} pad={4} paint={paintShare} from={{ w: full, h, at, one: colours[0], two: colours[1] }} />}
      <span ref={one} className={css.part} style={letters(left.side)}>
        {left.label} <b>{left.value}</b>
      </span>
      <span ref={two} className={css.part} data-last="" style={letters(right.side, same)}>
        {right.label} <b>{right.value}</b>
      </span>
    </div>
  );
};

export const Note: LookParts["Note"] = ({ text }) => <p className={css.note}>{isNeed(text) ? numbered(text) : text}</p>;

/** A producer's words over the whole width, as high as the bar. */
export const Line: LookParts["Line"] = ({ label, badge, text, place, layout }) => {
  const air = useAir();
  const moves = useMoves();
  const tab = useRef<HTMLSpanElement>(null);
  const { w } = useBox(tab);
  const compact = layout === "compact";
  const anchor: CSSProperties = place === "bar" ? (layout === "top" ? { left: SAFE.x, top: 34 } : { left: SAFE.x, bottom: 34 }) : thirdAnchor(layout);
  const width = CANVAS.width - SAFE.x - (place === "third" && compact ? Number(anchor.left) : SAFE.x);
  const from = badge ? w + 40 + SILK + 78 : 44;
  return (
    <section aria-label={label} className={css.third} data-still={moves ? undefined : ""} style={{ ...anchor, width, height: 88 }}>
      <div className={css.plate}>
        <Painted width={width} height={88} pad={36} paint={paintThird} from={{ x: 0, w: width, h: 88, ink: 88, photo: null, zone: badge ? w + 40 + 34 : 0, dye: air.side(null), mat: { ink: air.material("ink"), pearl: air.material("pearl"), call: null }, lamp: air.lamp }} />
      </div>
      {badge && (
        <span ref={tab} className={css.badge}>
          {badge}
        </span>
      )}
      <Narrow forms={text} size={42} least={26} wide={98} narrow={75} className={css.said} style={{ left: from, right: 60 }} />
    </section>
  );
};
