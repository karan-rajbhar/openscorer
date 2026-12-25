"use client";

import { useState } from "react";

/** The live row frozen while `held` (graphics keep showing the old score). */
export function useHeldState<T>(state: T, held: boolean): T {
  const [frozen, setFrozen] = useState<T>(state);
  if (!held && frozen !== state) setFrozen(state);
  return held ? frozen : state;
}
