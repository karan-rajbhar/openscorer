import type { Match } from "~/lib/match-types";
import { matchTabsOf } from "~/lib/match-tabs";

export interface MenuItem { key: "open" | "scorecard" | "score" | "share"; title: string; /** Where it goes; none: it shares. */ path?: string }

/**
 * Whether a list already knows that somebody may score the match: they made
 * it, or are one of its scorers. Who may by running its club or tournament
 * costs reads to find out, and has the button on the match's own page.
 */
const scores = (match: Match, userId: string | null | undefined): boolean =>
  Boolean(userId) && (match.created_by === userId || Boolean(match.match_admins?.includes(userId!)));

const OPEN = ["scheduled", "live", "innings_break"];

/** What a match held under the finger offers. */
export function menuOf(match: Match, userId: string | null | undefined): MenuItem[] {
  const page = `/matches/${match.id}`;
  const items: MenuItem[] = [{ key: "open", title: "Open the match", path: page }];
  if (matchTabsOf(match).some((t) => t.value === "scorecard")) items.push({ key: "scorecard", title: "Scorecard", path: `${page}?tab=scorecard` });
  if (OPEN.includes(match.status) && scores(match, userId)) items.push({ key: "score", title: match.status === "scheduled" ? "Start scoring" : "Score this match", path: `${page}/score` });
  return [...items, { key: "share", title: "Share" }];
}
