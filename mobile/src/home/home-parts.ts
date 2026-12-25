import { cardDate } from "~/lib/dates";
import { isFollowedMatch, type FollowingFeed } from "~/lib/follows/following-feed";
import { isMine, type Who } from "~/lib/listed-match";
import type { Match } from "~/lib/match-types";
import { isOverdue } from "../matches/list-parts";
import { menuOf } from "../matches/match-menu";
import { LETTER, onTwoLines } from "../matches/match-words";
import type { Scoring } from "../shortcuts/choose";

/** What stands where on Home. No phone code: tested with the site. */

/** Rows of each part; the rest is behind its "See all". */
const NEXT = 3;
const LATE = 3;
const FOLLOWING = 3;
const EVERYBODY = 5;
const RESULTS = 6;
/** Of those, kept for one's own teams and those one follows, if they are from the last week. */
const OWN_RESULTS = 2;
const WEEK_MS = 7 * 24 * 60 * 60_000;
/** So long before it begins a match is what the app was opened for. */
const DUE_MS = 3 * 60 * 60_000;

const startOf = (m: Match) => Date.parse(m.scheduled_at ?? "");
const latestFirst = (a: Match, b: Match) => (b.scheduled_at ?? "").localeCompare(a.scheduled_at ?? "");

interface Lists {
  live: readonly Match[];
  /** One's own fixtures, soonest first: those that never started lead them. */
  mine: readonly Match[];
  /** Everybody's next ones, and the latest that are over. */
  soon: readonly Match[];
  latest: readonly Match[];
  /** The latest that are over, of one's own teams and of those one follows. */
  ofTeams: readonly Match[];
  who: Who | null;
  feed: FollowingFeed | null;
}

/** Each match is told once, in the part where it says most: what is on, what is mine, what I follow, everybody's. */
export function homeParts({ live, mine, soon, latest, ofTeams, who, feed }: Lists, now = new Date()) {
  const followed = (m: Match) => Boolean(feed && isFollowedMatch(m, feed));
  const rank = (m: Match) => (who && isMine(m, who) ? 0 : followed(m) ? 1 : 2);
  const told = new Set(live.map((m) => m.id));
  const take = (from: readonly Match[], most: number) => {
    const some = from.filter((m) => !told.has(m.id)).slice(0, most);
    for (const { id } of some) told.add(id);
    return some;
  };
  const overdue = (m: Match) => isOverdue(m, now);
  const toCome = mine.filter((m) => !overdue(m));
  const away = (m: Match) => Math.abs(startOf(m) - now.getTime());

  const [today = null] = take(toCome.filter((m) => cardDate(m.scheduled_at, now) === cardDate(now, now)).sort((a, b) => away(a) - away(b)), 1);
  const next = take(toCome, NEXT);
  const allLate = mine.filter(overdue).reverse();
  const late = take(allLate, LATE);
  const upcoming = (feed?.upcoming ?? []) as unknown as Match[];
  const following = take(upcoming, FOLLOWING);
  const others = take(soon.filter((m) => !overdue(m)), EVERYBODY);
  const own = ofTeams.filter((m) => now.getTime() - startOf(m) < WEEK_MS).slice(0, OWN_RESULTS);
  const results = [...own, ...latest.filter((m) => !own.some((o) => o.id === m.id))].slice(0, RESULTS).sort(latestFirst);
  return {
    live: [...live].sort((a, b) => rank(a) - rank(b)),
    today,
    next,
    late,
    moreLate: allLate.length > late.length,
    following,
    /** Nothing to show of what one follows, here or further up. */
    quiet: Boolean(feed) && !upcoming.length && !live.some(followed),
    others,
    results,
  };
}

/**
 * Whether the first steps are over, by what the phone has `kept`: put away,
 * done, or the `teams` of others somebody plays in. With one more, which may be
 * their own, they are asked about again.
 */
export const stepsOver = (kept: string | null, teams: string): boolean => kept !== null && ["done", "dismissed", teams].includes(kept);

const short = (team: Match["team1"]) => team.short_name?.trim() || team.name;

/**
 * The one thing to do from here: go on scoring, or begin the match that is
 * due. Null when there is none, or more than one: which it is, only they know.
 */
export function actOf(userId: string | undefined, scoring: Scoring | null, live: readonly Match[], mine: readonly Match[], now = new Date()): { label: string; path: string } | null {
  if (!userId) return null;
  if (scoring?.userId === userId) return { label: `Score ${scoring.name}`, path: `/matches/${scoring.matchId}/score` };
  const due = mine.filter((m) => !isOverdue(m, now) && startOf(m) - now.getTime() < DUE_MS && !live.some((l) => l.id === m.id));
  const ways = [...live, ...due].flatMap((m) => {
    const path = menuOf(m, userId).find((i) => i.key === "score")?.path;
    return path ? [{ label: `${m.status === "scheduled" ? "Start" : "Score"} ${short(m.team1)} v ${short(m.team2)}`, path }] : [];
  });
  return ways.length === 1 ? ways[0]! : null;
}

/** On the button, with so much `room` for a line of text that is not enlarged: two names of which one is cut say no more than none. */
export const actWords = (label: string, room: number): string => (onTwoLines(label) * LETTER <= room ? label : `${label.split(" ")[0]} the match`);
