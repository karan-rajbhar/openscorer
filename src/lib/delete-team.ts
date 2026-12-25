import { deleteTeam } from "~/app/teams/actions";
import { forgetMyPlayer } from "./my-players";
import { forgetRecentPlayer } from "./recent-players";

/** Deletes a team. Whoever went with it is no longer offered on this device for the next side: tapped in the middle of a match, the server would refuse them. */
export async function deleteTeamHere(teamId: string) {
  const answer = await deleteTeam(teamId);
  for (const id of answer.gone ?? []) {
    forgetRecentPlayer(id);
    forgetMyPlayer(id);
  }
  return answer;
}
