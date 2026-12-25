import { useSyncExternalStore } from "react";
import { heldBall, onHold } from "~/lib/held-ball";

/** The ball of `matchId` that is held back while its scorer is asked where it went. */
export const useHeldBall = (matchId: string) =>
  useSyncExternalStore(onHold, () => heldBall(matchId), () => null);
