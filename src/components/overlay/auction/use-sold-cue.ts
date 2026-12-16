"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveLast } from "~/lib/auction/types";
import { cueKeyOf, isFreshCue, SOLD_SHOW_MS } from "./view-model";

/**
 * The outcome graphic on air, from `live.last`: each outcome plays once,
 * for `SOLD_SHOW_MS`. One already there when the screen loads plays only
 * if it is a few seconds old by the server's clock (`isFreshCue`), so a
 * reloaded OBS source does not announce an old sale again; one taken back
 * (Undo clears `live.last`) comes off at once.
 *
 * `loaded`: the live document is in. `offsetMs`: the server's clock minus
 * this device's.
 */
export function useSoldCue(
  last: LiveLast | null,
  { loaded, offsetMs }: { loaded: boolean; offsetMs: number },
): LiveLast | null {
  const [cue, setCue] = useState<LiveLast | null>(null);
  const seen = useRef<string | null | undefined>(undefined);
  const lastRef = useRef(last);
  useEffect(() => {
    lastRef.current = last;
  });

  const key = last ? cueKeyOf(last) : null;
  useEffect(() => {
    if (!loaded) return;
    const first = seen.current === undefined;
    if (key === seen.current) return;
    seen.current = key;
    const next = lastRef.current;
    if (next && first && !isFreshCue(next, Date.now() + offsetMs)) return;
    setCue(next);
  }, [loaded, key, offsetMs]);

  useEffect(() => {
    if (!cue) return;
    const timer = setTimeout(() => setCue(null), SOLD_SHOW_MS);
    return () => clearTimeout(timer);
  }, [cue]);

  return cue;
}
