import { ArrowLeftRight, Undo2 } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { LabelBall } from "@/ui/ball";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { buildBatterRows, buildBowlerRows } from "~/app/matches/[id]/score/components/player-rows";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { oversFromBalls } from "~/lib/cricket";
import { isSuperOverInnings } from "~/lib/firebase/scoring/result";
import { hapticUndo } from "~/lib/haptics";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { joining, PlayerPicker } from "./player-picker";
import { SENT_LATER } from "./words";

const nameIn = (players: LoadedScreen["battingTeamPlayers"], id: string | null | undefined) =>
  players.find((p) => p.user_id === id)?.user?.full_name ?? "Batter";

/** Who won the toss and what they chose: this starts the match. */
export function TossSheet({ s }: { s: LoadedScreen }) {
  const { match, tossWinner, tossDecision } = s;
  const start = async () => {
    if (!tossDecision || !tossWinner) return;
    const res = await s.handleStartMatch(tossWinner, tossDecision);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    s.setTossDialogDismissed(true);
    s.setShowSelectBatsmen(true);
  };
  return (
    <Sheet
      open={s.showTossDialog}
      onClose={() => s.setTossDialogDismissed(true)}
      title="Who won the toss?"
      footer={<Button testID="start-match" wide label="Start the match" busy={s.isProcessing} disabled={!tossWinner || !tossDecision} onPress={() => void start()} />}
    >
      <Segmented
        label="Who won the toss"
        value={tossWinner || null}
        onChange={s.setSelectedTossWinner}
        items={[
          { value: match.team1_id ?? "1", label: match.team1?.name ?? "Team 1" },
          { value: match.team2_id ?? "2", label: match.team2?.name ?? "Team 2" },
        ]}
      />
      <T v="label" c="muted">They chose to</T>
      <Segmented label="They chose to" value={tossDecision || null} onChange={(v) => s.setTossDecision(v)} items={[{ value: "bat", label: "Bat" }, { value: "bowl", label: "Bowl" }]} />
    </Sheet>
  );
}

/**
 * The score, over the list. These sheets open by themselves right after a
 * ball, when a scorer is asked the score and sees that a tap was wrong.
 */
function MatchState({ s, onUndo }: { s: LoadedScreen; onUndo?: () => void }) {
  const colors = useColors();
  const inn = s.currentInnings;
  if (!inn?.total_balls) return null;
  const last = s.lastBalls.at(-1);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.muted, borderRadius: radius.md, paddingLeft: 14, paddingRight: 6, minHeight: 52 }}>
      <T v="heading" figures>{inn.total_runs ?? 0}/{inn.total_wickets ?? 0}</T>
      <T v="small" c="muted" figures style={{ flex: 1 }}>{oversFromBalls(inn.total_balls, s.match.balls_per_over ?? 6)} overs</T>
      {last ? <LabelBall label={last} size={30} /> : null}
      {onUndo ? <Button testID="sheet-undo" size="sm" look="outline" style={{ alignSelf: "center" }} icon={Undo2} label="Undo" disabled={s.undoBusy} onPress={onUndo} /> : null}
    </View>
  );
}

/** The batters: the openers one after the other, or who comes in next. */
export function BattersSheet({ s }: { s: LoadedScreen }) {
  // Mounted afresh each time it opens, so it starts from the crease.
  return s.showSelectBatsmen ? <Batters key={`${s.strikerId}:${s.nonStrikerId}:${s.batsmenFocus}`} s={s} /> : null;
}

function Batters({ s }: { s: LoadedScreen }) {
  const { strikerId, nonStrikerId, battingTeamPlayers } = s;
  const both = Boolean(strikerId && nonStrikerId);
  /** Whoever bats on alone is changed like one of two; from the row under them somebody comes in. */
  const changing = both || (s.batsAlone && s.batsmenFocus === "striker");
  /** After a wicket: the batter who stays in. */
  const stays = changing ? null : (strikerId ?? nonStrikerId);
  /** Nobody is in, long after the start: whoever batted alone went off hurt. */
  const begun = (s.currentInnings?.total_balls ?? 0) > 0;
  const [first, setFirst] = useState<string | null>(null);
  useDropMissing(battingTeamPlayers.map((p) => p.user_id), first, () => setFirst(null));
  const [correcting, setCorrecting] = useState(false);
  const close = () => {
    s.setShowSelectBatsmen(false);
    s.setBatsmenFocus(null);
  };
  const rows = useMemo(
    () =>
      buildBatterRows({
        side: s.battingSide,
        players: battingTeamPlayers,
        performances: s.currentInnings?.batting_performances,
        dismissedIds: s.dismissedPlayerIds,
        excludeIds: s.bowlingOnlyIds,
        bowlerId: s.currentBowlerId,
        strikerId,
        nonStrikerId,
        // Whoever is in is not somebody to tap.
      }).rows.map((r) => (r.tag ? { ...r, disabledReason: "Batting now" } : r)),
    [s.battingSide, battingTeamPlayers, s.currentInnings, s.dismissedPlayerIds, s.bowlingOnlyIds, s.currentBowlerId, strikerId, nonStrikerId],
  );

  const send = async (striker: string, nonStriker: string | null) => {
    const res = await (nonStriker ? s.handleConfirmBatsmen(striker, nonStriker) : s.handleBatsAlone(striker));
    if (res.error) {
      toast.error(res.error);
      return;
    }
    close();
    if (!s.currentBowlerId && !res.bowlerId) s.setShowSelectBowler(true);
  };
  const leavingId = changing ? (both && s.batsmenFocus === "nonStriker" ? nonStrikerId : strikerId) : null;
  const leaving = leavingId ? nameIn(battingTeamPlayers, leavingId) : null;
  const perf = s.currentInnings?.batting_performances?.find((p) => p.user_id === leavingId);
  // Once they have batted, their figures must go somewhere: they retire, or
  // the scorer says who it really was.
  const batted =
    Boolean(perf && ((perf.balls_faced ?? 0) > 0 || (perf.runs_scored ?? 0) > 0)) ||
    Boolean(s.currentInnings?.partnerships?.some((p) => p.batsman1_id === leavingId || p.batsman2_id === leavingId));

  const pick = (id: string, name: string) => {
    if (s.isProcessing) return;
    if (leavingId) {
      if (correcting) {
        void s.handleReplaceBatter({ fromId: leavingId, toId: id }).then((res) => {
          if (res.error) {
            toast.error(res.error);
            return;
          }
          toast.success(`${leaving}'s runs and balls now go to ${name}`, res.queued ? { description: SENT_LATER } : undefined);
          close();
        });
        return;
      }
      void send(leavingId === strikerId ? id : (strikerId as string), leavingId === nonStrikerId ? id : nonStrikerId);
      return;
    }
    if (stays) {
      void send(strikerId ?? id, nonStrikerId ?? id);
      return;
    }
    if (!first) setFirst(id);
    else if (id !== first) void send(first, id);
  };

  const title = changing
    ? correcting ? `Who was it, not ${leaving}?` : `Change ${leaving}`
    : stays ? "Who comes in?" : first ? "Who is at the other end?" : `Who faces the ${begun ? "next" : "first"} ball?`;
  const note = changing
    ? correcting ? "Everything scored so far moves to the player you choose." : batted ? "They have batted already." : "They have not faced a ball yet, so you can choose someone else."
    : stays ? (s.batsAlone ? `${nameIn(battingTeamPlayers, stays)} bats alone until somebody does` : `${nameIn(battingTeamPlayers, stays)} is not out${strikerId ? " and faces the next ball" : ""}`) : first ? `${nameIn(battingTeamPlayers, first)} faces first` : s.battingTeam?.name;
  const listOpen = !changing || !batted || correcting;

  /** Who would bat on alone: whoever is left. */
  const last = changing || s.batsAlone ? null : (stays ?? (begun ? first : null));
  const nobody = rows.every((r) => r.disabledReason || r.id === last);
  const byRule = Boolean(s.match.last_man_stands);
  // The rule and nobody left: this is what comes next. Without it whoever is missing is added first, as ever.
  const isNext = byRule && nobody;
  const alone = last && (byRule || nobody) && !isSuperOverInnings(s.match, s.match.current_innings ?? 1)
    ? <Button testID="bats-alone" wide look={isNext ? "primary" : "outline"} label={`${nameIn(battingTeamPlayers, last)} bats on alone`} disabled={s.isProcessing} onPress={() => void send(last, null)} />
    : null;
  const keys = s.isScorer && !changing && !s.batsAlone && (stays || begun) ? (
    <View style={{ gap: 10 }}>
      {byRule ? alone : null}
      {first ? null : <Button wide look="outline" label="Nobody is left: end the innings" onPress={() => { close(); void s.handleEndInnings(); }} />}
      {!byRule && alone ? <>{alone}<T v="small" c="muted" center>If your rules allow it. It then goes for both sides.</T></> : null}
    </View>
  ) : null;
  return (
    <Sheet open tall={listOpen} onClose={close} title={title} note={note}>
      <MatchState s={s} onUndo={stays && !s.batsAlone && s.isScorer ? () => { hapticUndo(); close(); void s.handleUndo(); } : undefined} />
      {changing && (
        <View style={{ gap: 10 }}>
          {both && !correcting && <Button wide look="soft" icon={ArrowLeftRight} label="Swap ends" onPress={() => void send(nonStrikerId as string, strikerId as string)} />}
          {!correcting && batted && <Button wide look="soft" label="Wrong batter: it was someone else" onPress={() => setCorrecting(true)} />}
          {!correcting && s.match.status === "live" && (
            <Button
              wide
              look="soft"
              label={`${leaving} retires`}
              onPress={() => {
                close();
                s.setRetireTarget({ playerId: leavingId as string, playerName: leaving as string });
              }}
            />
          )}
        </View>
      )}
      {first && <Button look="soft" label={`Not ${nameIn(battingTeamPlayers, first)}? Choose again`} onPress={() => setFirst(null)} />}
      {isNext ? keys : null}
      {listOpen && (
        <PlayerPicker
          key={first ?? "first"}
          keyboard={!changing && !stays}
          rows={rows.map((r) => (r.id === first ? { ...r, disabledReason: `Faces the ${begun ? "next" : "first"} ball` } : r))}
          onPick={pick}
          joins={joining(s, "batting")}
        />
      )}
      {isNext ? null : keys}
    </Sheet>
  );
}

/** Who bowls: the next over, or someone else for the over being bowled. */
export function BowlerSheet({ s }: { s: LoadedScreen }) {
  const { currentBowlerId, match } = s;
  const [chosen, setChosen] = useState<string | null>(null);
  // Closed, by a tap or by itself, it starts from the list again.
  if (chosen && !s.showSelectBowler) setChosen(null);
  useDropMissing(s.bowlingTeamPlayers.map((p) => p.user_id), chosen, () => setChosen(null));
  const rows = useMemo(
    () =>
      buildBowlerRows({
        side: s.fieldingSide,
        players: s.bowlingTeamPlayers,
        performances: s.currentInnings?.bowling_performances,
        excludeIds: s.battingOnlyIds,
        batterIds: [s.strikerId, s.nonStrikerId],
        currentBowlerId,
        lastOverBowlerIds: s.lastOverBowlerIds,
        oversPerInnings: match.overs_per_innings,
      }).rows,
    [s.fieldingSide, s.bowlingTeamPlayers, s.currentInnings, s.battingOnlyIds, s.strikerId, s.nonStrikerId, currentBowlerId, s.lastOverBowlerIds, match.overs_per_innings],
  );
  const close = () => s.setShowSelectBowler(false);
  const midOver = Boolean(currentBowlerId) && s.rawDeliveries.some((d) => d.over_number === (match.current_over ?? 0));
  const settle = async (work: Promise<{ error: string | null }>) => {
    const res = await work;
    if (res.error) toast.error(res.error);
    else close();
  };
  const pick = (id: string) => {
    if (id === currentBowlerId) return close();
    if (midOver) setChosen(id);
    else void settle(s.handleConfirmBowler(id));
  };
  const chosenName = s.bowlingTeamPlayers.find((p) => p.user_id === chosen)?.user?.full_name ?? "The new bowler";
  return (
    <Sheet
      open={s.showSelectBowler}
      tall={!chosen}
      onClose={close}
      title={chosen ? "This over has already started" : `Who bowls over ${(match.current_over ?? 0) + 1}?`}
      note={chosen ? `What should happen with ${chosenName}?` : s.bowlingTeam?.name}
    >
      <MatchState s={s} onUndo={s.isOverComplete && s.isScorer ? () => { hapticUndo(); close(); void s.handleUndo(); } : undefined} />
      {chosen ? (
        <>
          <Button wide testID="bowler-from-now" label={`${chosenName} bowls from the next ball`} busy={s.isProcessing} onPress={() => void settle(s.handleConfirmBowler(chosen))} />
          <Button wide look="soft" label={`${chosenName} bowled the whole over`} disabled={s.isProcessing} onPress={() => void settle(s.handleReassignOverBowler(chosen))} />
          <Button wide look="outline" label="Back to the list" onPress={() => setChosen(null)} />
        </>
      ) : (
        <PlayerPicker keyboard rows={rows} chosen={currentBowlerId} onPick={pick} joins={joining(s, "bowling")} />
      )}
    </Sheet>
  );
}
