import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent, useState } from "react";
import { AppState } from "react-native";
import { toast } from "@/bridge/toast";
import { whyFailed } from "@/ui/load-state";

/** All tabs are drawn when the app starts. One that nobody has opened yet reads nothing. */
export function useOpened(): boolean {
  const front = useIsFocused();
  const [opened, setOpened] = useState(front);
  if (front && !opened) setOpened(true);
  return opened;
}

interface Shown {
  isEnabled: boolean;
  dataUpdatedAt: number;
  refetch: (options?: { cancelRefetch?: boolean }) => Promise<{ error: unknown }>;
}

/**
 * Keeps what a tab shows fresh. Tabs stay drawn for days, behind each other
 * and behind the pages opened from them: what is older than its time is read
 * again when the tab comes to the front, or the app does with it in front.
 * Behind, it costs nothing. `refresh` is what pulling the page down does (all
 * of it is read again). `now` is when something was last read: "today" and
 * "good morning" do not last either.
 */
export function useKeptFresh(lists: readonly (readonly [list: Shown, afterMs: number])[]): { refresh: () => Promise<void>; now: Date } {
  const front = useIsFocused();
  const [drawn] = useState(Date.now);
  const look = useEffectEvent(() => {
    for (const [list, after] of lists) {
      if (list.isEnabled && Date.now() - list.dataUpdatedAt > after) void list.refetch({ cancelRefetch: false });
    }
  });
  useEffect(() => {
    if (!front) return;
    look();
    const app = AppState.addEventListener("change", (state) => { if (state === "active") look(); });
    return () => app.remove();
  }, [front]);
  const refresh = async () => {
    // Without a network a query waits for one, and the wheel would turn until then.
    const read = navigator.onLine ? await Promise.all(lists.filter(([list]) => list.isEnabled).map(([list]) => list.refetch())) : [{ error: "offline" }];
    const failed = read.find((r) => r.error);
    // What was there stays, so it would look as if there were no news.
    if (failed) toast.error("Could not refresh", { description: whyFailed(failed.error) });
  };
  return { refresh, now: new Date(Math.max(drawn, ...lists.map(([list]) => list.dataUpdatedAt))) };
}
