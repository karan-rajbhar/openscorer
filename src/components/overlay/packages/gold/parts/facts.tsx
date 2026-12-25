"use client";

import { Fragment } from "react";
import { cn } from "~/lib/utils";
import type { FactItem, LookParts } from "../../parts";
import css from "./parts.module.css";

const Value = ({ fact }: { fact: FactItem }) => (
  <dd>
    <b>{fact.value}</b>
    {fact.note && <small>{fact.note}</small>}
  </dd>
);

/** In a row one after the other with a hair along the cut between two of them; as many of them as have room. In a grid what a card is about. */
export const Facts: LookParts["Facts"] = ({ label, items, layout = "row" }) => {
  if (layout === "grid") {
    const across = items.length <= 4 ? items.length : Math.ceil(items.length / 2);
    return (
      <dl aria-label={label ?? undefined} className={css.grid} style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        {items.map((f) => (
          <div key={f.label} className={cn(f.strong && css.strong)}>
            <dt>{f.label}</dt>
            <Value fact={f} />
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl aria-label={label ?? undefined} className={css.facts}>
      {label && <dt className={css.factsLabel}>{label}</dt>}
      {items.map((f, i) => (
        <Fragment key={f.label}>
          <div className={cn(css.fact, (i > 0 || label) && css.after, f.strong && css.strong)}>
            <dt>{f.label}</dt>
            <Value fact={f} />
          </div>
        </Fragment>
      ))}
    </dl>
  );
};
