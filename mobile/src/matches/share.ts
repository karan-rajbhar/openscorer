import { Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { formatMatchResult } from "~/lib/cricket";
import type { Match } from "~/lib/match-types";

/** The match's page on the website, sent with the phone's own share sheet. */
export async function shareMatch(match: Match): Promise<void> {
  const url = `${SITE_URL}/matches/${match.id}`;
  const teams = `${match.team1?.name} v ${match.team2?.name}`;
  const line = match.status === "completed" ? formatMatchResult(match) : "Follow the score live";
  await Share.share({ message: `${teams}\n${line}\n${url}` });
}
