import { Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { sendPicture, type Drawn } from "@/share/send-picture";
import { siteTab, type TournamentTab } from "./page";

interface Named { id: string; name: string }

export const tournamentUrl = (id: string, tab: TournamentTab = "overview") => `${SITE_URL}/tournaments/${id}${siteTab(tab) ? `?tab=${siteTab(tab)}` : ""}`;

export async function shareTournament({ id, name }: Named, tab?: TournamentTab): Promise<void> {
  await Share.share({ message: `${name}\n${tournamentUrl(id, tab)}` });
}

/** The table as a picture; or else the link to it. */
export const shareTable = (view: Drawn, tournament: Named): Promise<void> => sendPicture(view, "the table", () => shareTournament(tournament, "table"));
