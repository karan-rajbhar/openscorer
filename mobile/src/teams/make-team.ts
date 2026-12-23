import { createTeam } from "~/app/teams/actions";
import { deriveShortName } from "~/lib/utils";

interface NewTeam {
  name: string;
  /** Empty: made from the name. */
  short?: string;
  clubId?: string | null;
  /** The person making it plays for it, as its captain. */
  playing?: boolean;
}

/** Makes a team on the server: what is wrong with it, or its page. */
export async function makeTeam({ name, short, clubId, playing = false }: NewTeam): Promise<{ error: string } | { error?: undefined; page: string }> {
  const form = new FormData();
  form.append("name", name.trim());
  form.append("short_name", short?.trim() || deriveShortName(name));
  form.append("team_type", "club");
  form.append("join_squad", String(playing));
  if (clubId) form.append("club_id", clubId);
  // The site goes on to the new team's page; the app is told which it is.
  const answer = (await createTeam(form)) as { error?: string; redirect?: string } | undefined;
  return answer?.redirect ? { page: answer.redirect } : { error: answer?.error ?? "The team could not be made. Try again." };
}
