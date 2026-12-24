"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  AIM_MS,
  aimOf,
  touchOn,
  type Aim,
  type AimKey,
  type Touch,
} from "~/lib/auction/aim";

export interface Aimed {
  /** When the finger comes down on the key. */
  onPressIn: () => void;
  /** Asked when it lifts, before anything is sent; once for each tap. */
  mayGo: () => Aim;
  /**
   * The last tap did not count, and the key still says what it said then:
   * "Now 4,500 pts. Tap again" belongs beside it.
   */
  missed: boolean;
}

/**
 * Guards one key (or a set that changes together). `what`: all that a tap
 * would do, in one string (player, price): the key is another one once that
 * changes. `own`: the last change came from this screen's own tap, which
 * nobody has to get used to; it may be told after the change. `busy`: what is
 * on its way (`useAuctionCommands`). A missed tap is forgotten with it, as
 * what became of that is what there is to say. Without an `onPressIn` (a
 * screen reader's tap) only the wait counts.
 *
 * It belongs in a part that stays while players come and go: what a key says
 * when the hook starts counts as read, so one that starts with each player
 * would take a tap meant for the last one.
 */
export function useAim(
  what: string,
  {
    rest = AIM_MS,
    own = false,
    busy = null,
  }: { rest?: number; own?: boolean; busy?: string | null } = {},
): Aimed {
  const key = useRef<AimKey>({ what, rest, own, since: -Infinity });
  const touch = useRef<Touch | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  if (missed !== null && (busy || missed !== what)) setMissed(null);

  // Before the next tap can come in, so not an effect that waits for a paint.
  useLayoutEffect(() => {
    const { what: before, since } = key.current;
    key.current = {
      what,
      rest,
      own,
      since: before === what ? since : performance.now(),
    };
  }, [what, rest, own]);

  const onPressIn = useCallback(() => {
    touch.current = touchOn(key.current, performance.now());
  }, []);
  const mayGo = useCallback(() => {
    // No finger seen: it came down and lifted now.
    const aim = aimOf(
      key.current,
      touch.current ?? touchOn(key.current, performance.now()),
    );
    touch.current = null;
    setMissed(aim === "go" ? null : key.current.what);
    return aim;
  }, []);
  return { onPressIn, mayGo, missed: missed !== null };
}
