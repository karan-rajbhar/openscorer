import { useState } from "react";

export interface Draft<D> {
  now: D;
  set: (part: Partial<D>) => void;
  /** It is saved: the next one starts empty. */
  done: () => void;
}

/**
 * What is typed in a sheet, kept by club until it is saved: a sheet is soon
 * pulled down by mistake, and what is in it starts anew each time it opens.
 */
export function useDraft<D extends object>(kept: Map<string, D>, id: string, empty: D): Draft<D> {
  const [now, setNow] = useState(kept.get(id) ?? empty);
  const set = (part: Partial<D>) => {
    const next = { ...(kept.get(id) ?? empty), ...part };
    kept.set(id, next);
    setNow(next);
  };
  return { now, set, done: () => kept.delete(id) };
}
