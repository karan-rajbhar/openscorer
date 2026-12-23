import { View } from "react-native";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { followOnOf } from "~/lib/multi-innings";
import { NO_SIGNAL } from "./words";

/** What only a match of two innings a side has: its breaks, a draw when time runs out, and the follow-on. */

/** Lunch, tea and the end of a day. Going on again is on the page itself. */
export function BreakSheet({ s }: { s: LoadedScreen }) {
  const day = s.match.current_day ?? 1;
  const close = () => s.setShowPlayBreak(false);
  const stop = (kind: "lunch" | "tea" | "stumps") => () => {
    close();
    void s.handlePlayBreak(kind);
  };
  return (
    <Sheet open={s.showPlayBreak} onClose={close} title={`Break on day ${day}`} note={s.isOffline ? NO_SIGNAL : "Scoring waits until play goes on"}>
      <Button testID="break-lunch" wide look="soft" label="Lunch" disabled={s.isOffline} onPress={stop("lunch")} />
      <Button testID="break-tea" wide look="soft" label="Tea" disabled={s.isOffline} onPress={stop("tea")} />
      <Button testID="break-stumps" wide label={`Stumps: day ${day} is over`} disabled={s.isOffline} onPress={stop("stumps")} />
    </Sheet>
  );
}

export function DrawSheet({ s }: { s: LoadedScreen }) {
  const close = () => s.setConfirmDraw(false);
  return (
    <Sheet open={s.confirmDraw} onClose={close} title="Draw the match?" note="Time is up and neither side has won. What was scored counts.">
      <Button testID="draw-match" wide label={s.isOffline ? NO_SIGNAL : "Draw the match"} busy={s.isProcessing} disabled={s.isOffline} onPress={() => { close(); void s.handleDrawMatch(); }} />
      <Button wide look="outline" label="Keep scoring" onPress={close} />
    </Sheet>
  );
}

/** Far enough ahead, a captain chooses who bats third: until its first ball. */
export function FollowOn({ s }: { s: LoadedScreen }) {
  const { match } = s;
  const choice = followOnOf(match, match.innings ?? [], false);
  if (!choice || !s.isScorer) return null;
  const nameOf = (id: string) => (id === match.team2_id ? match.team2 : match.team1)?.name ?? "";
  const leader = nameOf(choice.leaderId);
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <View>
        <T v="strong">Who bats next?</T>
        <T v="small" c="muted" figures>{`${leader} lead by ${choice.lead}: their captain can ask for the follow-on.`}</T>
      </View>
      <Segmented
        label="Who bats next"
        value={choice.enforced ? "again" : "leader"}
        onChange={(v) => { if (!s.isProcessing) void s.handleSetFollowOn(v === "again"); }}
        items={[{ value: "again", label: `${nameOf(choice.trailerId)} again` }, { value: "leader", label: leader }]}
      />
    </Card>
  );
}
