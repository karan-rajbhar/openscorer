"use client";

import { useContext, useRef } from "react";
import type { FactItem, LookParts, PersonMark, SideNo, TeamMark } from "../../parts";
import type { SponsorItem } from "../../../types";
import { useImageFallback } from "../../shared/use-image-fallback";
import { Painted } from "../canvas";
import { useAir } from "../colours";
import { Medal } from "../medal";
import { piece, type Ctx, type Material } from "../paint";
import { paintFrame } from "./figure-paint";
import { Told } from "./figures";
import css from "./bits.module.css";
import { RowContext, useSqueeze } from "./sheet";

/** A side's crest is its medal, everywhere. */
export const Crest = ({ team, size }: { team: TeamMark; size: number }) => <Medal team={team} size={size} />;

/** The seam between two facts: the S as a fine line. */
export const Rule = ({ h = 60, lean = 18 }: { h?: number; lean?: number }) => (
  <svg className={css.rule} width={lean + 4} height={h} aria-hidden="true">
    <path d={`M${lean + 1.5} 0C${lean + 1.5} ${h / 3} 1.5 ${(2 * h) / 3} 1.5 ${h}`} />
    <path d={`M${lean + 3} 0C${lean + 3} ${h / 3} 3 ${(2 * h) / 3} 3 ${h}`} data-lit="" />
  </svg>
);

/** Facts beside each other, a seam between two of them: the figure over its word. `low`: in a lower third, spread over all its width. */
export function Stats({ items, low = false }: { items: readonly FactItem[]; low?: boolean }) {
  const ref = useRef<HTMLDListElement>(null);
  useSqueeze(ref, items.map((f) => `${f.label} ${f.value} ${f.note ?? ""}`).join("|"));
  return (
    <dl ref={ref} className={css.stats} data-low={low ? "" : undefined}>
      {items.map((f, i) => (
        <div key={f.label} className={css.stat}>
          {i > 0 && <Rule h={low ? 50 : 58} />}
          <span className={css.fact}>
            <dt>{f.label}</dt>
            <dd data-words={typeof f.value === "string" && /\p{L}{2}/u.test(f.value) ? "" : undefined}>
              <b>{typeof f.value === "string" ? <Told text={f.value} /> : f.value}</b>
              {f.note && <span>{f.note}</span>}
            </dd>
          </span>
        </div>
      ))}
    </dl>
  );
}

const ONE: Partial<Record<string, string>> = { Fours: "Four", Sixes: "Six", Maidens: "Maiden" };

/** On ink beside a figure, two over each other: "28 balls", "3 fours", "121.4 strike rate". */
function Pairs({ label, items, note }: { label?: string | null; items: readonly FactItem[]; note: string | null }) {
  const [, number, word] = /^([\d.]+) (.+)$/.exec(note ?? "") ?? [];
  const all = [...(number ? [{ label: word!, value: number }] : []), ...items];
  return (
    <dl aria-label={label ?? undefined} className={css.pairs}>
      {all.map((f) => (
        <div key={f.label}>
          <dd>{f.value}</dd>
          <dt>{(String(f.value) === "1" && ONE[f.label]) || f.label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** One person: a coin as the crests are, with their photo in it. Without one: somebody in a cap against the light, in the side's colours. */
export function Portrait({ person, width, height }: { person: PersonMark; width: number; height: number }) {
  const air = useAir();
  const { show, onError } = useImageFallback(person.photo);
  const size = Math.min(width, height);
  const u = size / 116;
  const inset = (size < 70 ? 9 : 11) * u;
  return (
    <span className={css.portrait} style={{ width: size, height: size }}>
      <Painted width={size} height={size} pad={Math.ceil(14 * u + 16)} paint={paintFrame} from={{ r: size / 2, dye: air.side(person.side), figure: !show }} />
      {show && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.photo!} alt="" onError={onError} style={{ left: inset, top: inset, width: size - 2 * inset, height: size - 2 * inset }} />
      )}
    </span>
  );
}

/** A sponsor's logo, or their name in the look's letters. */
export function SponsorMark({ sponsor, width, height, size = 27 }: { sponsor: SponsorItem; width: number; height: number; size?: number }) {
  const { show, onError } = useImageFallback(sponsor.logoUrl);
  const lines = sponsor.name.length * size * 0.52 > width * 1.75 ? 3 : 2;
  return (
    <span className={css.sponsor} style={{ width, height }}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl!} alt={sponsor.name} onError={onError} />
      ) : (
        <span className={css.sponsorName} style={{ fontSize: lines > 2 ? Math.max(22, size * 0.8) : size, fontStretch: lines > 2 ? "78%" : undefined, WebkitLineClamp: lines }}>
          {sponsor.name}
        </span>
      )}
    </span>
  );
}

function paintBoard(ctx: Ctx, { w, h, mat }: { w: number; h: number; mat: Material }) {
  const lean = Math.min(40, h * 0.24);
  const end = { lean, y: 0, h };
  piece(ctx, { y: 0, h, left: { mid: lean / 2, ...end }, right: { mid: w - lean / 2, ...end }, round: 10 }, mat);
}

/** On a plate of pearl, both its ends cut. What it throws on the sheet needs a little of its place. */
export function Sponsor({ sponsor, width, height }: { sponsor: SponsorItem; width: number; height: number }) {
  const air = useAir();
  const h = height - 14;
  return (
    <span className={css.board} style={{ width, height: h, margin: "6px 0 8px" }}>
      <Painted width={width} height={h} pad={26} paint={paintBoard} from={{ w: width, h, mat: air.material("pearl") }} />
      <SponsorMark sponsor={sponsor} width={width - 110} height={h - 40} size={Math.min(60, Math.max(26, h * 0.26))} />
    </span>
  );
}

export const Facts: LookParts["Facts"] = function Facts({ label, items, layout = "row", side = null }) {
  const third = useContext(RowContext);
  if (layout === "grid") return <Grid items={items} side={side} />;
  if (third?.ink) return <Pairs label={label} items={items} note={third.note} />;
  return (
    <div className={css.row} style={{ minWidth: third?.width }}>
      {label && <span className={css.over}>{label}</span>}
      {label && <Rule h={50} />}
      <Stats items={items} low={!!third} />
    </div>
  );
};

/** A card that is about them: large, three in a row, a seam between two of them. */
function Grid({ items, side }: { items: readonly FactItem[]; side: SideNo | null }) {
  const columns = items.length === 4 ? 2 : Math.min(3, items.length);
  return (
    <dl className={css.grid} style={{ gridTemplateColumns: `repeat(${columns}, auto)`, "--line": side ? `var(--air-side${side}-line)` : "var(--air-text)" } as React.CSSProperties}>
      {items.map((f, i) => (
        <div key={f.label} className={css.cell} data-strong={f.strong ? "" : undefined} data-under={i >= columns ? "" : undefined}>
          {i % columns > 0 && <Rule h={104} lean={30} />}
          <span className={css.fact}>
            <dt>{f.label}</dt>
            <dd>
              <b>{f.value}</b>
              {f.note && <span>{f.note}</span>}
            </dd>
          </span>
        </div>
      ))}
    </dl>
  );
}
