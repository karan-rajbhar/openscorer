import { shareAsync } from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import { Share, type View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { SITE_URL } from "@/bridge/env";
import { formatMatchResult } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { describeError, reportClientError } from "~/lib/report-error";

/** The match's page on the website, sent with the phone's own share sheet. */
export async function shareMatch(match: Match): Promise<void> {
  const url = `${SITE_URL}/matches/${match.id}`;
  const teams = `${match.team1?.name} v ${match.team2?.name}`;
  const line = match.status === "completed" ? formatMatchResult(match) : "Follow the score live";
  await Share.share({ message: `${teams}\n${line}\n${url}` });
}

/** What `view` shows, as a picture. Should that not work, the link goes instead. */
export async function sharePicture(view: RefObject<ComponentRef<typeof View> | null>, match: Match): Promise<void> {
  try {
    // Not deleted afterwards: the app it was sent to may still be reading it.
    await shareAsync(await captureRef(view, { format: "png", fileName: "score" }), { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share the score" });
  } catch (error) {
    const { message, stack } = describeError(error);
    reportClientError({ kind: "error", message: `Share picture: ${message}`, stack });
    await shareMatch(match);
  }
}
