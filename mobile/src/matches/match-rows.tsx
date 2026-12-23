import { MatchCard } from "@/matches/match-card";
import type { Match } from "~/lib/match-types";

/** Many matches: a line for each, under its day. */
export function MatchRows({ matches }: { matches: Match[] }) {
  return matches.map((m) => <MatchCard key={m.id} match={m} />);
}
