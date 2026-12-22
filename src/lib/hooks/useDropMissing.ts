"use client";

import { useEffect, useRef } from "react";

/**
 * Takes back a pick whose player has left the list it was made from. A
 * player added while scoring is shown and picked at once; when the server
 * then refuses the addition the squad is read again without them, and a
 * pick that stayed could still be confirmed: a bowler the squad does not
 * have. A pick that never was in the list (just added, "Not sure who") is
 * left alone.
 */
export function useDropMissing(
  listed: readonly string[],
  picked: string | null | undefined,
  drop: (id: string) => void,
): void {
  /** The pick, once it has been seen in the list. */
  const held = useRef<string | null>(null);
  const isListed = Boolean(picked && listed.includes(picked));
  useEffect(() => {
    if (!picked) {
      held.current = null;
    } else if (isListed) {
      held.current = picked;
    } else if (held.current === picked) {
      held.current = null;
      drop(picked);
    }
  });
}
