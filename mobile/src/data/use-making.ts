import { useQueryClient } from "@tanstack/react-query";
import { router, useIsFocused, useNavigation, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { toast } from "@/bridge/toast";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { readListsAgain } from "./list-query";
import { oneRequest } from "./one-request";
import { useSending } from "./use-sending";

/** For who has gone on by the time it is there: said, and a tap away. */
export const tellMade = (words: string, page: Href) =>
  toast.success(words, { duration: 6000, action: { label: "Open", onClick: () => router.push(page) } });

/**
 * What was made takes the place of the page it was made on, which stays busy
 * until then. Who has gone on by the time it is there is told and not moved,
 * and finds it when they come back.
 */
export function useGoOn() {
  const navigation = useNavigation();
  const inFront = useIsFocused();
  const [page, setPage] = useState<Href | null>(null);
  // Once a form knows that nothing is lost by leaving it (`LeaveGuard`).
  useEffect(() => {
    if (page && inFront) router.replace(page);
  }, [page, inFront]);
  const goOn = (words: string, to: Href) => {
    if (!navigation.isFocused()) tellMade(words, to);
    setPage(to);
  };
  return { made: page !== null, goOn };
}

interface NewThing {
  name: string;
  /** What was typed. */
  words: object;
  /** Asks the server for it, which answers with its page on the site. */
  ask: (requestId: string) => Promise<unknown>;
  /**
   * It is there: saves what it was not made with, and answers what could not
   * be saved. `corrected`: an earlier try without an answer had other words,
   * and may be what is there now.
   */
  finish: (id: string, corrected: boolean) => Promise<string | null | undefined>;
  /** Where its page opens. */
  tab?: string;
}

/** For the page of a form: it makes one, however often a weak signal has it asked for. */
export function useMaking(kind: "team" | "club" | "tournament") {
  const queries = useQueryClient();
  const { busy, once } = useSending(`new-${kind}`);
  const { made, goOn } = useGoOn();
  const [request] = useState(oneRequest);
  const make = ({ name, words, ask, finish, tab }: NewThing) => once("make", async () => {
    const said = JSON.stringify(words);
    const answer = (await ask(request.id).catch(() => {
      request.lost(said);
      return { error: NETWORK_ERROR_MESSAGE };
    })) as { error?: string; redirect?: string } | undefined;
    const id = answer?.redirect?.split("?")[0]?.split("/").pop();
    if (id) {
      const problem = await finish(id, request.corrected(said)).catch(() => NETWORK_ERROR_MESSAGE);
      if (problem) toast.error(`The ${kind} is there, but not all of it was saved. ${problem}`);
      goOn(`${name} is there`, `/${kind}s/${id}${tab ? `?tab=${tab}` : ""}` as Href);
    } else toast.error(answer?.error ?? `The ${kind} could not be made. Try again.`);
    void readListsAgain(queries);
  });
  return { busy: busy !== null || made, made, make };
}
