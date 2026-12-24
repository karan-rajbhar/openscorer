import { useEffect, useState } from "react";
import { getPendingCount } from "~/lib/offline-queue";

/** How much of a match waits on this phone to be sent. Looked at again only while there is something: in a sheet, where nobody scores. */
export function useUnsent(match: string): number {
  const [count, setCount] = useState(() => getPendingCount(match));
  useEffect(() => {
    if (count === 0) return;
    const timer = setInterval(() => setCount(getPendingCount(match)), 1_000);
    return () => clearInterval(timer);
  }, [count, match]);
  return count;
}

/** What a file of a match says while balls of it wait here: the site would make it without them. */
export const useFileWaits = (match: string) => (useUnsent(match) > 0 ? "Once every ball is sent" : undefined);
