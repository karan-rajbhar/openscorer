import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useId, useState } from "react";

/** The screen stays on while a match is scored, or an auction runs (`~/lib/hooks/useWakeLock`). */
export function useWakeLock(enabled = false) {
  // Each page its own: with one for all, a page that closes lets the phone sleep under the one that took its place.
  const tag = useId();
  const [isLocked, setLocked] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let over = false;
    activateKeepAwakeAsync(tag).then(
      () => !over && setLocked(true),
      () => undefined,
    );
    return () => {
      over = true;
      setLocked(false);
      deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [enabled, tag]);
  return { isSupported: true, isLocked };
}
