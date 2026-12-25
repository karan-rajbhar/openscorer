"use client";

import { cn } from "~/lib/utils";
import type { FactItem, SideNo } from "../../parts";
import look from "../electric.module.css";
import { Figures } from "../letters";
import css from "./parts.module.css";
import { Plate } from "./plate";

/** Labels over figures: in a lower third one plate of them, on a card a plate for each. */
export function Facts({ label, items, layout = "row" }: { label?: string | null; items: readonly FactItem[]; layout?: "row" | "grid"; side?: SideNo | null }) {
  const grid = layout === "grid";
  const across = items.length === 4 ? 2 : Math.min(3, items.length);
  return (
    <dl aria-label={label ?? undefined} className={grid ? css.tiles : css.set} style={grid ? { gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` } : undefined}>
      {!grid && <Plate />}
      {items.map((f) => (
        <div key={f.label} data-strong={f.strong || undefined} className={css.tile}>
          {grid && <Plate kind={f.strong ? "lit" : "glass"} />}
          <dt className={cn(look.lab, css.cell, css.quiet)}>{f.label}</dt>
          <dd className={css.cell}>
            <b className={look.num}>
              <Figures>{f.value}</Figures>
            </b>
            {f.note && <span className={cn(look.lab, css.quiet)}>{f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
