"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Skeleton } from "~/components/ui/skeleton";
import { setUrlParam } from "~/lib/url-state";
import { settleUnderPinnedTabs, Tabs, TabsContent } from "./tabs";

/**
 * Tabs for a detail page some of whose tabs cost reads, split across a route's
 * layout and page. The layout holds the header and the cheap tabs (as plain
 * `TabsContent`) and these tabs around `OnDemandPanels`; `page.tsx` renders
 * the costly tab named by `?tab=` as an `OnDemandPage`, or nothing. Layouts do
 * not re-render on navigation, so opening a costly tab runs the page alone:
 * its own reads and nothing the layout already read. The choice stays in the
 * URL, so a reload and a shared link open the same tab, and a page read once
 * stays until another replaces it, so going back and forth between it and a
 * cheap tab costs nothing.
 *
 * Which tab the page holds is what the page itself says: nothing else can
 * tell. A choice made before the answer, Back and a refresh each leave it
 * with something other than the URL or the last tap would suggest.
 *
 * The `loading.tsx` a prefetch stops at must be above that layout (a route
 * group does it), or every link to the page would run the layout's reads.
 */

const OnDemandContext = React.createContext<{
  onDemand: readonly string[];
  /** The tab that is open. */
  open: string;
  /** The costly tab whose content the page has now. */
  held: string | null;
  hold: (tab: string | null) => void;
  /** Whether a costly tab was just chosen (and forgets it): settle under the
   * pinned tabs once it arrives. */
  takeSettle: () => boolean;
} | null>(null);

const PanelClass = React.createContext<string | undefined>(undefined);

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
  const named = inUrl && tabs.includes(inUrl) ? inUrl : fallback;

  // A tab chosen here is open at once, while the URL is still on its way
  // (`since`: what it named from the choice on). Once it is there, the URL
  // says which is open: a link on the page itself ("Run a player auction") and
  // Back leave the layout as it is, so its tabs have to go along.
  const [chosen, setChosen] = React.useState<{
    tab: string;
    since: readonly string[];
  } | null>(null);
  const waits = chosen !== null && chosen.tab !== named && chosen.since.includes(named);
  if (chosen && !waits) setChosen(null);
  const value = waits ? chosen.tab : named;

  const [held, hold] = React.useState(() =>
    inUrl && onDemand.includes(inUrl) ? inUrl : null,
  );
  const [, startTransition] = React.useTransition();
  const ask = React.useCallback(
    (tab: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      startTransition(() => {
        router.replace(`${url.pathname}${url.search}`, { scroll: false });
      });
    },
    [router],
  );

  const settle = React.useRef(false);
  const open = (next: string) => {
    setChosen({
      tab: next,
      since: chosen ? [...chosen.since, chosen.tab] : [named],
    });
    if (!onDemand.includes(next) || next === held) {
      setUrlParam("tab", next, fallback);
      return;
    }
    settle.current = true;
    ask(next);
  };

  // Nothing cheap to open on (a visitor to a club with no teams): the plain
  // URL's tab is a costly one, so ask the page for it once, as opening it
  // would; until then its panel shows the skeleton.
  const first = React.useRef(held === null && onDemand.includes(value) ? value : null);
  React.useEffect(() => {
    const tab = first.current;
    first.current = null;
    if (tab) ask(tab);
  }, [ask]);

  const context = React.useMemo(
    () => ({
      onDemand,
      open: value,
      held,
      hold,
      takeSettle: () => {
        const due = settle.current;
        settle.current = false;
        return due;
      },
    }),
    [onDemand, value, held],
  );
  return (
    <OnDemandContext.Provider value={context}>
      <Tabs value={value} onValueChange={open} {...props} />
    </OnDemandContext.Provider>
  );
}

/**
 * The costly tabs' panels: the page's own (`children`) for the one it holds,
 * a skeleton for the others, never another tab's content.
 */
export function OnDemandPanels({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const context = React.useContext(OnDemandContext);
  if (!context) return null;
  const { onDemand, open, held } = context;
  return (
    <PanelClass.Provider value={className}>
      {onDemand
        .filter((tab) => tab !== held)
        .map((tab) => (
          <TabsContent key={tab} value={tab} className={className}>
            <TabSkeleton />
          </TabsContent>
        ))}
      {/* Always there, to hear what the page holds; out of sight while that
          is not what is open (its `loading.tsx` has no panel to be in). */}
      <div hidden={open !== held}>{children}</div>
    </PanelClass.Provider>
  );
}

/** What `page.tsx` renders for a costly tab: its panel. */
export function OnDemandPage({
  tab,
  children,
}: {
  tab: string;
  children: React.ReactNode;
}) {
  const context = React.useContext(OnDemandContext);
  const className = React.useContext(PanelClass);
  const panel = React.useRef<HTMLDivElement | null>(null);
  const hold = context?.hold;
  React.useLayoutEffect(() => {
    hold?.(tab);
    return () => hold?.(null);
  }, [hold, tab]);
  // The tab's content has arrived: put its top under the pinned tabs, as a
  // cheap tab does at once (T2). Its skeleton held the page's height, so
  // the page did not jump to the top meanwhile.
  React.useEffect(() => {
    if (!context?.takeSettle()) return;
    const root = panel.current?.closest<HTMLElement>("[data-swipe-tabs]");
    requestAnimationFrame(() => settleUnderPinnedTabs(root ?? null));
  }, [tab, children, context]);
  return (
    <TabsContent ref={panel} value={tab} className={className}>
      {children}
    </TabsContent>
  );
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
