import type * as React from "react";
import { cn } from "~/lib/utils";

export type Fact = [label: string, value: React.ReactNode];

/** The facts that apply: a falsy entry is left out, so no row says "none". */
export const factsOf = (...entries: (Fact | false | null | undefined | "")[]) =>
  entries.filter((e): e is Fact => Boolean(e));

/**
 * Label on the left, value on the right; the rows split by hairlines. Two
 * columns of them in a wide card, or a label and its value end up a screen
 * apart.
 */
export function Facts({
  facts,
  className,
}: {
  facts: readonly Fact[];
  className?: string;
}) {
  return (
    <div className="@container">
      <dl
        className={cn(
          "divide-y divide-border px-4 pb-2 sm:px-5 @3xl:grid @3xl:grid-cols-2 @3xl:gap-x-10 @3xl:divide-y-0",
          className,
        )}
      >
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-border py-2.5 @3xl:nth-[n+3]:border-t"
          >
            <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right text-sm font-medium text-foreground">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
