import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useEffectEvent } from "react";

/** What a link asked for beside its page (`?report=1`, see `where.ts`): done once that is there and in front. Then it is forgotten, and the same link works again. */
export function useAsked(name: string, open: (asked: string) => void): void {
  const asked = useLocalSearchParams()[name];
  const front = useIsFocused();
  const act = useEffectEvent(open);
  useEffect(() => {
    if (!asked || !front) return;
    router.setParams({ [name]: undefined });
    act(String(asked));
  }, [asked, front, name]);
}
