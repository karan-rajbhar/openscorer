/**
 * A match in a list has gone on to another innings, or is over. Reading the
 * lists again for it cost everybody who had them open up to 300 reads, for
 * each innings of each live match, and left out the pages of the phone app.
 * One read of that match says it all: here it takes the place of the older
 * copies in whatever is loaded.
 */

import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { fitsStatus } from "./match-groups";
import type { Match } from "./match-types";

/** Lists of matches; and the app's pages of a club, a team, a tournament or a player. */
const AREAS: readonly unknown[] = ["matches", "app"];

/** Somebody, and the teams whose squads they are in. */
export interface Who {
  id: string;
  teamIds: string[];
}

/** Whether a match is theirs: they score it, made it, or it is their team's. */
export const isMine = (match: Match, { id, teamIds }: Who): boolean =>
  match.created_by === id ||
  (match.match_admins ?? []).includes(id) ||
  teamIds.includes(match.team1_id) ||
  teamIds.includes(match.team2_id);

/** `data` with `fresh` for each copy of that match in it, however deep; `data` itself when it has none. */
export function withMatch(data: unknown, fresh: Match): unknown {
  if (typeof data !== "object" || data === null) return data;
  if ((data as { id?: unknown }).id === fresh.id) return { ...data, ...fresh };
  if (Array.isArray(data)) {
    const rows = data.map((row) => withMatch(row, fresh));
    return rows.some((row, i) => row !== data[i]) ? rows : data;
  }
  const old = data as Record<string, unknown>;
  const parts = Object.entries(old).map(([key, part]) => [key, withMatch(part, fresh)] as const);
  return parts.some(([key, part]) => part !== old[key]) ? Object.fromEntries(parts) : data;
}

interface Asked {
  status: unknown;
  /** The most it holds. */
  length?: number;
  has: (match: Match) => boolean;
}

/**
 * What a list was asked for, by its key: `["matches", status, length, club]`
 * or `["matches", "mine", who, status]`. Null for one that is not by status.
 */
function askedFor([area, first, second, third]: QueryKey): Asked | null {
  if (area !== "matches") return null;
  if (first === "mine" && third) return { status: third, has: (m) => isMine(m, second as Who) };
  if (!["live", "scheduled", "completed", "finished"].includes(first as string)) return null;
  return {
    status: first,
    length: typeof second === "number" ? second : undefined,
    has: (m) => !third || third === m.club_id,
  };
}

/** A list by status, whole or in parts. */
type Listed = Match[] | { pages: { matches: Match[] }[] };

/** Such a list once `fresh` is known: the match leaves the one and comes into the other. */
function relisted(list: Listed, fresh: Match, { status, length, has }: Asked): Listed {
  const belongs =
    has(fresh) && (status === "finished" ? fitsStatus(fresh.status, "completed") : fresh.status === status);
  const parts = Array.isArray(list) ? [list] : list.pages.map((p) => p.matches);
  const held = parts.some((part) => part.some((m) => m.id === fresh.id));
  if (!held && !belongs) return list;
  // As the lists are read: fixtures soonest first, anything else latest first.
  const order = status === "scheduled" ? 1 : -1;
  const next = parts.map((part, i) => {
    if (held) return belongs ? (withMatch(part, fresh) as Match[]) : part.filter((m) => m.id !== fresh.id);
    if (i > 0) return part;
    return [...part, fresh]
      .sort((a, b) => order * (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""))
      .slice(0, length);
  });
  return Array.isArray(list)
    ? next[0]!
    : { ...list, pages: list.pages.map((page, i) => ({ ...page, matches: next[i]! })) };
}

/** Puts a match that was read again into every list and page that is loaded. */
export function putMatch(queries: QueryClient, fresh: Match): void {
  for (const query of queries.getQueryCache().getAll()) {
    const { queryKey } = query;
    const { data } = query.state;
    if (!AREAS.includes(queryKey[0]) || !data) continue;
    const asked = askedFor(queryKey);
    const next = asked ? relisted(data as Listed, fresh, asked) : withMatch(data, fresh);
    if (next === data) continue;
    // Not newer for it: the rest was not read again.
    query.setState({ data: next });
    // A page has a table and sums besides, which the end of a match changes.
    const page = !Array.isArray(next) && !("pages" in (next as object)) && (next as { id?: unknown }).id !== fresh.id;
    if (page && fresh.status !== "live") void queries.invalidateQueries({ queryKey, exact: true });
  }
}

/** A match that could not be read, or is gone: what shows it is read again itself. */
export function rereadAround(queries: QueryClient, id: string): void {
  void queries.invalidateQueries(
    {
      predicate: ({ queryKey, state }) =>
        AREAS.includes(queryKey[0]) && withMatch(state.data, { id } as Match) !== state.data,
    },
    { cancelRefetch: false },
  );
}
