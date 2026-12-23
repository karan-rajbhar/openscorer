import { useState } from "react";
import { useAct } from "@/data/use-act";

export interface Draft<D> {
  now: D;
  set: (part: Partial<D>) => void;
  /** This one is saved, and the next starts empty, if it is not begun yet. To be said in what `act` sends: the sheet may be closed by then. */
  done: () => void;
}

/**
 * What is typed in a sheet, kept by club until it is saved: a sheet is soon
 * pulled down by mistake, and what is in it starts anew each time it opens.
 */
export function useDraft<D extends object>(kept: Map<string, D>, id: string, empty: D): Draft<D> {
  const { busy } = useAct();
  const [now, setNow] = useState(kept.get(id) ?? empty);
  // Opened again while it is on its way: only the answer says whether it is still to be saved.
  const [early, setEarly] = useState(busy);
  if (early && !busy) {
    setEarly(false);
    setNow(kept.get(id) ?? empty);
  }
  const set = (part: Partial<D>) => {
    const next = { ...(kept.get(id) ?? empty), ...part };
    kept.set(id, next);
    setNow(next);
  };
  const done = () => {
    if (kept.get(id) === now) kept.delete(id);
  };
  return { now, set, done };
}
