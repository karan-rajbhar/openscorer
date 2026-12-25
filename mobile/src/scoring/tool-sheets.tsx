import { Ban, BellRing, CircleStop, CloudRain, Coffee, Flag, Handshake, PencilLine, Share2, SlidersHorizontal, Sun, Swords, Table2, Target, UserCog, UserMinus, UserPen, UsersRound, Video, Volume2, Zap } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { useLockScreenSwitch } from "@/live/use-lock-screen";
import { oversSaid } from "@/matches/match-words";
import { REPLACE, replacePath } from "@/matches/replace";
import { List, Row, SwitchRow } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { callServer } from "~/app/matches/[id]/score/screen/call-server";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { updateDlsTarget } from "~/app/matches/mutations";
import { inningsOvers } from "~/lib/cricket";
import { AskDiscard } from "./ask";
import { Tiles } from "./ball-sheets";
import { afterRain, rainOf, type Rain } from "./rain";
import { RainView } from "./rain-view";
import { useAskRows } from "./shot-question";
import { endTitle, toolGroups, type Tool } from "./tools";
import { NO_SIGNAL, OTHER, whyAbandoned } from "./words";

const teamsOf = (s: LoadedScreen) => [
  { value: s.match.team1_id ?? "1", label: s.match.team1?.name ?? "Team 1" },
  { value: s.match.team2_id ?? "2", label: s.match.team2?.name ?? "Team 2" },
];

/** Everything that is not a ball, in one place and in plain words. */
export function ToolsSheet({ s, open, onClose, onShare, onScorers }: { s: LoadedScreen; open: boolean; onClose: () => void; onShare: () => void; onScorers: () => void }) {
  const lock = useLockScreenSwitch();
  const { match, isScorer } = s;
  const atCrease = [
    { playerId: s.strikerId, playerName: s.strikerDisplay?.name },
    { playerId: s.nonStrikerId, playerName: s.nonStrikerDisplay?.name },
  ].filter((b): b is { playerId: string; playerName: string } => Boolean(b.playerId && b.playerName));
  const then = (work: () => void) => () => {
    onClose();
    work();
  };
  const rows: Record<Tool, ReactNode> = {
    fix: <Row key="fix" testID="tool-fix" icon={PencilLine} title="Correct a ball" note="Wrong runs, extra, wicket or player" onPress={then(() => s.setShowFixMistake(true))} />,
    penalty: <Row key="penalty" icon={Zap} title="Penalty or bonus runs" onPress={then(() => s.setShowPenaltyBonusDialog(true))} />,
    retire: atCrease.map((b) => <Row key={b.playerId} icon={UserMinus} title={`${b.playerName} retires`} note="Hurt, or out" onPress={then(() => s.setRetireTarget(b))} />),
    end: <Row key="end" testID="tool-end" icon={CircleStop} title={endTitle(match)} note="Declared, or everyone is out" onPress={then(() => s.setShowEndInnings(true))} />,
    target: <Row key="target" icon={Target} title="Change the target" note="After rain, or by agreement" onPress={then(() => s.setShowReviseTargetDialog(true))} />,
    break: <Row key="break" testID="tool-break" icon={Coffee} title="Lunch, tea or stumps" onPress={then(() => s.setShowPlayBreak(true))} />,
    superOver: <Row key="superOver" testID="tool-super-over" icon={Swords} title="Super over" note="The match ended as a tie" onPress={then(() => s.setConfirmSuperOver(true))} />,
    scorecard: <Row key="scorecard" icon={Table2} title="Scorecard" onPress={then(() => go(`/matches/${s.matchId}?tab=scorecard`))} />,
    share: <Row key="share" icon={Share2} title="Share the match" onPress={then(onShare)} />,
    stream: <Row key="stream" testID="tool-stream" icon={Video} title="Stream this match" note="The score on top of your video" onPress={then(() => go(`/matches/${s.matchId}/stream`))} />,
    squads: <Row key="squads" testID="tool-squads" icon={UsersRound} title="Squads" note="Somebody more, captain and keeper" onPress={then(() => s.setShowAddPlayerDialog(true))} />,
    replace: <Row key="replace" testID="tool-replace" icon={UserCog} title={REPLACE.title} note={REPLACE.note} onPress={then(() => go(replacePath(s.matchId)))} />,
    settings: <Row key="settings" testID="tool-settings" icon={SlidersHorizontal} title="Match settings" note="Overs, wickets, wides and no-balls" onPress={then(() => s.setShowMatchSettingsDialog(true))} />,
    scorers: <Row key="scorers" testID="tool-scorers" icon={UserPen} title="Scorers" note="Who may score this match" onPress={then(onScorers)} />,
    draw: <Row key="draw" testID="tool-draw" icon={Handshake} title="Draw the match" note="Time is up" onPress={then(() => s.setConfirmDraw(true))} />,
    abandon: <Row key="abandon" testID="tool-abandon" icon={Ban} danger title="Abandon the match" note="Rain, light, or a side did not turn up" onPress={then(() => s.setShowAbandonMatchDialog(true))} />,
    sunlight: <SwitchRow key="sunlight" testID="sunlight" icon={Sun} title="Bright sunlight colours" on={s.sunlightMode} onToggle={s.toggleSunlightMode} />,
    voice: <SwitchRow key="voice" icon={Volume2} title="Say each ball aloud" on={s.voiceAnnouncements} onToggle={s.toggleVoiceAnnouncements} />,
    askWhere: useAskRows(),
    lockScreen: <SwitchRow key="lockScreen" testID="lock-screen" icon={BellRing} title="Score on the lock screen" note="Tap it to come straight back here" on={lock.on} onToggle={lock.toggle} />,
  };
  return (
    <Sheet open={open} tall onClose={onClose} title="Match tools">
      {toolGroups({ match, isScorer, inningsOver: s.isInningsComplete }).map((group) => (
        <View key={group.title} style={{ gap: 6 }}>
          <T v="label" c="muted" accessibilityRole="header">{group.title}</T>
          <List>{group.tools.map((tool) => rows[tool])}</List>
        </View>
      ))}
    </Sheet>
  );
}

export function EndInningsSheet({ s }: { s: LoadedScreen }) {
  const inn = s.currentInnings;
  const close = () => s.setShowEndInnings(false);
  const end = (declared?: boolean) => {
    close();
    void s.handleEndInnings(declared);
  };
  return (
    <Sheet open={s.showEndInnings} onClose={close} title="End this innings?" note={inn ? `${s.battingTeam?.name} finish on ${inn.total_runs ?? 0}/${inn.total_wickets ?? 0}` : undefined}>
      <Button testID="end-innings" wide label="End the innings" icon={Flag} busy={s.isProcessing} onPress={() => end()} />
      <Button wide look="soft" label="The captain declared" disabled={s.isProcessing} onPress={() => end(true)} />
      <Button wide look="outline" label="Keep scoring" onPress={close} />
    </Sheet>
  );
}

export function RetireSheet({ s }: { s: LoadedScreen }) {
  const who = s.retireTarget;
  const [note, setNote] = useState("");
  const close = () => {
    setNote("");
    s.setRetireTarget(null);
  };
  const retire = (type: "retired_hurt" | "retired_out") => {
    if (!who) return;
    close();
    void s.handleRetirePlayerConfirm({ playerId: who.playerId, type, reason: note.trim() || null });
  };
  return (
    <Sheet
      open={Boolean(who)}
      onClose={close}
      title={`${who?.playerName ?? "Batter"} retires`}
      footer={
        <>
          <Button testID="retire-hurt" wide label="Hurt: may bat again later" onPress={() => retire("retired_hurt")} />
          <Button testID="retire-out" wide look="soft" label="Out: will not bat again" onPress={() => retire("retired_out")} />
        </>
      }
    >
      <Field testID="retire-note" label="Note (optional)" value={note} onChangeText={setNote} placeholder="Hamstring" hint="Everybody sees it among the balls" maxLength={120} returnKeyType="done" />
    </Sheet>
  );
}

export function PenaltySheet({ s }: { s: LoadedScreen }) {
  return s.showPenaltyBonusDialog ? <Penalty s={s} /> : null;
}
function Penalty({ s }: { s: LoadedScreen }) {
  const [teamId, setTeam] = useState<string | null>(null);
  const [type, setType] = useState<"penalty" | "bonus">("penalty");
  const [runs, setRuns] = useState("5");
  const [reason, setReason] = useState("");
  const n = Number(runs);
  const ok = Boolean(teamId) && Number.isInteger(n) && n > 0;
  const close = () => s.setShowPenaltyBonusDialog(false);
  const { saving, save } = useSave(`penalty:${s.matchId}`, close);
  const send = () => {
    if (teamId) save(() => s.handleAwardPenaltyConfirm({ teamId, runs: n, type, reason: reason.trim() || (type === "penalty" ? "Penalty runs" : "Bonus runs") }));
  };
  return (
    <Sheet open tall onClose={close} title="Penalty or bonus runs" footer={<Button wide label="Add the runs" disabled={!ok} busy={saving || s.isProcessing} onPress={send} />}>
      <Segmented label="Kind of runs" value={type} onChange={setType} items={[{ value: "penalty", label: "Penalty" }, { value: "bonus", label: "Bonus" }]} />
      <T v="label" c="muted">Who gets the runs?</T>
      <Segmented label="Who gets the runs" value={teamId} onChange={setTeam} items={teamsOf(s)} />
      <Field label="Runs" value={runs} onChangeText={setRuns} keyboardType="number-pad" maxLength={3} />
      <Field label="Why (optional)" value={reason} onChangeText={setReason} placeholder="Ball hit the helmet" maxLength={120} />
    </Sheet>
  );
}

export function TargetSheet({ s }: { s: LoadedScreen }) {
  return s.showReviseTargetDialog ? <TargetForm s={s} /> : null;
}
function TargetForm({ s }: { s: LoadedScreen }) {
  const [target, setTarget] = useState(String(s.currentInnings?.target_runs ?? ""));
  const [overs, setOvers] = useState(String(inningsOvers(s.match, s.currentInnings?.innings_number ?? 2) || ""));
  /** Worked out by DLS, in the same sheet; back goes to the two fields. */
  const [rain, setRain] = useState<Rain | null>(null);
  const close = () => s.setShowReviseTargetDialog(false);
  const { saving, save } = useSave(`target:${s.matchId}`, close);
  const button = (id: string, label: string, ready: boolean, send: () => Promise<{ error?: string | null }>) => (
    <Button
      testID={id} wide label={s.isOffline ? NO_SIGNAL : label} busy={saving} disabled={s.isOffline || !ready}
      onPress={() => save(async () => {
        const { error } = await send();
        if (error) toast.error(error);
        return !error;
      })}
    />
  );
  if (rain) {
    const now = afterRain(s.match, rain);
    const set = async () => {
      const res = await callServer(() => updateDlsTarget(s.matchId, s.currentInnings?.id ?? "", now?.target ?? 0, now?.overs ?? 0));
      if (!res.error) {
        toast.success("Target updated");
        void s.syncFromDb();
      }
      return res;
    };
    return (
      <Sheet open onClose={() => setRain(null)} title="The target after rain" footer={button("set-rain-target", now ? `Set ${now.target} in ${oversSaid(String(now.overs))}` : "Fill in the first innings", now !== null, set)}>
        <RainView match={s.match} rain={rain} onChange={setRain} />
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={close} title="Change the target" footer={button("save-target", "Save the target", Number(target) > 0, () => s.handleReviseTargetConfirm({ targetRuns: Number(target), overs: overs ? Number(overs) : null }))}>
      <Field label="Runs to win" value={target} onChangeText={setTarget} keyboardType="number-pad" maxLength={4} />
      <Field label="Overs for the chase" value={overs} onChangeText={setOvers} keyboardType="number-pad" maxLength={3} />
      <Button testID="after-rain" wide look="outline" icon={CloudRain} label="Work it out after rain (DLS)" onPress={() => setRain(rainOf(s.match, overs))} />
    </Sheet>
  );
}

const WHY = ["Rain", "Bad light", "Ground not fit", "A side did not turn up", OTHER].map((v) => ({ value: v, label: v }));

export function AbandonSheet({ s }: { s: LoadedScreen }) {
  return s.showAbandonMatchDialog ? <Abandon s={s} /> : null;
}
function Abandon({ s }: { s: LoadedScreen }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<"no_result" | "win">("no_result");
  const [winner, setWinner] = useState<string | null>(null);
  const close = () => s.setShowAbandonMatchDialog(false);
  const { saving, save } = useSave(`abandon:${s.matchId}`, close);
  const other = reason === OTHER;
  const why = whyAbandoned(reason, note);
  const missing = !reason ? "Choose why" : !why ? "Say what happened" : result === "win" && !winner ? "Choose the winner" : null;
  const send = () => {
    if (why) save(() => s.handleAbandonMatchConfirm({ ...why, resultType: result, winningTeamId: result === "win" ? winner : null }));
  };
  return (
    <Sheet open tall onClose={close} title="Abandon the match" note="Scoring stops. What was scored is kept." footer={<Button testID="abandon-match" wide look="danger" label={s.isOffline ? NO_SIGNAL : (missing ?? "Abandon the match")} busy={saving} disabled={s.isOffline || missing !== null} onPress={send} />}>
      <Tiles items={WHY} value={reason} onChange={setReason} />
      <Field testID="abandon-note" label={other ? "What happened?" : "Note (optional)"} value={note} onChangeText={setNote} placeholder={other ? "The floodlights went out" : "Stopped after 7.2 overs"} hint="Everybody sees it with the result" maxLength={300} returnKeyType="done" />
      <T v="label" c="muted">Result</T>
      <Segmented label="Result" value={result} onChange={setResult} items={[{ value: "no_result", label: "No result" }, { value: "win", label: "Awarded to a side" }]} />
      {result === "win" && <Segmented label="Winner" value={winner} onChange={setWinner} items={teamsOf(s)} />}
    </Sheet>
  );
}

/** Changes the server refused: sent again, or let go one by one. */
export function UnsavedSheet({ s }: { s: LoadedScreen }) {
  /** The one asked about. */
  const [asked, setAsked] = useState<string | null>(null);
  const only = s.unsavedItems.length === 1;
  const close = () => { setAsked(null); s.setShowUnsaved(false); };
  return (
    <Sheet open={s.showUnsaved} tall onClose={close} title="Not saved" note="Look at the score first: some of this may be on it already. Discard that, and send the rest again.">
      <List>
        {s.unsavedItems.map((item) => asked === item.id ? (
          <View key={item.id} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
            <AskDiscard id="unsaved" what={item.description} onKeep={() => setAsked(null)} onYes={() => { setAsked(null); s.handleDiscardDeadLetter(item.id); if (only) close(); }} />
          </View>
        ) : (
          <Row key={item.id} title={item.description} note={item.error} noteLines={5} end={<Button size="sm" look="outline" label="Discard" onPress={() => setAsked(item.id)} />} />
        ))}
      </List>
      {/* How it goes stands at the top of the page, and what is refused again comes back here. */}
      <Button wide label={only ? "Send it again" : "Send them again"} onPress={() => { close(); void s.handleResendDeadLetters(); }} />
    </Sheet>
  );
}
