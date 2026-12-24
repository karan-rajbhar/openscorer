import { useCallback, useSyncExternalStore } from "react";
import { useCountdown } from "~/components/auction/use-auction";
import { T } from "@/ui/text";
import type { LiveAuction } from "./use-live-auction";

const never = () => () => undefined;

/**
 * The seconds left for the player who is up. A part of its own, so that the
 * page around it is not drawn again each second; nothing where no clock runs,
 * while it is paused, until the server's time is known, and without a line,
 * when nobody knows what has been bid since.
 */
export function Clock({ now, v = "title" }: { now: LiveAuction; v?: "heading" | "title" }) {
  const running = now.offset !== null && now.status === "live" && now.line !== "none" ? now.live?.lot?.deadline : null;
  const seconds = useCountdown(running, now.offset ?? 0);
  if (seconds === null) return null;
  return (
    <T v={v} figures accessibilityRole="timer" accessibilityLabel={`${seconds} seconds left`} c={now.line === "old" ? "muted" : seconds <= 5 ? "danger" : "foreground"}>
      {seconds}s
    </T>
  );
}

/** Whether the clock has run out, for a page that says something else then. Drawn again only as that changes. */
export function useTimeUp({ live, offset, status }: LiveAuction): boolean {
  const deadline = offset !== null && status === "live" ? (live?.lot?.deadline ?? null) : null;
  const up = useCallback(() => deadline !== null && Date.parse(deadline) <= Date.now() + (offset ?? 0), [deadline, offset]);
  const follow = useCallback((changed: () => void) => {
    const timer = setInterval(changed, 250);
    return () => clearInterval(timer);
  }, []);
  return useSyncExternalStore(deadline === null ? never : follow, up);
}
