"use client";

import { AIM_MS, type Aim } from "~/lib/auction/aim";

export interface Aimed {
  /** When the finger comes down on the key. */
  onPressIn: () => void;
  /** Asked when it lifts, before anything is sent. */
  mayGo: () => Aim;
}

/**
 * Guards one key (or a set that changes together). `what`: all that a tap
 * would do, in one string (player, price): the key is another one once that
 * changes. `own`: the last change came from this screen's own tap, which
 * nobody has to get used to.
 */
export function useAim(
  _what: string,
  _options: { rest?: number; own?: boolean } = { rest: AIM_MS },
): Aimed {
  return { onPressIn: () => undefined, mayGo: () => "go" };
}
