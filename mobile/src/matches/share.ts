import { Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { sendPicture, type Drawn } from "@/share/send-picture";
import type { Match } from "~/lib/match-types";
import { linkLine } from "./match-words";

/** The match's page on the website, sent with the phone's own share sheet; `said` goes above it. */
export async function shareMatch(match: Match, said?: string): Promise<void> {
  const url = `${SITE_URL}/matches/${match.id}`;
  const teams = `${match.team1?.name} v ${match.team2?.name}`;
  await Share.share({ message: [said, teams, linkLine(match), url].filter(Boolean).join("\n") });
}

/** What `view` shows, as a picture; or else the link, with `said` above it. */
export const sharePicture = (view: Drawn, match: Match, said?: string): Promise<void> =>
  sendPicture(view, said ? "the player of the match" : "the score", () => shareMatch(match, said));
