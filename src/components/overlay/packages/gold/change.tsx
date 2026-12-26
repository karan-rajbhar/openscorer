"use client";

/** What happens when something changes: the old leaves while the new comes in. When a thing first appears nothing moves but the whole of it. */

import { useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import css from "./gold.module.css";
import { Shine } from "./letters";

/** `value`, and the last one there was before its `id` changed. */
function useChange<T>(id: string, value: T) {
  const text = JSON.stringify(value);
  const [seen, setSeen] = useState<{ id: string; text: string; value: T; before: { id: string; value: T } | null; moved: boolean }>({ id, text, value, before: null, moved: false });
  if (seen.id !== id) setSeen({ id, text, value, before: { id: seen.id, value: seen.value }, moved: true });
  else if (seen.text !== text) setSeen({ ...seen, text, value });
  return { before: seen.before, moved: seen.moved, over: () => setSeen((now) => ({ ...now, before: null })) };
}

/** `slide`: along the row, as a batter goes; `wipe`: a cut runs over the line; `rise`: a tab comes up from behind its edge. */
export function Swap<T>({ id, value, by, children }: { id: string; value: T; by: "slide" | "wipe" | "rise"; children: (value: T) => ReactNode }) {
  const { before, moved, over } = useChange(id, value);
  return (
    <>
      {before && (
        <div key={`gone-${before.id}`} aria-hidden="true" className={cn(css.layer, css[`${by}Out`])} onAnimationEnd={(e) => e.target === e.currentTarget && over()}>
          {children(before.value)}
        </div>
      )}
      <div key={id} className={cn(css.layer, moved && css[`${by}In`])}>
        {children(value)}
      </div>
    </>
  );
}

/** A figure that rolls to its next value; what stays the same of it stays where it is. */
export function Roll({ value }: { value: string }) {
  const { before, over } = useChange(value, value);
  if (!before) return <Shine>{value}</Shine>;
  let same = 0;
  if (before.value.length === value.length) while (before.value[same] === value[same]) same++;
  return (
    <span className={css.roll}>
      {same > 0 && <Shine>{value.slice(0, same)}</Shine>}
      <span className={css.wheel}>
        <span key={`gone-${before.id}`} aria-hidden="true" className={css.rollOut}>
          <Shine>{before.value.slice(same)}</Shine>
        </span>
        <span key={value} className={css.rollIn} onAnimationEnd={over}>
          <Shine>{value.slice(same)}</Shine>
        </span>
      </span>
    </span>
  );
}

/** For a moment, whenever `count` has gone up. */
export function OnMore({ count, children }: { count: number; children: ReactNode }) {
  const { before } = useChange(String(count), count);
  return before && count > before.value ? (
    <div key={count} className={css.moment}>
      {children}
    </div>
  ) : null;
}
