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
