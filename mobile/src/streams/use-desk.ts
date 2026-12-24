import { useEffect, useState } from "react";
import { toast } from "@/bridge/toast";
import { useOverlayProducer, type OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { asSent } from "./on-air";

/** What a test is called among the commands. How it went is said where it was sent. */
export const TEST = "Send a test";

export type Desk = ReturnType<typeof useDesk>;

/** What a match's stream shows beside the score, as it is with the latest tap, and what changes it. */
export function useDesk(matchId: string) {
  const { doc, last, loaded, status, send } = useOverlayProducer(matchId);
  const [seen, setSeen] = useState(0);
  const failed = last?.status === "failed" && last.label !== TEST ? last : null;
  useEffect(() => {
    if (failed) toast.error(failed.message ?? "That did not get there. Try again.");
  }, [failed]);
  const sending = last?.status === "sending" ? last.label : null;
  return {
    now: asSent(doc, last, seen),
    loaded,
    /** Nothing was read for some seconds. */
    down: status === "connecting" || status === "error",
    last,
    /** The one on its way. Until it is there no other is sent: they could arrive the other way round. */
    sending,
    tell: async (command: OverlayCommand, label: string): Promise<boolean> => {
      if (sending) return false;
      setSeen(doc?.version ?? 0);
      return send(command, label);
    },
  };
}
