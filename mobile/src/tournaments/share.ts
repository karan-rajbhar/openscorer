import { shareAsync } from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import { Share, type View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { SITE_URL } from "@/bridge/env";
import { describeError, reportClientError } from "~/lib/report-error";
import { siteTab, type TournamentTab } from "./page";

interface Named { id: string; name: string }

export const tournamentUrl = (id: string, tab: TournamentTab = "overview") => `${SITE_URL}/tournaments/${id}${siteTab(tab) ? `?tab=${siteTab(tab)}` : ""}`;

export async function shareTournament({ id, name }: Named, tab?: TournamentTab): Promise<void> {
  await Share.share({ message: `${name}\n${tournamentUrl(id, tab)}` });
}

/** The table as a picture. Should that not work, the link to it goes instead. */
export async function shareTable(view: RefObject<ComponentRef<typeof View> | null>, tournament: Named): Promise<void> {
  try {
    // Not deleted afterwards: the app it was sent to may still be reading it.
    await shareAsync(await captureRef(view, { format: "png", fileName: "table" }), { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share the table" });
  } catch (error) {
    const { message, stack } = describeError(error);
    reportClientError({ kind: "error", message: `Share table: ${message}`, stack });
    await shareTournament(tournament, "table");
  }
}
