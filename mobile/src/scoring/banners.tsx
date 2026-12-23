import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { inningsOverNotice } from "~/app/matches/[id]/score/innings-notice";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { oversFromBalls } from "~/lib/cricket";
import { playBreakName } from "~/lib/multi-innings";
import { go } from "@/ui/go";
import { discardWords, refusedWords } from "./words";

function Banner({ title, text, action, onAction, busy, second, onSecond, testID }: {
  title: string; text?: string | null; action?: string | null; onAction?: () => void; busy?: boolean; second?: string; onSecond?: () => void; testID?: string;
}) {
  const colors = useColors();
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.soft, borderRadius: radius.lg, padding: 16, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <T v="strong">{title}</T>
        {text ? <T v="small" c="muted">{text}</T> : null}
      </View>
      {action ? <Button testID={testID} wide label={action} busy={busy} onPress={() => onAction?.()} /> : null}
      {second ? <Button wide look="outline" label={second} onPress={() => onSecond?.()} /> : null}
    </View>
  );
}

/** The server said no to one change, and all that came after waits behind it. */
export function Refused({ s }: { s: LoadedScreen }) {
  // Without signal nothing can be sent anyway: the status says so.
  if (!s.refusedHead || s.isOffline) return null;
  const words = refusedWords(s.refusedHeadText, s.refusedHead.lastError, s.pendingCount);
  return <Banner testID="refused-retry" title={words.title} text={words.text} action="Try again" busy={s.isSaving || s.isProcessing} onAction={() => void s.flushOfflineQueue()} second="Discard it" onSecond={() => s.setConfirmSkip(true)} />;
}

/** Asked once, with the change named; then it is gone from the phone too. */
export function DiscardSheet({ s }: { s: LoadedScreen }) {
  const close = () => s.setConfirmSkip(false);
  const discard = async () => {
    close();
    const gone = await s.handleSkipHeadAction();
    if (gone) s.handleDiscardDeadLetter(gone.queueId);
    else toast.error("It could not be discarded. Try again.");
  };
  return (
    <Sheet
      open={s.confirmSkip && Boolean(s.refusedHead)}
      onClose={close}
      title={`Discard “${s.refusedHeadText ?? "this change"}”?`}
      footer={
        <>
          <Button testID="refused-discard" wide look="danger" label="Discard it" busy={s.isProcessing} onPress={() => void discard()} />
          <Button wide look="outline" label="Keep it" onPress={close} />
        </>
      }
    >
      <T c="muted">{discardWords(s.pendingCount)}</T>
    </Sheet>
  );
}

/** What the match waits for, one thing at a time, with the button that does it. */
export function Banners({ s }: { s: LoadedScreen }) {
  const { match, currentInnings: inn, isScorer, strikerId, nonStrikerId } = s;
  const bpo = match.balls_per_over ?? 6;
  const sideOf = (id?: string | null) => (id === match.team2_id ? match.team2 : match.team1)?.name ?? "";
  if (match.status === "live" && match.play_break) {
    return <Banner title={playBreakName(match.play_break)} text={match.play_break === "stumps" ? "Play has ended for the day." : "Scoring goes on when play does."} action={isScorer ? (match.play_break === "stumps" ? `Start day ${(match.current_day ?? 1) + 1}` : "Resume play") : null} busy={s.isProcessing} onAction={() => void s.handlePlayBreak(match.play_break === "stumps" ? "next_day" : "resume")} />;
  }
  if (s.isInningsComplete) {
    const n = inningsOverNotice({ isChase: s.isChase, isOffline: s.isOffline, awaitingServer: s.awaitingServer });
    return <Banner testID="innings-over" title={n.title} text={n.text} action={n.action && isScorer ? (n.action === "finish" ? "Finish the match" : "End innings") : null} busy={s.isProcessing} onAction={() => void s.handleEndInnings()} />;
  }
  if (s.atInningsBreak) {
    const closed = (match.innings ?? []).find((i) => i.innings_number === (inn?.innings_number ?? 1) - 1);
    return (
      <Banner
        testID="next-innings"
        title={closed ? `${sideOf(closed.team_id)} ${closed.total_runs ?? 0}/${closed.total_wickets ?? 0} (${oversFromBalls(closed.total_balls ?? 0, bpo)} ov)` : "Innings break"}
        text={inn?.target_runs ? `${sideOf(inn.team_id)} need ${inn.target_runs} to win.` : `${sideOf(inn?.team_id)} bat next.`}
        action={isScorer ? (s.isChase ? "Start the chase" : "Start the next innings") : null}
        busy={s.isProcessing}
        onAction={s.startNextInnings}
        second="Check the scorecard"
        onSecond={() => go(`/matches/${s.matchId}?tab=scorecard`)}
      />
    );
  }
  if (match.status === "live" && (!strikerId || !nonStrikerId)) {
    const one = Boolean(strikerId) !== Boolean(nonStrikerId);
    return <Banner testID="choose-batters" title={one ? "A new batter comes in" : "Who opens the batting?"} action={isScorer ? (one ? "Choose the batter" : "Choose the batters") : null} busy={s.isProcessing} onAction={() => s.setShowSelectBatsmen(true)} />;
  }
  if (s.isOverComplete) {
    const start = (inn?.total_balls ?? 0) === 0;
    return <Banner testID="choose-bowler" title={start ? "Who opens the bowling?" : `Over ${match.current_over} is complete`} action={isScorer ? "Choose the bowler" : null} busy={s.isProcessing} onAction={() => s.setShowSelectBowler(true)} />;
  }
  return null;
}
