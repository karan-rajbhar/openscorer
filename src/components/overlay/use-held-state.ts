"use client";

import { useState } from "react";

/**
 * The live row frozen while `held` (graphics keep showing the old score). A
 * page opened meanwhile has no older one: it keeps the first it gets.
 */
export function useHeldState<T>(state: T, held: boolean): T {
  const [frozen, setFrozen] = useState<T>(state);
  if (frozen !== state && (!held || frozen === null)) setFrozen(state);
  return held ? frozen : state;
}
