import { shareAsync } from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import { Share, type View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { SITE_URL } from "@/bridge/env";
import { formatMatchResult } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";
import { describeError, reportClientError } from "~/lib/report-error";

/** The match's page on the website, sent with the phone's own share sheet; `said` goes above it. */
export async function shareMatch(match: Match, said?: string): Promise<void> {
  const url = `${SITE_URL}/matches/${match.id}`;
  const teams = `${match.team1?.name} v ${match.team2?.name}`;
  const line = match.status === "completed" ? formatMatchResult(match) : "Follow the score live";
  await Share.share({ message: [said, teams, line, url].filter(Boolean).join("\n") });
}

/** What `view` shows, as a picture. Should that not work, the link goes instead, with `said` above it. */
export async function sharePicture(view: RefObject<ComponentRef<typeof View> | null>, match: Match, said?: string): Promise<void> {
  try {
    // Not deleted afterwards: the app it was sent to may still be reading it.
    await shareAsync(await captureRef(view, { format: "png", fileName: said ? "player-of-the-match" : "score" }), { mimeType: "image/png", UTI: "public.png", dialogTitle: said ? "Share the player of the match" : "Share the score" });
  } catch (error) {
    const { message, stack } = describeError(error);
    reportClientError({ kind: "error", message: `Share picture: ${message}`, stack });
    await shareMatch(match, said);
  }
}
