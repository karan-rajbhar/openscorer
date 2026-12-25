import type { Choice, CommandRecord } from "~/components/overlay/use-overlay-producer";
import { applyOverlayPatch, overlayPatchOf, type OverlayStateDoc } from "~/lib/overlay-state";

type Tap = Pick<Choice, "command" | "at">;

/**
 * What a stream shows, as it is once every tap is through: a tap shows at
 * once, not when its answer is there. `waiting`: those that follow the latest
 * one (`choose` of `useOverlayProducer`). `ahead`: how far the server's clock
 * is before this one, for what is there for some seconds.
 */
export function asSent(
  doc: OverlayStateDoc | null,
  last: (Tap & Pick<CommandRecord, "status" | "seen">) | null,
  { waiting = [], ahead = 0 }: { waiting?: readonly Tap[]; ahead?: number } = {},
): OverlayStateDoc | null {
  // Once it is stored a later version has it, and what somebody else did after it.
  const under = last?.status === "sending" || (last?.status === "sent" && (doc?.version ?? 0) <= last.seen);
  const taps = last && under ? [last, ...waiting] : waiting;
  return taps.reduce((now, { command, at }) => {
    const patch = overlayPatchOf(command, at + ahead);
    return patch ? applyOverlayPatch(now, patch, null, at + ahead) : now;
  }, doc);
}
