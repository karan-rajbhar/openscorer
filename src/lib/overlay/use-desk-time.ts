import { useEffect, useState } from "react";
import { pictureEndsAt, sceneOf, strapEndsAt, type OverlayStateDoc } from "~/lib/overlay-state";

/**
 * The server's time (ms), as far as the keys for a stream's graphics go by it
 * (`desk.ts`): each second while something is about to go by itself, and to the
 * moment as it does. `ahead`: by how much the server's clock is ahead of this
 * device's.
 */
export function useDeskTime(doc: OverlayStateDoc | null, ahead: number): number {
  const [now, setNow] = useState(Date.now);
  const all = [pictureEndsAt(sceneOf({}, doc?.scene)), strapEndsAt(doc)];
  const next = Math.min(...all.map((ends) => (ends !== null && ends > now + ahead ? ends - ahead : Infinity)));
  useEffect(() => {
    if (next === Infinity) return;
    const each = setInterval(() => setNow(Date.now()), 1000);
    const end = setTimeout(() => setNow(Math.max(next, Date.now())), Math.max(0, next - Date.now()));
    return () => {
      clearInterval(each);
      clearTimeout(end);
    };
  }, [next]);
  // What has just been put up was put up by now.
  return Math.max(now + ahead, doc?.at ?? 0);
}
