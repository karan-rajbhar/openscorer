import { setTeamClub } from "~/app/clubs/club-teams";
import { createTeam, updateTeam } from "~/app/teams/actions";
import { deriveShortName } from "~/lib/utils";

interface NewTeam {
  name: string;
  /** Empty: made from the name. */
  short?: string;
  clubId?: string | null;
  /** The person making it plays for it, as its captain. */
  playing?: boolean;
}

const shortOf = ({ name, short }: NewTeam) => short?.trim() || deriveShortName(name);

/** Makes a team on the server: what is wrong with it, or its page. Asked again with the same `requestId`, it is the same team. */
export async function makeTeam(team: NewTeam, requestId: string): Promise<{ error?: string; redirect?: string }> {
  const form = new FormData();
  form.append("request_id", requestId);
  form.append("name", team.name.trim());
  form.append("short_name", shortOf(team));
  form.append("team_type", "club");
  form.append("join_squad", String(team.playing ?? false));
  if (team.clubId) form.append("club_id", team.clubId);
  // The site goes on to the new team's page; the app is told which it is.
  const answer = (await createTeam(form)) as { error?: string; redirect?: string } | undefined;
  return answer?.redirect ? answer : { error: answer?.error ?? "The team could not be made. Try again." };
}

/** A team that an earlier try made with other words gets these: what could not be saved, or null. */
export async function correctTeam(id: string, team: NewTeam): Promise<string | null> {
  const { error } = await updateTeam(id, { name: team.name, shortName: shortOf(team) });
  return error ?? (await setTeamClub(id, team.clubId ?? null)).error;
}
