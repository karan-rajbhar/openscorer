"use client";

/** Figures with their labels: in the foot of a card, as what a card is about, or on the steps of a lower third. */
import { useContext, type CSSProperties } from "react";
import { cn } from "~/lib/utils";
import type { FactItem, LookParts } from "../../parts";
import { Digits, Name } from "../letters";
import { Grown } from "./letters";
import p from "./parts.module.css";
import { OnThird, Step } from "./third";
import t from "./third.module.css";

type Props = Parameters<Extract<LookParts["Facts"], (...args: never[]) => unknown>>[0];

/** A name in the place of a figure ("Umpires") is fitted; figures are never cut. */
const Value = ({ value, size }: { value: FactItem["value"]; size: number }) =>
  /\p{L}{3}/u.test(String(value)) ? <Grown forms={String(value)} max={Math.round(size * 0.85)} min={22} className={p.words} /> : <Digits>{value}</Digits>;

/**
 * On a step. Of two rows both have the columns of the longer one, so that
 * their figures stand under each other; the shorter one ends where it ends.
 */
function OnStep({ label, items }: Props) {
  const at = useContext(OnThird)!;
  const columns = label ? Math.max(at.columns, items.length) : items.length;
  const style: CSSProperties = { gridTemplateColumns: `${label ? "150px " : ""}repeat(${columns}, minmax(0, 1fr))`, width: "100%" };
  return (
    <Step at={at} vivid={!at.quiet}>
      <dl aria-label={label ?? undefined} className={cn(t.facts, !label && t.alone)} style={style}>
        {label && <dt className={t.of}>{label}</dt>}
        {items.map((f, i) => (
          <div key={f.label} className={t.fact} style={i || !label ? undefined : { gridColumnStart: columns - items.length + 2 }}>
            <dt>
              <Name forms={f.label} max={22} min={22} />
            </dt>
            <dd>
              <Value value={f.value} size={31} />
              {f.note && <small>{f.note}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </Step>
  );
}

const InCard = ({ label, items, layout = "row" }: Props) => {
  const grid = layout === "grid";
  return (
    <dl aria-label={label ?? undefined} className={cn(p.facts, grid && p.grid)} style={grid ? { gridTemplateColumns: `repeat(${items.length === 4 ? 2 : Math.min(3, items.length)}, minmax(0, 1fr))` } : undefined}>
      {items.map((f) => (
        <div key={f.label} className={cn(p.fact, f.strong && p.strong)}>
          <dt>{f.label}</dt>
          <dd>
            <Value value={f.value} size={grid ? 64 : 34} />
            {f.note && <small>{f.note}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
};

export const Facts = (props: Props) => (useContext(OnThird) ? <OnStep {...props} /> : <InCard {...props} />);
