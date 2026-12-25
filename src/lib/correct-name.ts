import { correctPlayerName } from "~/app/teams/actions";
import { renameMyPlayer } from "./my-players";
import { renameRecentPlayer } from "./recent-players";

/** Corrects a player's name, and with it what this device offers them by for the next side. */
export async function correctName(teamId: string, playerId: string, typed: string) {
  const answer = await correctPlayerName(teamId, playerId, typed);
  if (answer.error === null) {
    renameRecentPlayer(playerId, answer.name);
    renameMyPlayer(playerId, answer.name);
  }
  return answer;
}
