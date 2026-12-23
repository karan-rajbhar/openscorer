"use client";

import * as React from "react";
import { useWidth } from "~/lib/hooks/useWidth";
import { cn } from "~/lib/utils";

/** Below this there is no room for a second column beside a table. */
export const TWO_COLUMNS = 896;

export type ColumnItem = {
  id: string;
  /** In the narrow right column when there are two: figures, facts. */
  aside?: boolean;
  node: React.ReactNode;
};

/**
 * A tab's blocks: one under the other, in the order given, and from
 * `TWO_COLUMNS` of their own width in two columns, what people came for on
 * the left and the figures and facts about it on the right. The page's order
 * is the order on the screen either way (focus, screen readers).
 */
export function Columns({
  items,
  className,
}: {
  /** A falsy entry is left out. */
  items: readonly (ColumnItem | false | null | undefined)[];
  className?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const shown = items.filter((i): i is ColumnItem => Boolean(i));
  const two =
    width !== null &&
    width >= TWO_COLUMNS &&
    shown.some((i) => i.aside) &&
    shown.some((i) => !i.aside);
  const stack = "flex min-w-0 flex-col gap-4";
  const nodes = (list: readonly ColumnItem[]) =>
    list.map((i) => <React.Fragment key={i.id}>{i.node}</React.Fragment>);
  return (
    <div ref={ref} className={cn("min-w-0", className)}>
      {width === null ? null : two ? (
        <div
          data-columns="2"
          className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-5"
        >
          <div className={stack}>{nodes(shown.filter((i) => !i.aside))}</div>
          <div className={stack}>{nodes(shown.filter((i) => i.aside))}</div>
        </div>
      ) : (
        <div className={cn(stack, "md:gap-5")}>{nodes(shown)}</div>
      )}
    </div>
  );
}
