import { useCallback, useState } from "react";
import { Share } from "react-native";
import type { Match } from "~/lib/match-types";
import { matchShareMessage, matchShareUrl } from "~/lib/share-match";

/** The score and its link, in the phone's own share sheet. */
export function useMatchShare(match: Match | null | undefined) {
  const [busy, setBusy] = useState(false);
  const share = useCallback(async () => {
    if (!match) return;
    setBusy(true);
    try {
      await Share.share({ message: matchShareMessage(match, matchShareUrl(match.id)) });
    } catch {
      // Closed without sharing.
    } finally {
      setBusy(false);
    }
  }, [match]);
  return { share, busy, prepare: () => undefined };
}
