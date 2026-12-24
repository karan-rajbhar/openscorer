import { getFullMatchForExport } from "~/app/matches/queries";
import { buildCricsheetJson } from "~/lib/cricsheet";
import { shortDate } from "~/lib/dates";
import type { Match } from "~/lib/match-types";
import type { AppFile } from "../files/app-files";

/**
 * Every ball of a finished match, as those who work with cricket data share it
 * (Cricsheet), the same file as the site's. Null: there is none. No phone code:
 * tested in `src/lib/app-match`.
 */
export function ballFile(match: Match): AppFile | null {
  if (match.status !== "completed" || !match.innings?.some((i) => i.total_balls > 0)) return null;
  const day = shortDate(match.actual_start_time ?? match.scheduled_at);
  return {
    kind: "json",
    called: "the ball-by-ball file",
    note: "For people who work with cricket data",
    name: [`${match.team1.name} v ${match.team2.name}`, day, "ball by ball"].filter(Boolean).join(", "),
    from: async () => {
      const { data, error } = await getFullMatchForExport(match.id);
      if (!data?.innings?.some((i) => i.ball_by_ball?.length)) throw new Error(error ?? "The match came without its balls");
      return JSON.stringify(buildCricsheetJson(data), null, 2);
    },
  };
}
