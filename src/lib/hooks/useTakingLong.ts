"use client";

import { useEffect, useState } from "react";

/**
 * Whether `active` work has been going on for longer than `afterMs`: for a
 * progress sign that keeps quiet about what is quick. A save that is done
 * in a moment needs no spinner (one on every ball makes ordinary scoring
 * look like trouble); one that drags does. False again the moment the work
 * is done.
 */
export function useTakingLong(active: boolean, afterMs: number): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setLong(true), afterMs);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [active, afterMs]);
  return active && long;
}
