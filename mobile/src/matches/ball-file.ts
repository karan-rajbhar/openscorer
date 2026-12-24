import { getFullMatchForExport } from "~/app/matches/queries";
import { buildCricsheetJson } from "~/lib/cricsheet";
import { shortDate } from "~/lib/dates";
import type { Match } from "~/lib/match-types";

/** Its row behind "⋯". */
export const BALL_FILE = { title: "Ball-by-ball file", note: "For people who work with cricket data" };

/**
 * Every ball of a finished match, as those who work with cricket data share it
 * (Cricsheet), the same file as the site's. In the shape of the app's other
 * files, of a kind of its own. Null: there is none. No phone code: tested in
 * `src/lib/app-match`.
 */
export function ballFile(match: Match) {
  if (match.status !== "completed" || !match.innings?.some((i) => i.total_balls > 0)) return null;
  const day = shortDate(match.actual_start_time ?? match.scheduled_at);
  return {
    kind: "json" as const,
    called: "the ball-by-ball file",
    note: BALL_FILE.note,
    name: [`${match.team1.name} v ${match.team2.name}`, day, "ball by ball"].filter(Boolean).join(", "),
    from: async (): Promise<string> => {
      const { data, error } = await getFullMatchForExport(match.id);
      if (!data?.innings?.some((i) => i.ball_by_ball?.length)) throw new Error(error ?? "The match came without its balls");
      return JSON.stringify(buildCricsheetJson(data), null, 2);
    },
  };
}
