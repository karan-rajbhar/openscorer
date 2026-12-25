"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { withoutThem } from "~/lib/blocks/hide";
import { useBlocked } from "~/lib/blocks/use-blocks";
import { lastScored, wasScorer } from "~/lib/offline-match-cache";
import { getMatchScorers } from "../mutations";

/**
 * Who scored the match before with this person, to score the next one too:
 * of the match it goes by (`before`), or else of the last one made or scored
 * on this device. All of them, until they are taken off. Who scores a
 * tournament's match does it for the tournament: they come along only within
 * the same one (`tournamentId`, of the new match).
 */
export function useAlsoScoring(
  userId: string,
  tournamentId: string,
  before?: string,
) {
  // The same one for as long as the page is open.
  const [match] = useState(() => before ?? lastScored(userId));
  // Who runs its club may score a match without being named in it.
  const [scored] = useState(() => match !== null && wasScorer(match, userId));
  const { data, isLoading, failureCount } = useQuery({
    queryKey: ["matchScorers", match],
    queryFn: async () => {
      // Without an answer to give (the match is gone) it is nobody.
      const scorers = (await getMatchScorers(match!)).data;
      return {
        people: [scorers?.createdBy, ...(scorers?.matchAdmins ?? [])].filter((u) => !!u),
        tournamentId: scorers?.tournamentId ?? "",
      };
    },
    enabled: match !== null,
    staleTime: Infinity,
    // The next time the page opens, some may have come or gone.
    gcTime: 0,
  });
  const blocked = useBlocked();
  const [off, setOff] = useState<string[]>([]);
  // Only who scored it takes its scorers along (`createMatch`).
  const others =
    data?.tournamentId === tournamentId &&
    (scored || data.people.some((u) => u.id === userId))
      ? withoutThem(data.people, blocked).filter((u) => u.id !== userId)
      : [];
  const scorerIds = others.map((u) => u.id).filter((id) => !off.includes(id));
  return {
    people: others.map((u) => ({
      id: u.id,
      name: u.full_name,
      on: scorerIds.includes(u.id),
    })),
    toggle: (id: string) =>
      setOff((all) =>
        all.includes(id) ? all.filter((one) => one !== id) : [...all, id],
      ),
    /** A quick tap would leave them out. Not waited for when it fails. */
    loading: isLoading && failureCount === 0,
    /** For `createMatch`. */
    chosen: match && scorerIds.length > 0 ? { scorerIds, scorersOf: match } : {},
  };
}
