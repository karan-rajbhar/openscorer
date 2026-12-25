import type { TournamentPage } from "../data/tournament";
import { formatForOvers, LIMITS, TEST_DAYS_DEFAULT, tournamentRules } from "~/app/matches/create/match-setup";

/** What a new or changed tournament is asked, and what is sent. No phone code: tested in `src/lib/app-tournaments`. */

export interface TournamentForm {
  name: string;
  format: string;
  /** A Test has days, not overs. */
  test: boolean;
  overs: string;
  days: string;
  wickets: string;
  /** The last batter bats on alone. */
  alone: boolean;
  start: string;
  end: string;
  venue: string;
  about: string;
  clubId: string;
  seasonId: string;
}

export const newForm = (today: string, clubId = ""): TournamentForm => ({
  name: "", format: "league", test: false, overs: "20", days: String(TEST_DAYS_DEFAULT), wickets: "10", alone: false, start: today, end: "", venue: "", about: "", clubId, seasonId: "",
});

export function formOfTournament(t: TournamentPage["tournament"]): TournamentForm {
  const rules = tournamentRules(t);
  return {
    name: t.name,
    format: t.tournament_format ?? "league",
    test: rules.format === "Test",
    overs: String(rules.overs ?? 20),
    days: String(rules.days ?? TEST_DAYS_DEFAULT),
    wickets: String(rules.wickets ?? 10),
    alone: Boolean(t.last_man_stands),
    start: t.start_date?.slice(0, 10) ?? "",
    end: t.end_date?.slice(0, 10) ?? "",
    venue: t.venue ?? "",
    about: t.description ?? "",
    clubId: t.club_id ?? "",
    seasonId: t.season_id ?? "",
  };
}

const within = (text: string, { min, max }: { min: number; max: number }) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;

export type Problem = { at: "name" | "overs" | "wickets" | "end"; words: string };

/** The first thing that is missing or wrong. */
export function problemOf(f: TournamentForm): Problem | null {
  if (!f.name.trim()) return { at: "name", words: "Give it a name" };
  if (!f.test && !within(f.overs, LIMITS.overs)) return { at: "overs", words: `Overs: ${LIMITS.overs.min} to ${LIMITS.overs.max}` };
  if (!within(f.wickets, LIMITS.wickets)) return { at: "wickets", words: `Wickets: ${LIMITS.wickets.min} to ${LIMITS.wickets.max}` };
  if (f.start && f.end && f.end < f.start) return { at: "end", words: "It ends before it starts" };
  return null;
}

/** The fields of the site's own form (`createTournament`, `updateTournament`). */
export function fieldsOf(f: TournamentForm): Record<string, string> {
  return {
    name: f.name.trim(),
    tournament_format: f.format,
    match_format: f.test ? "Test" : formatForOvers(Number(f.overs)),
    ...(f.test ? { match_days: f.days } : { overs_per_innings: f.overs }),
    wickets_per_innings: f.wickets,
    last_man_stands: String(f.alone),
    start_date: f.start,
    end_date: f.end,
    venue: f.venue.trim(),
    description: f.about.trim(),
    club_id: f.clubId,
    season_id: f.seasonId || "none",
  };
}

/** As the server's actions take a form. */
export function asFormData(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}
