"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Skeleton } from "~/components/ui/skeleton";
import { setUrlParam } from "~/lib/url-state";
import { settleUnderPinnedTabs, Tabs, TabsContent } from "./tabs";

/**
 * Tabs for a detail page some of whose tabs cost reads, split across a route's
 * layout and page. The layout holds the header and the cheap tabs (as plain
 * `TabsContent`) and these tabs around `OnDemandPanels`; `page.tsx` fills the
 * costly tab named by `?tab=`. Layouts do not re-render on navigation, so
 * opening a costly tab runs the page alone: its own reads and nothing the
 * layout already read. The choice stays in the URL, so a reload and a shared
 * link open the same tab, and a page read once stays until another replaces
 * it, so going back and forth between it and a cheap tab costs nothing.
 *
 * The `loading.tsx` a prefetch stops at must be above that layout (a route
 * group does it), or every link to the page would run the layout's reads.
 */

const OnDemandContext = React.createContext<{
  onDemand: readonly string[];
  /** Whether a costly tab was just chosen (and forgets it): settle under the
   * pinned tabs once it arrives. */
  takeSettle: () => boolean;
} | null>(null);

export function OnDemandTabs({
  fallback,
  tabs,
  onDemand,
  ...props
}: Omit<
  React.ComponentPropsWithoutRef<typeof Tabs>,
  "value" | "defaultValue" | "onValueChange"
> & {
  /** The tab of the plain URL. */
  fallback: string;
  /** Every tab offered: a link to another one opens `fallback`. */
  tabs: readonly string[];
  /** The tabs `page.tsx` fills. */
  onDemand: readonly string[];
}) {
  const router = useRouter();
  const inUrl = useSearchParams().get("tab");
  const [value, setValue] = React.useState(() =>
    inUrl && tabs.includes(inUrl) ? inUrl : fallback,
  );
  const [, startTransition] = React.useTransition();
  /** The costly tab the page holds now. */
  const served = React.useRef(
    inUrl && onDemand.includes(inUrl) ? inUrl : null,
  );

  /** Costly tabs asked for here that the URL does not name yet. */
  const asked = React.useRef<string[]>([]);

  // A link on the page itself may name a tab too ("Run a player auction").
  // Following one leaves the layout as it is, so its tabs have to go along.
  const seen = React.useRef(inUrl);
  React.useEffect(() => {
    if (seen.current === inUrl) return;
    seen.current = inUrl;
    const at = inUrl ? asked.current.indexOf(inUrl) : -1;
    if (at >= 0) {
      // One opened here arrives; another may have been chosen since.
      asked.current = asked.current.slice(at + 1);
      return;
    }
    const named = inUrl && tabs.includes(inUrl) ? inUrl : fallback;
    if (named === inUrl && onDemand.includes(named)) served.current = named;
    setValue(named);
  }, [inUrl, tabs, fallback, onDemand]);

  const settle = React.useRef(false);
  const open = (next: string) => {
    setValue(next);
    if (!onDemand.includes(next) || next === served.current) {
      setUrlParam("tab", next, fallback);
      return;
    }
    served.current = next;
    asked.current.push(next);
    settle.current = true;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    startTransition(() => {
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
    });
  };

  // Nothing cheap to open on (a visitor to a club with no teams): the plain
  // URL's tab is a costly one, so ask the page for it once, as opening it
  // would; until then its panel shows the skeleton.
  const first = React.useRef(value);
  React.useEffect(() => {
    const tab = first.current;
    if (!onDemand.includes(tab) || served.current !== null) return;
    served.current = tab;
    asked.current.push(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    startTransition(() => {
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
    });
  }, [onDemand, router]);

  const context = React.useMemo(
    () => ({
      onDemand,
      takeSettle: () => {
        const due = settle.current;
        settle.current = false;
        return due;
      },
    }),
    [onDemand],
  );
  return (
    <OnDemandContext.Provider value={context}>
      <Tabs value={value} onValueChange={open} {...props} />
    </OnDemandContext.Provider>
  );
}

/**
 * One panel per costly tab. Only the tab the page was rendered for shows
 * `children`: until a newly opened tab arrives it shows a skeleton, never the
 * previous tab's content.
 */
export function OnDemandPanels({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const context = React.useContext(OnDemandContext);
  const inUrl = useSearchParams().get("tab");
  const marker = React.useRef<HTMLSpanElement | null>(null);
  // The tab's content has arrived: put its top under the pinned tabs, as a
  // cheap tab does at once (T2). Its skeleton held the page's height, so
  // the page did not jump to the top meanwhile.
  React.useEffect(() => {
    if (!context?.takeSettle()) return;
    const root = marker.current?.closest<HTMLElement>("[data-swipe-tabs]");
    requestAnimationFrame(() => settleUnderPinnedTabs(root ?? null));
  }, [inUrl, children, context]);
  return context?.onDemand.map((tab) => (
    <TabsContent key={tab} value={tab} className={className}>
      {tab === inUrl ? (
        <>
          <span ref={marker} hidden />
          {children}
        </>
      ) : (
        <TabSkeleton />
      )}
    </TabsContent>
  ));
}

/** What a costly tab shows until its content arrives. */
export function TabSkeleton() {
  return (
    // A screen tall, so the page keeps its length (and its scroll position)
    // while the tab's content is on its way.
    <div
      role="status"
      className="min-h-svh space-y-3"
      aria-busy="true"
      aria-label="Loading"
    >
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-20 w-full rounded-xl" />
    </div>
  );
}
