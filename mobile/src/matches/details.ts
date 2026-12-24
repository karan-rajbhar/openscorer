import { clubStatsFact } from "~/lib/club-side-text";
import { matchFormatLabel, tossSentence } from "~/lib/cricket";
import { fullDateTime } from "~/lib/dates";
import { endedByParText } from "~/lib/end-by-par";
import { competitionNameOf, type Match } from "~/lib/match-types";
import { oversSaid } from "./match-words";

/** The tournament a match is played in, else its club, and its page. */
export function competitionOf(match: Match): { name: string; path: string } | null {
  const name = competitionNameOf(match);
  const tournament = match.tournament_id ?? match.tournament?.id;
  const club = match.club_id ?? match.club?.id;
  const path = tournament ? `/tournaments/${tournament}` : club ? `/clubs/${club}` : null;
  return name && path ? { name, path } : null;
}

export interface MatchFacts {
  facts: [label: string, value: string][];
  /** Those with a page of their own. */
  links: { label: string; name: string; path: string }[];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** All there is to know of a match besides its play. What it does not say has no line. */
export function detailsOf(match: Match, creator?: { id: string; full_name: string } | null): MatchFacts {
  const toss = [match.team1, match.team2].find((t) => t.id === match.toss_winner_team_id);
  const dls = match.dls_revision;
  const rained = endedByParText(match);
  const club = match.club ?? null;
  // Only when a team is left out: why its players are not in the club's lists.
  const counts = club && clubStatsFact(match.club_side, match.team1.name, match.team2.name);
  const facts: [string, string | null | undefined][] = [
    ["When", match.scheduled_at && fullDateTime(match.scheduled_at)],
    ["Ground", match.venue],
    ["Format", matchFormatLabel(match)],
    rained ? ["Par score", `${rained}, by DLS`] : ["Target", dls && `${dls.target_runs} in ${oversSaid(String(dls.overs))}, ${dls.by_hand ? "revised" : "by DLS"}`],
    ["Toss", toss && tossSentence(toss.name, match.toss_decision)],
    ["Umpires", [match.umpire1_name, match.umpire2_name].filter(Boolean).join(", ")],
    ["Ball", match.ball_type && capital(match.ball_type)],
    ["Weather", match.weather_conditions],
    ["Pitch", match.pitch_conditions],
    ["Club stats", counts?.outside && `${counts.counts}; ${counts.outside} is from outside`],
  ];
  return {
    facts: facts.flatMap(([label, value]) => (value?.trim() ? [[label, value.trim()] as [string, string]] : [])),
    links: [
      ...(match.tournament ? [{ label: "Tournament", name: match.tournament.name, path: `/tournaments/${match.tournament.id}` }] : []),
      ...(club ? [{ label: "Club", name: club.name, path: `/clubs/${club.id}` }] : []),
      ...(creator ? [{ label: "Created by", name: creator.full_name, path: `/players/${creator.id}` }] : []),
    ],
  };
}
