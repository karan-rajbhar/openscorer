"use client";

import { Fragment, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { FactItem, SideNo, ThirdProps } from "../../parts";
import look from "../electric.module.css";
import css from "./parts.module.css";
import { Plate } from "./plate";

export interface FactsProps {
  label?: string | null;
  items: readonly FactItem[];
  layout?: "row" | "grid";
  side?: SideNo | null;
}

/** Figures lean, a word among them ("c Shah b Khan") stands upright and smaller. */
const Value = ({ children: value, size }: { children: string | number; size: number }) =>
  /^\D{3}/.test(String(value)) ? (
    <b className={look.name} style={{ fontSize: Math.min(34, size) }}>
      {value}
    </b>
  ) : (
    <b className={look.num} style={{ fontSize: size }}>
      {value}
    </b>
  );

interface Column {
  top?: string | null;
  value: string | number;
  unit?: string | null;
  size?: number;
}

/** What all of them are of stands over the first: "This innings" over "34 28 balls", "This tournament" over "7 matches". */
function columnsOf(label: FactsProps["label"], items: readonly FactItem[], lead: ThirdProps["figure"]): Column[] {
  const all = items.map((f): Column => ({ top: f.label, value: f.value, unit: f.note }));
  if (lead) return [{ top: label ?? lead.note, value: lead.value, unit: label && lead.note, size: 62 }, ...all];
  const [first, ...rest] = all;
  return label && first ? [{ ...first, top: label, unit: [first.top, first.unit].filter(Boolean).join(" ") }, ...rest] : all;
}

/** In a lower third: one line of figures, their names over them. `lead`: the figure it is all about. */
export const FactRow = ({ label, items, lead }: FactsProps & { lead?: ThirdProps["figure"] }) => (
  <dl aria-label={label ?? undefined} className={css.set}>
    {columnsOf(label, items, lead).map(({ top, value, unit, size = 46 }, i) => (
      <Fragment key={`${i}${top}`}>
        {i > 0 && <i aria-hidden="true" className={css.rule} />}
        <div className={css.column}>
          <dt className={cn(look.lab, css.quiet)}>{top}</dt>
          <dd>
            <Value size={size}>{value}</Value>
            {unit && (
              <span className={cn(look.lab, css.quiet)} style={{ fontSize: 24 }}>
                {unit}
              </span>
            )}
          </dd>
        </div>
      </Fragment>
    ))}
  </dl>
);

export function Facts({ layout = "row", ...facts }: FactsProps) {
  if (layout === "row") return <FactRow {...facts} />;
  const { label, items } = facts;
  // On a card each has a plate of its own.
  const across = items.length === 4 ? 2 : Math.min(3, items.length);
  return (
    <dl aria-label={label ?? undefined} className={css.tiles} style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
      {items.map((f, i) => (
        <div key={f.label} className={css.fold} data-lit={f.strong || undefined} style={{ "--i": i } as CSSProperties}>
          <Plate kind={f.strong ? "lit" : "glass"} />
          <dt className={cn(look.lab, css.quiet)}>{f.label}</dt>
          <dd>
            <Value size={64}>{f.value}</Value>
            {f.note && <span className={cn(look.lab, css.quiet)}>{f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
