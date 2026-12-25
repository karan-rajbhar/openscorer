"use client";

/**
 * The tournament's table, leaders and next match for a match's stream. Read
 * when the page opens, half a minute after an innings or the match has ended,
 * and before one of them is shown when ours is older than five minutes: a
 * stream that is left open asks for nothing. What fails is tried again a
 * minute later.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { readTables } from "~/lib/overlay/tables";
import { isLiveMatchId } from "./overlay-data";
import { overlayPhaseOf } from "./packages/shared/facts";
import type { LiveMatchState, OverlaySnapshots } from "./types";

/** By then the server has worked out what the innings changed. */
const AFTER_END_MS = 30_000;
const OLD_MS = 5 * 60_000;
const AGAIN_MS = 60_000;
/** The show does not wait for them any longer. */
const WAIT_MS = 5_000;

/** The views that show some of it. */
const TABLE_VIEWS = new Set<string>(["20", "43", "44", "47", "36", "37", "38", "39"]);
export const showsTables = (view: string | null | undefined) => !!view && TABLE_VIEWS.has(view);

interface Read {
  found: OverlaySnapshots | null;
  /** When it was tried last (this device's clock, ms), and in which part of the match. */
  at: number;
  part: string;
  failed: boolean;
}

/** How long until they are read again; null: not as things are. */
function nextReadIn(read: Read | null, part: string, shown: boolean): number | null {
  if (!read) return 0;
  const since = Date.now() - read.at;
  if (read.failed) return AGAIN_MS - since;
  if (read.part !== part) return AFTER_END_MS;
  return shown ? OLD_MS - since : null;
}

/**
 * With what the control room sent (`stored`; undefined: not known yet) where
 * there is nothing newer; null: there are none; undefined: not known yet.
 * `shown`: one of them is on air, or soon.
 */
export function useTables(
  state: LiveMatchState | null,
  stored: OverlaySnapshots | null | undefined,
  shown: boolean,
): OverlaySnapshots | null | undefined {
  const matchId = state?.tournament_name && isLiveMatchId(state.match_id) ? state.match_id : null;
  const part = state ? `${state.innings_number ?? 0}-${overlayPhaseOf(state) === "done"}` : "";
  const [read, setRead] = useState<Read | null>(null);

  useEffect(() => {
    const wait = matchId && nextReadIn(read, part, shown);
    if (!matchId || wait === null) return;
    let gone = false;
    const done = (found: OverlaySnapshots | null) => {
      if (!gone) setRead({ found: found ?? read?.found ?? null, at: Date.now(), part, failed: !found });
    };
    const timer = setTimeout(() => readTables(matchId).then(done, () => done(null)), Math.max(0, wait as number));
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [matchId, part, shown, read]);

  // What the control room sends while this page is open is newer than what was read.
  const sent = useRef<string>(undefined);
  useEffect(() => {
    if (stored === undefined) return;
    const now = JSON.stringify(stored);
    if (sent.current !== undefined && sent.current !== now) setRead((r) => r && { ...r, found: { ...r.found, ...stored } });
    sent.current = now;
  }, [stored]);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), WAIT_MS);
    return () => clearTimeout(id);
  }, []);

  return useMemo(() => {
    if (matchId && !read && !waited) return undefined;
    const found = matchId ? read?.found : null;
    if (!found) return stored ?? null;
    // The producer may have picked the wickets as "the" list.
    const wickets = !!found.mostWickets && stored?.leaderboard?.title === found.mostWickets.title;
    return { ...stored, ...found, ...(wickets && { leaderboard: found.mostWickets }) };
  }, [matchId, read, waited, stored]);
}
