import { useEffect, useState } from "react";
import { serverAhead } from "@/auction/server-clock";
import { toast } from "@/bridge/toast";
import { useOverlayProducer, type OverlayCommand } from "~/components/overlay/use-overlay-producer";
import { asSent } from "./on-air";

/** What a test is called among the commands. How it went is said where it was sent. */
export const TEST = "Send a test";

/** Longer than that in a pocket, and it is asked afresh what the stream shows. */
const POCKET_MS = 60_000;

export type Desk = ReturnType<typeof useDesk>;

/** What a match's stream shows beside the score, as it is with the latest tap, and what changes it. */
export function useDesk(matchId: string) {
  const { doc, last, loaded, status, send } = useOverlayProducer(matchId, false, POCKET_MS);
  const [tapped, setTapped] = useState({ seen: 0, at: 0 });
  // One that the stream has named is there, whatever has come after it: only its answer got lost.
  const [named, setNamed] = useState<string | null>(null);
  if (last && last.id === doc?.last_command_id && last.id !== named) setNamed(last.id);
  const failed = last?.status === "failed" && last.label !== TEST && last.id !== named ? last : null;
  useEffect(() => {
    if (failed) toast.error(failed.message ?? "That did not get there. Try again.");
  }, [failed]);
  const sending = last?.status === "sending" ? last.label : null;
  const now = asSent(doc, last, tapped.seen, tapped.at);
  return {
    now,
    /** The same without the tap on its way: what the server has. */
    there: sending ? doc : now,
    loaded,
    /** Nothing was read for some seconds. */
    down: status === "connecting" || status === "error",
    /** Back out of a pocket, and what is here is from before. */
    old: status === "paused",
    last,
    /** The one on its way. Until it is there no other is sent: they could arrive the other way round. */
    sending,
    tell: async (command: OverlayCommand, label: string): Promise<boolean> => {
      if (sending) return false;
      setTapped({ seen: doc?.version ?? 0, at: Date.now() + (serverAhead() ?? 0) });
      return send(command, label);
    },
  };
}
