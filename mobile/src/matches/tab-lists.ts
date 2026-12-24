import { useKeptFresh, useOpened } from "@/data/in-front";
import { partsMs, SLOW_MS } from "@/data/list-query";
import { LIVE_MS, useAllMatches, useLive, useMyMatches, useSoon, useWho, type Parts } from "@/data/matches";
import { loadState } from "@/ui/load-state";
import { useShownMatches } from "~/lib/blocks/use-blocks";
import { isMine } from "~/lib/listed-match";
import type { Match } from "~/lib/match-types";
import type { Foot, Listed, Of, Tab } from "./list-parts";

const footOf = (q: Parts): Foot | undefined =>
  q.isFetchingNextPage ? "busy" : q.isFetchNextPageError ? "failed" : q.hasNextPage ? "more" : (q.data?.pages.length ?? 0) > 1 ? "end" : undefined;

/** The lists behind the tabs of Matches, each read when its tab is first looked at. */
export function useTabLists(tab: Tab) {
  const opened = useOpened();
  const on = (...tabs: Tab[]) => opened && tabs.includes(tab);
  const live = useLive(on("all", "mine", "live"));
  const soon = useSoon(on("all"));
  const next = useAllMatches("scheduled", on("scheduled"));
  const over = useAllMatches("finished", on("all", "completed"));
  const { who, teams } = useWho(on("mine"));
  const myNext = useMyMatches(who, "scheduled", on("mine"));
  const myOver = useMyMatches(who, "finished", on("mine"));

  const inParts = [next, over, myNext, myOver];
  const fresh = useKeptFresh([[live, LIVE_MS], [soon, SLOW_MS], [teams, SLOW_MS], ...inParts.map((q) => [q, partsMs(q)] as const)]);

  const shown = useShownMatches(who?.teamIds);
  // Begun since the fixtures were read: it is on, not to come.
  const begun = new Set(live.data?.map((m) => m.id));
  const coming = (matches: Match[]) => matches.filter((m) => !begun.has(m.id));
  const lists: Record<Tab, Partial<Record<Of, Listed>>> = {
    all: {
      live: { state: loadState(live), matches: shown(live.data ?? []) },
      next: { state: loadState(soon), matches: coming(shown(soon.data ?? [])) },
      over: { state: loadState(over), matches: shown(over.matches), foot: footOf(over) },
    },
    mine: {
      live: { state: loadState(live), matches: (live.data ?? []).filter((m) => who && isMine(m, who)) },
      next: { state: loadState(who ? myNext : teams), matches: coming(myNext.matches), foot: footOf(myNext) },
      over: { state: loadState(who ? myOver : teams), matches: myOver.matches, foot: footOf(myOver) },
    },
    live: { live: { state: loadState(live), matches: shown(live.data ?? []) } },
    scheduled: { next: { state: loadState(next), matches: coming(shown(next.matches)), foot: footOf(next) } },
    completed: { over: { state: loadState(over), matches: shown(over.matches), foot: footOf(over) } },
  };
  const growing: Partial<Record<Of, Parts>> = tab === "mine" ? { next: myNext, over: myOver } : { next, over };
  return {
    lists: lists[tab],
    loaded: [live.data ?? [], soon.data ?? [], ...inParts.map((q) => q.matches)].flat(),
    error: [live, soon, teams, ...inParts].find((q) => q.isEnabled && q.error)?.error,
    more: (of: Of) => void growing[of]?.fetchNextPage(),
    again: () => { for (const q of [live, soon, teams, ...inParts]) if (q.isEnabled && loadState(q) === "failed") void q.refetch(); },
    shown,
    ...fresh,
  };
}
