import { useState } from "react";
import { AccessibilityInfo, Share } from "react-native";
import { toast } from "@/bridge/toast";
import { useSending } from "@/data/use-sending";
import { makePlayerLink } from "~/app/players/claims";
import { useAuth } from "~/lib/auth";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { linkFor } from "./link";

/**
 * "Send their link": the phone's share sheet at once, with the message in it.
 * True when it was up. `note`: which teams go along with them, if any. That is
 * read first, and the next tap sends it.
 */
export function useSendLink(playerId: string) {
  const uid = useAuth().user?.id ?? "";
  const { busy, there, once } = useSending(`link ${playerId}`);
  const [note, setNote] = useState<string | null>(null);
  const send = (teamId: string) => once("link", async () => {
    const { data, error } = await linkFor(uid, playerId, () => makePlayerLink(teamId, playerId)).catch(() => ({ data: null, error: NETWORK_ERROR_MESSAGE }));
    if (error) toast.error(error);
    // Who has gone on meanwhile gets no share sheet out of nowhere: tapped again, it is there at once.
    if (!data || !there.current) return false;
    if (data.note && !note) {
      setNote(data.note);
      AccessibilityInfo.announceForAccessibility(data.note);
      return false;
    }
    await Share.share({ message: data.text }).catch(() => undefined);
    return true;
  });
  return { sending: busy !== null, note, send };
}
