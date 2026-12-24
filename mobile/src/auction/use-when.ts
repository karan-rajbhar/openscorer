import { useEffect, useEffectEvent } from "react";

/** Once, each time it comes to be so: for what the documents bring and no tap here did. In words, once for each that are not empty. */
export function useWhen(so: boolean | string, then: () => void): void {
  const now = useEffectEvent(then);
  useEffect(() => { if (so) now(); }, [so]);
}
