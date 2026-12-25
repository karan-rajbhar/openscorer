"use client";

/** Figures with their labels: in the foot of a card, in a lower third, or as what a card is about. */
import { cn } from "~/lib/utils";
import type { FactItem, LookParts } from "../../parts";
import { Digits } from "../letters";
import { Grown } from "./letters";
import p from "./parts.module.css";

/** A name in the place of a figure ("Umpires") is fitted; figures are never cut. */
const Value = ({ value, size }: { value: FactItem["value"]; size: number }) =>
  /[a-z]{3}/i.test(String(value)) ? <Grown forms={String(value)} max={Math.round(size * 0.85)} min={24} className={p.words} /> : <Digits>{value}</Digits>;

export const Facts: LookParts["Facts"] = ({ label, items, layout = "row" }) => (
  <dl aria-label={label ?? undefined} className={cn(p.facts, layout === "grid" && p.grid)} style={layout === "grid" ? { gridTemplateColumns: `repeat(${items.length === 4 ? 2 : Math.min(3, items.length)}, minmax(0, 1fr))` } : undefined}>
    {label && (
      <div className={p.factsOf}>
        <dt>{label}</dt>
      </div>
    )}
    {items.map((f) => (
      <div key={f.label} className={cn(p.fact, f.strong && p.strong)}>
        <dt>{f.label}</dt>
        <dd>
          <Value value={f.value} size={layout === "grid" ? 64 : 34} />
          {f.note && <small>{f.note}</small>}
        </dd>
      </div>
    ))}
  </dl>
);
