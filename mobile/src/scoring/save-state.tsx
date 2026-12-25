import { Check, CircleAlert, CloudOff } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { play } from "@/bridge/haptics";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useHeldBall } from "~/lib/hooks/useHeldBall";
import { useTakingLong } from "~/lib/hooks/useTakingLong";

/** Felt once the balls scored without internet have all arrived. */
function useKeptBallsSent(waiting: number, offline: boolean, failed: number): void {
  const kept = useRef(false);
  useEffect(() => {
    if (offline && waiting > 0) kept.current = true;
    if (!kept.current || offline || waiting > 0) return;
    kept.current = false;
    if (failed === 0) play("sent");
  }, [waiting, offline, failed]);
}

/** Whether the balls are safe: quiet when they are, clear when they are not. */
export function SaveState({ s }: { s: LoadedScreen }) {
  const colors = useColors();
  const n = s.pendingCount;
  // One held back while its scorer is asked where it went is not late.
  const late = n - (useHeldBall(s.matchId) ? 1 : 0);
  const saving = late > 0 || s.isSaving || s.isProcessing;
  const slow = useTakingLong(saving, 2_000);
  useKeptBallsSent(n, s.isOffline, s.deadLetterCount);
  // Balls that did not get there show whatever became of the match since: it
  // may have been finished, or the scorer taken off it, from another phone.
  const scoring = s.match.status === "live" && s.isScorer;
  if (!scoring && n === 0 && s.deadLetterCount === 0) return null;
  const look = s.deadLetterCount > 0
    ? { icon: <CircleAlert size={16} color={colors.danger} />, text: `${s.deadLetterCount} not saved`, press: () => s.setShowUnsaved(true) }
    : s.isOffline
      ? { icon: <CloudOff size={16} color={colors.warning} />, text: n ? `Offline · ${n} kept` : "Offline", press: undefined }
      : s.syncStuck && late > 0
        ? { icon: <CircleAlert size={16} color={colors.danger} />, text: s.refusedHead ? "Not saved" : "Not saved: try again", press: () => void s.flushOfflineQueue() }
        : slow
          ? { icon: <ActivityIndicator size="small" color={colors.mutedText} />, text: "Saving", press: undefined }
          : { icon: <Check size={16} color={colors.mutedText} />, text: "Saved", press: undefined };
  return (
    <Press onPress={look.press} disabled={!look.press} accessibilityLabel={look.text} testID="save-state" hitSlop={8} style={{ borderRadius: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {look.icon}
        <T v="small" c="muted" maxFontSizeMultiplier={1.2}>{look.text}</T>
      </View>
    </Press>
  );
}
