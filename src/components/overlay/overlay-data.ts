"use client";

/**
 * Data the overlay's cards read when they are shown, never per ball: the
 * overlay itself stays on the single `live_state` listener. What a card needs
 * that comes by itself is read a little before (`soon`), so that it does not
 * come in empty.
 *
 * - {@link useDocWhenShown}: one read of a document when a card appears;
 *   showing it again reuses that read unless the score moved since.
 * - {@link useFreshMatch}: the page's match, read again from
 *   `GET /api/overlay/match/{id}` ({@link loadOverlayData}) when the match
 *   document changes (`live_state.match_rev`: player of the match, settings,
 *   toss, result) or a squad does (a `live_state` version that wrote no
 *   innings and no overs), never per ball.
 * - {@link useStageMatch}: the page's match with every innings' scorecard
 *   from `live_scorecard/{matchId}`, followed (1 read, then 1 per change)
 *   only while a graphic showing scorecards is on air or comes next; the
 *   cards read their innings from it ({@link useScorecardInnings}).
 * - {@link usePlayerProfile}: career figures and photo (2 reads per player
 *   per innings, cached).
 * - {@link useInningsBallLog}: the ball log for charts and the wagon wheel
 *   (an innings' `overs` documents, 1 read each, when a chart shows and the
 *   innings has moved since the last read; a finished innings is read once).
 *
 * Demo matches (id "test") read nothing: cards use the page's match.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { getFirebaseDb } from "~/lib/firebase/client";
import { readDoc } from "~/lib/firebase/realtime";
import {
  ballRowsOf,
  bySeq,
  OVERS_COLLECTION,
  type OversRow,
} from "~/lib/firebase/scorecard";
import type { PlayerCareerStatsRow, UsersRow } from "~/lib/firebase/types";
import {
  applyLiveScorecard,
  LIVE_REFETCH_DELAY_MS,
  liveChangesBetween,
  useLiveScorecard,
  type LiveSnapshot,
} from "~/lib/hooks/useLiveState";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import type { LiveMatchState } from "./types";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A real match id (the overlay's demo uses "test"). */
export function isLiveMatchId(id: string | null | undefined): id is string {
  return !!id && UUID.test(id);
}

interface CacheEntry {
  freshness: string;
  data: unknown;
}

const docCache = new Map<string, CacheEntry>();

/** Forget cached reads (tests). */
export function clearOverlayDocCache(): void {
  docCache.clear();
}

/**
 * One read of `table/id` when `active` turns on. While the card stays up
 * the result is kept; a later showing reads again only when `freshness`
 * differs from the cached read's.
 */
export function useDocWhenShown<T>(
  table: string,
  id: string | null | undefined,
  active: boolean,
  freshness = "",
): { data: T | null; loaded: boolean } {
  const key = id ? `${table}/${id}` : null;
  const cached = key ? docCache.get(key) : undefined;
  // Kept with the document it is about, so another player's never shows.
  const [read, setRead] = useState<{
    key: string | null;
    data: T | null;
    loaded: boolean;
  }>({ key, data: (cached?.data as T | undefined) ?? null, loaded: !!cached });
  const freshnessRef = useRef(freshness);
  // Declared before the read below, so it runs first.
  useEffect(() => {
    freshnessRef.current = freshness;
  });

  useEffect(() => {
    if (!active || !key || !id) return;
    const hit = docCache.get(key);
    if (hit && hit.freshness === freshnessRef.current) {
      setRead({ key, data: hit.data as T | null, loaded: true });
      return;
    }
    let cancelled = false;
    const wanted = freshnessRef.current;
    readDoc<T>(getFirebaseDb(), table, id)
      .then((doc) => {
        docCache.set(key, { freshness: wanted, data: doc });
        if (!cancelled) setRead({ key, data: doc, loaded: true });
      })
      .catch((err) => {
        console.error(`[overlay] could not read ${key}:`, err);
        if (!cancelled) setRead({ key, data: null, loaded: true });
      });
    return () => {
      cancelled = true;
    };
  }, [active, key, id, table]);

  if (read.key === key) return { data: read.data, loaded: read.loaded };
  // Another document than the last read: its cached read, else nothing yet.
  return cached
    ? { data: cached.data as T | null, loaded: true }
    : { data: null, loaded: false };
}

export interface OverlayData {
  live: LiveMatchState | null;
  match: Match | null;
  /** Server clock when the data was read (ms). */
  serverNow?: number;
}

/**
 * The overlay's data for a match, from the stable `/api/overlay/match/{id}`
 * route (a page left open in OBS outlives deploys, which would break a
 * server action). Null when it is gone (404); a failed read (a server
 * error, no connection) throws, so the caller can try again.
 */
export async function loadOverlayData(
  matchId: string,
  signal?: AbortSignal,
): Promise<OverlayData | null> {
  const res = await fetch(`/api/overlay/match/${encodeURIComponent(matchId)}`, {
    cache: "no-store",
    signal,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`overlay data: ${res.status}`);
  return (await res.json()) as OverlayData;
}

/** Wait before trying a failed load again: 2 s, doubling, at most 30 s. */
export const retryDelay = (attempt: number) => Math.min(30_000, 2_000 * 2 ** attempt);

/**
 * Whether the `live_state` versions after `from` up to `to` changed the
 * match document or a squad, not the score: `match_rev` moved, or every
 * version wrote no innings and no overs (`notifySquadChanged`'s bump).
 */
function matchChanged(
  matchId: string,
  from: { version: number; rev: string | null },
  to: { version: number; rev: string | null },
): boolean {
  if (to.version <= from.version) return false;
  if (from.rev !== null && to.rev !== null && from.rev !== to.rev) return true;
  const changes = liveChangesBetween(matchId, from.version, to.version);
  return !!changes && !changes.overs.length && !changes.innings.length;
}

/**
 * The page's match, read again when the match document or a squad changes
 * (see {@link matchChanged}; one read of the route a short while after, so
 * a burst of changes costs one), never per ball. A failed read is tried
 * again: nothing else would bring what changed.
 */
export function useFreshMatch(
  matchId: string,
  initial: Match | null,
  live: Pick<LiveSnapshot, "version" | "matchRev">,
): Match | null {
  const [match, setMatch] = useState(initial);
  const [from, setFrom] = useState(initial);
  if (from !== initial) {
    setFrom(initial);
    setMatch(initial);
  }
  const seen = useRef<{ version: number; rev: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (live.version === null || !isLiveMatchId(matchId)) return;
    const before = seen.current;
    const now = { version: live.version, rev: live.matchRev };
    seen.current = now;
    // A page whose match could not be read when it opened asks for it.
    if (before ? !matchChanged(matchId, before, now) : initial) return;
    const read = (attempt: number, wait: number) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        loadOverlayData(matchId, controller.signal)
          .then((data) => {
            if (!controller.signal.aborted && data?.match) setMatch(data.match);
          })
          .catch((err: unknown) => {
            if (controller.signal.aborted) return;
            console.error("[overlay] could not read the match again:", err);
            read(attempt + 1, retryDelay(attempt));
          });
      }, wait);
    };
    read(0, LIVE_REFETCH_DELAY_MS);
  }, [matchId, initial, live.version, live.matchRev]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      request.current?.abort();
    },
    [],
  );
  return match;
}

/** Suite views and cards that show innings figures (scorecards, charts). */
const SCORECARD_VIEWS = new Set<string>([
  "2",
  "3",
  "4",
  "5",
  "8",
  "14",
  "21",
  "22",
  "23",
  "29",
  "40",
  "41",
  "48",
  "45",
]);
const SCORECARD_CARDS = new Set<string>([
  "scorecard",
  "result",
  "over_summary",
  "partnership",
]);

/** Charts that come by themselves (`show/turns.ts`), drawn from every ball. */
const CHART_VIEWS = new Set<string>(["21", "22"]);

/** Whether what is on air shows innings figures. */
export function showsScorecard(
  view: string | null | undefined,
  card: string | null | undefined,
): boolean {
  return (
    (!!view && SCORECARD_VIEWS.has(view)) ||
    (!!card && SCORECARD_CARDS.has(card))
  );
}

/**
 * `value`, each change shown `delayMs` later (the first one at once, and
 * the first after nothing). For a stream whose video runs behind the
 * scoring (`?delay=`).
 */
export function useDelayed<T>(value: T, delayMs: number): T {
  const [shown, setShown] = useState(value);
  const none = (v: T) => v === null || v === undefined;
  if (delayMs > 0 && none(shown) && !none(value)) setShown(value);
  useEffect(() => {
    const id = setTimeout(() => setShown(value), Math.max(0, delayMs));
    return () => {
      // Each change gets its own timer: none is dropped by the next one.
      if (delayMs <= 0) clearTimeout(id);
    };
  }, [value, delayMs]);
  return delayMs > 0 ? shown : value;
}

/**
 * The page's match with the live scorecard applied while a scorecard
 * graphic is on air (the overlay and the control room's preview alike), or
 * comes next (`soon`, from `useOverlayLayers`).
 * With `delayMs` (`?delay=`) each change of the scorecard is held that
 * long, like the score; the first one read shows at once, so it must be the
 * server's and not the one of the last graphic.
 */
export function useStageMatch(
  matchId: string,
  match: Match | null,
  { view, card, soon }: {
    view?: string | null;
    card?: string | null;
    soon?: { view: string | null; card: string } | null;
  },
  delayMs = 0,
): Match | null {
  const scorecard = useLiveScorecard(matchId, {
    enabled:
      isLiveMatchId(matchId) &&
      (showsScorecard(view, card) || showsScorecard(soon?.view, soon?.card)),
    stored: false,
  });
  const doc = useDelayed(scorecard.doc, delayMs);
  const shown = useMemo(
    () => (match ? applyLiveScorecard(match, doc) : null),
    [match, doc],
  );
  const { innings } = useChartInnings(shown);
  useInningsBallLog(
    { match_id: matchId },
    innings,
    !!doc && !!soon?.view && CHART_VIEWS.has(soon.view),
  );
  return shown;
}

/** Every innings of the match (as `useStageMatch` keeps it), in order. */
export function useScorecardInnings(
  match: Match | null | undefined,
): { innings: Innings[] } {
  const innings = useMemo(
    () =>
      [...(match?.innings ?? [])].sort(
        (a, b) => a.innings_number - b.innings_number,
      ),
    [match],
  );
  return { innings };
}

/** The two innings a chart compares. */
export function useChartInnings(
  match: Match | null | undefined,
): { innings: Innings[] } {
  const { innings } = useScorecardInnings(match);
  return {
    innings: useMemo(
      () => innings.filter((i) => i.innings_number <= 2),
      [innings],
    ),
  };
}

export interface PlayerProfile {
  career: PlayerCareerStatsRow | null;
  avatarUrl: string | null;
}

/**
 * A player's career figures and photo, read when their card shows (a real
 * match only); cached for the innings.
 */
export function usePlayerProfile(
  state: LiveMatchState,
  userId: string | null | undefined,
  active: boolean,
): { profile: PlayerProfile; loaded: boolean } {
  const id = isLiveMatchId(state.match_id) && userId ? userId : null;
  const freshness = String(state.innings_number ?? "");
  const career = useDocWhenShown<PlayerCareerStatsRow>(
    "player_career_stats",
    id,
    active,
    freshness,
  );
  const user = useDocWhenShown<UsersRow>("users", id, active, freshness);
  return {
    profile: {
      career: career.data,
      avatarUrl: user.data?.avatar_url ?? null,
    },
    loaded: career.loaded && user.loaded,
  };
}

const ballsCache = new Map<string, { freshness: string; balls: BallEvent[] }>();

/** An innings' balls from its over documents (one read per over). */
async function readInningsBalls(innings: Innings): Promise<BallEvent[]> {
  const snap = await getDocs(
    query(
      collection(getFirebaseDb(), OVERS_COLLECTION),
      where("innings_id", "==", innings.id),
    ),
  );
  const rows = snap.docs.flatMap((d) =>
    ballRowsOf(d.data() as OversRow),
  );
  return rows.sort(bySeq).map(
    (b) =>
      ({
        ...b,
        runs_scored: b.runs_scored ?? 0,
        extras: b.extras ?? 0,
        is_wicket: b.is_wicket === true,
        innings: {
          innings_number: innings.innings_number,
          team_id: innings.team_id,
        },
      }) as unknown as BallEvent,
  );
}

const inningsFreshness = (i: Innings) =>
  `${i.total_runs}:${i.total_wickets}:${i.total_balls}:${i.is_completed}`;

/**
 * Each innings' balls (charts, wagon wheel) while `active`: demo innings
 * carry theirs; a real innings is read from its `overs` documents when it
 * has moved since the last read. Null while loading.
 */
export function useInningsBallLog(
  state: Pick<LiveMatchState, "match_id">,
  innings: Innings[],
  active: boolean,
): Map<string, BallEvent[]> | null {
  const live = isLiveMatchId(state.match_id);
  // Bumped when a read finishes, so the result below is recomputed.
  const [version, setVersion] = useState(0);
  const key = innings.map((i) => `${i.id}@${inningsFreshness(i)}`).join("|");

  useEffect(() => {
    if (!active || !live) return;
    const stale = innings.filter(
      (i) => ballsCache.get(i.id)?.freshness !== inningsFreshness(i),
    );
    if (!stale.length) return;
    let cancelled = false;
    Promise.all(
      stale.map(async (i) => {
        const balls = await readInningsBalls(i);
        ballsCache.set(i.id, { freshness: inningsFreshness(i), balls });
      }),
    )
      .catch((err) =>
        console.error("[overlay] could not read the ball log:", err),
      )
      .finally(() => {
        if (!cancelled) setVersion((v) => v + 1);
      });
    return () => {
      cancelled = true;
    };
    // `key` names the innings and their totals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, live, key]);

  return useMemo(() => {
    const out = new Map<string, BallEvent[]>();
    for (const i of innings) {
      if (i.ball_by_ball?.length) {
        out.set(i.id, i.ball_by_ball);
        continue;
      }
      if (!live) continue;
      const hit = ballsCache.get(i.id);
      // Not read yet (or moved since): wait for the read.
      if (!hit || hit.freshness !== inningsFreshness(i)) return null;
      out.set(i.id, hit.balls);
    }
    return out;
    // `version` marks a finished read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [innings, live, version]);
}
