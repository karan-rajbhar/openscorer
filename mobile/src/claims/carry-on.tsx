import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { addListener, removeListener } from "@/bridge/signals";
import { readListsAgain } from "@/data/list-query";
import { moveClaim } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import { carryOn } from "./carry";
import { useKept } from "./kept";

/** A line that dies without the phone's noticing tells nobody when it is back. */
const AGAIN_MS = 30_000;

/**
 * Moves what is still to be moved, on whatever page one is: as soon as there
 * is a yes, and again when the app comes back or the connection does. Asks
 * nothing while nothing is under way.
 */
export function CarryOn() {
  const queries = useQueryClient();
  const uid = useAuth().user?.id;
  const { mine, others } = useKept(uid ?? "");
  const moving = [...mine, ...others].filter((c) => c.state === "moving").map((c) => c.id).join(" ");
  useEffect(() => {
    if (!uid) return;
    const goOn = async () => {
      if (await carryOn(uid, moveClaim)) void readListsAgain(queries, "matchDetail");
    };
    void goOn();
    const app = AppState.addEventListener("change", (state) => { if (state === "active") void goOn(); });
    addListener("online", goOn);
    const again = moving ? setInterval(goOn, AGAIN_MS) : undefined;
    return () => {
      app.remove();
      removeListener("online", goOn);
      clearInterval(again);
    };
  }, [uid, moving, queries]);
  return null;
}
