import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useState } from "react";

const TAG = "scoring";

/** The screen stays on while a match is scored (`~/lib/hooks/useWakeLock`). */
export function useWakeLock(enabled = false) {
  const [isLocked, setLocked] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let over = false;
    activateKeepAwakeAsync(TAG).then(
      () => !over && setLocked(true),
      () => undefined,
    );
    return () => {
      over = true;
      setLocked(false);
      deactivateKeepAwake(TAG).catch(() => undefined);
    };
  }, [enabled]);
  return { isSupported: true, isLocked };
}
