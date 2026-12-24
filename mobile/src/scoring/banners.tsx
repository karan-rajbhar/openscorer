import { useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { inningsOverNotice } from "~/app/matches/[id]/score/innings-notice";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { oversFromBalls } from "~/lib/cricket";
import { daysOf, playBreakName } from "~/lib/multi-innings";
import { go } from "@/ui/go";
import { AskDiscard } from "./ask";
import { FollowOn } from "./break-sheet";
import { refusedWords } from "./words";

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
  const colors = useColors();
  /** The one asked about, by its id: a yes to it never lets another go. */
  const [asked, setAsked] = useState<string | null>(null);
  const head = s.refusedHead;
  // Without signal nothing can be sent anyway: the status says so.
  if (!head || s.isOffline) return null;
  const words = refusedWords(s.refusedHeadText, head.lastError, s.pendingCount);
  const discard = async () => {
    setAsked(null);
    const gone = await s.handleSkipHeadAction();
    // Asked once: not a second time under "Not saved".
    if (gone) s.handleDiscardDeadLetter(gone.queueId);
    else toast.error("It could not be discarded. Try again.");
  };
  if (asked === head.queueId) {
    return (
      <View style={{ backgroundColor: colors.soft, borderRadius: radius.lg, padding: 16 }}>
        <AskDiscard id="refused" what={words.what} more={words.after} onKeep={() => setAsked(null)} onYes={() => void discard()} />
      </View>
    );
  }
  return <Banner testID="refused-retry" title={words.title} text={words.text} action="Try again" busy={s.isSaving || s.isProcessing} onAction={() => void s.flushOfflineQueue()} second="Discard it" onSecond={() => setAsked(head.queueId)} />;
}

/** What the match waits for, one thing at a time, with the button that does it. */
export function Banners({ s }: { s: LoadedScreen }) {
  const { match, currentInnings: inn, isScorer, strikerId, nonStrikerId } = s;
  const bpo = match.balls_per_over ?? 6;
  const sideOf = (id?: string | null) => (id === match.team2_id ? match.team2 : match.team1)?.name ?? "";
  if (match.status === "live" && match.play_break) {
    const day = match.current_day ?? 1;
    const stumps = match.play_break === "stumps";
    const last = day >= (daysOf(match) ?? Infinity);
    return (
      <Banner
        testID="play-on"
        title={`${playBreakName(match.play_break)}, day ${day}`}
        text={!stumps ? "Scoring goes on when play does." : last ? "That was the last day. If time is up, draw the match in Match tools." : "Play has ended for the day."}
        action={isScorer ? (stumps ? `Start day ${day + 1}` : "Resume play") : null}
        busy={s.isProcessing}
        onAction={() => void s.handlePlayBreak(stumps ? "next_day" : "resume")}
        second={stumps && isScorer ? `Not stumps yet: play on, day ${day}` : undefined}
        onSecond={() => void s.handlePlayBreak("resume")}
      />
    );
  }
  if (s.isInningsComplete) {
    const n = inningsOverNotice({ isChase: s.isChase, isOffline: s.isOffline, awaitingServer: s.awaitingServer });
    return <Banner testID="innings-over" title={n.title} text={n.text} action={n.action && isScorer ? (n.action === "finish" ? "Finish the match" : "End innings") : null} busy={s.isProcessing} onAction={() => void s.handleEndInnings()} />;
  }
  if (s.atInningsBreak) {
    const closed = (match.innings ?? []).find((i) => i.innings_number === (inn?.innings_number ?? 1) - 1);
    return (
      <>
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
        <FollowOn s={s} />
      </>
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
