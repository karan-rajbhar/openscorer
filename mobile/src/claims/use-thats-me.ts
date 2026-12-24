import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "@/bridge/toast";
import { readListsAgain } from "@/data/list-query";
import { useSending } from "@/data/use-sending";
import { go } from "@/ui/go";
import { claimPlayer, moveClaim } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import type { Answer, MyClaim, NamedPlayer } from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE, whyNotDone } from "~/lib/network-error";
import { sayIt, saying } from "./carry";

/** Tapped signed out, it is done once they are signed in and back on this page: one tap, not two. */
export function useSignedInFirst(work: () => void): () => void {
  const { user } = useAuth();
  const inFront = useIsFocused();
  const tapped = useRef(false);
  const goOn = useEffectEvent(work);
  // Not as soon as there is a user: the server lets them in while the sign-in page is still open.
  useEffect(() => {
    if (!inFront || !tapped.current) return;
    tapped.current = false;
    if (user) goOn();
  }, [inFront, user]);
  return () => {
    if (user) return work();
    tapped.current = true;
    go("/sign-in?known=1");
  };
}

/**
 * "That's me", about one player, wherever it is said. It goes on when its
 * page or sheet is closed, and is not sent twice. How it stands is kept on
 * the phone (`kept.ts`), and shown from there. `ask`: by their link.
 */
export function useThatsMe(player: NamedPlayer, ask: () => Promise<Answer<MyClaim>> = () => claimPlayer(player.id)) {
  const queries = useQueryClient();
  const uid = useAuth().user?.id ?? "";
  const { busy, there, once } = useSending(saying(player.id));
  /** Why it is not them, or could not be asked. */
  const [problem, setProblem] = useState<string | null>(null);
  const say = useSignedInFirst(() => void once("say", async () => {
    setProblem(null);
    const { data, error } = await sayIt(uid, ask, moveClaim).catch((e) => ({ data: null, error: whyNotDone(e) }));
    // After a lost answer all of it may be theirs just the same.
    if (data?.state === "done" || error === NETWORK_ERROR_MESSAGE) void readListsAgain(queries, "matchDetail");
    if (!error) return;
    if (there.current) setProblem(error);
    else toast.error(error);
  }));
  return { say, busy: busy !== null, problem };
}
