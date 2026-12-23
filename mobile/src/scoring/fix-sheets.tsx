import { Check, ChevronDown } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { LabelBall } from "@/ui/ball";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad } from "@/ui/states";
import { Segmented, Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import type { LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import { buildFielderRows } from "~/app/matches/[id]/score/components/player-rows";
import { inningsLog, overBowlerOf, overRuns, oversToCorrect, planOverBowler, planSwap, position, swapUntils, type Until } from "~/app/matches/[id]/score/fix-mistake";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { readBallLabel } from "~/lib/ball-label";
import { deliveryLabel } from "~/lib/cricket";
import { Changes, nameOfPlayer, sidesIn, useBallLog } from "./ball-sheets";
import { firstInnings, inningsTabs, missingOvers, withThisOver } from "./fix";
import { PlayerPicker, regularsOf } from "./player-picker";
import { SENT_LATER } from "./words";

type Step = { at: "list" } | { at: "bowler"; over: number } | { at: "swap"; ballId: string; wrongOut: boolean };

/** Overs put on the screen at once: what is wrong is mostly among the last. */
const FEW = 20;

/** Every ball of the match, during it and after: tap the one that went wrong. */
export function FixSheet({ s }: { s: LoadedScreen }) {
  return s.showFixMistake ? <Fix s={s} /> : null;
}

function Fix({ s }: { s: LoadedScreen }) {
  const { match, fixStart: start } = s;
  const straight = start && start.mode !== "ball" ? start : null;
  const [inningsId, setInningsId] = useState(() => start?.inningsId ?? firstInnings(match, s.currentInnings?.id));
  const [step, setStep] = useState<Step>(() =>
    !straight ? { at: "list" } : straight.mode === "bowler" ? { at: "bowler", over: straight.over } : { at: "swap", ballId: straight.ballId, wrongOut: straight.mode === "wrong_batter_out" },
  );
  const [open, setOpen] = useState<number | null>(null);
  const [many, setMany] = useState(FEW);
  const read = useBallLog(s);
  const saved = read.data as LoggedBall[] | undefined;
  const tabs = useMemo(() => inningsTabs(match), [match]);
  const overs = useMemo(
    () => (inningsId ? oversToCorrect(withThisOver(saved ?? [], s.rawDeliveries as LoggedBall[], s.currentInnings?.id), inningsId) : []),
    [saved, s.rawDeliveries, s.currentInnings?.id, inningsId],
  );
  const teamId = match.innings?.find((i) => i.id === inningsId)?.team_id ?? "";
  const nameOf = (id: string | null | undefined) => nameOfPlayer(s, id);

  const close = () => {
    s.setShowFixMistake(false);
    s.setFixStart(null);
  };
  /** Opened straight on one fix, there is no list to go back to. */
  const back = straight ? close : () => setStep({ at: "list" });
  const correct = (ball: LoggedBall) => {
    close();
    s.setEditingBattingTeamId(teamId);
    s.setEditingDelivery(ball);
    s.setShowEditBallDialog(true);
  };

  // What a fix does is worked out from every ball, as they are now.
  const ready = Boolean(saved) && !read.isPlaceholderData;
  const waiting = read.isError ? (
    <CouldNotLoad what="the balls" error={read.error} onRetry={() => void read.refetch()} />
  ) : s.isOffline ? (
    <T c="muted" center style={{ paddingVertical: 24 }}>This needs a signal: it changes more than one ball.</T>
  ) : (
    <><Bone height={56} /><Bone height={56} /></>
  );

  if (step.at !== "list") {
    const log = ready && inningsId ? inningsLog(saved!, inningsId) : null;
    return step.at === "bowler" ? (
      <OverBowler s={s} log={log} over={step.over} teamId={teamId} waiting={waiting} onBack={back} onDone={close} />
    ) : (
      <Swap s={s} log={log} ballId={step.ballId} wrongOut={step.wrongOut} teamId={teamId} waiting={waiting} onBack={back} onDone={close} />
    );
  }

  const shown = open ?? overs[0]?.over;
  const missing = missingOvers({ offline: s.isOffline, loaded: Boolean(saved), unsent: s.pendingCount });
  const go = (id: string) => {
    setInningsId(id);
    setOpen(null);
    setMany(FEW);
  };
  return (
    <Sheet open tall onClose={close} title="Correct a ball" note="Tap the one that went wrong">
      {tabs.length > 3 ? <View style={{ marginHorizontal: -16 }}><Tabs items={tabs} value={inningsId ?? ""} onChange={go} /></View> : tabs.length > 1 ? <Segmented label="Innings" items={tabs} value={inningsId} onChange={go} /> : null}
      {missing ? <T v="small" c="muted">{missing}</T> : null}
      {overs.length > 0 ? (
        <List>
          {overs.slice(0, many).map((o) => (
            <Over key={o.over} over={o.over} balls={o.balls} bowler={nameOf(o.balls[0]?.bowler_id)} open={o.over === shown} onOpen={() => setOpen(o.over)} onBall={correct} onBowler={() => setStep({ at: "bowler", over: o.over })} />
          ))}
        </List>
      ) : null}
      {overs.length > many ? <Button wide look="soft" label="Earlier overs" onPress={() => setMany((n) => n + FEW)} /> : null}
      {saved || s.isOffline ? (
        overs.length === 0 && !missing ? <T c="muted" center style={{ paddingVertical: 24 }}>No ball has been bowled in this innings yet.</T> : null
      ) : waiting}
    </Sheet>
  );
}

/** One over: its bowler, its runs and its balls, small until it is the one looked at. */
function Over({ over, balls, bowler, open, onOpen, onBall, onBowler }: {
  over: number; balls: LoggedBall[]; bowler: string; open: boolean; onOpen: () => void; onBall: (ball: LoggedBall) => void; onBowler: () => void;
}) {
  const colors = useColors();
  const runs = overRuns(balls);
  const said = (b: LoggedBall) => readBallLabel(deliveryLabel(b)).spoken;
  const words = `Over ${over + 1}, ${bowler}, ${runs} ${runs === 1 ? "run" : "runs"}`;
  const head = (
    <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
      <T v="strong" figures style={{ minWidth: 24 }}>{over + 1}</T>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <T v="label" numberOfLines={1} style={{ flex: 1 }}>{bowler}</T>
          <T v="small" c="muted" figures>{runs} {runs === 1 ? "run" : "runs"}</T>
        </View>
        {open ? null : <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>{balls.map((b) => <LabelBall key={b.id} label={deliveryLabel(b)} size={20} />)}</View>}
      </View>
      {open ? null : <ChevronDown size={18} color={colors.mutedText} />}
    </View>
  );
  if (!open) return <Press unstable_pressDelay={SCROLL_DELAY} testID={`over-${over + 1}`} onPress={onOpen} accessibilityState={{ expanded: false }} accessibilityLabel={`${words}: ${balls.map(said).join(", ")}`}>{head}</Press>;
  return (
    <View>
      <View accessible accessibilityLabel={words}>{head}</View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 12 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {balls.map((b) => (
            <Press key={b.id} testID={`fix-ball-${position(b)}`} accessibilityLabel={`Correct ball ${position(b)}: ${said(b)}`} onPress={() => onBall(b)} style={{ borderRadius: radius.full }}>
              <LabelBall label={deliveryLabel(b)} size={48} />
            </Press>
          ))}
        </View>
        <Button testID="over-bowler" size="sm" look="outline" label="Somebody else bowled it" onPress={onBowler} />
      </View>
    </View>
  );
}

interface FixProps { s: LoadedScreen; /** The innings' every ball; null until it is known. */ log: LoggedBall[] | null; teamId: string; waiting: React.ReactNode; onBack: () => void; onDone: () => void }

/** The same for both: said when it is done, and kept on the phone when there is no signal. */
function useFixing(onDone: () => void) {
  const [saving, setSaving] = useState(false);
  const run = async (work: Promise<{ error: string | null; queued: boolean }>, done: string) => {
    setSaving(true);
    const res = await work;
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    onDone();
    toast.success(done, res.queued ? { description: SENT_LATER } : undefined);
  };
  return { saving, run };
}

/** A whole over goes to who really bowled it. */
function OverBowler({ s, log, over, teamId, waiting, onBack, onDone }: FixProps & { over: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { saving, run } = useFixing(onDone);
  const { bowl } = sidesIn(s, teamId);
  const from = log ? overBowlerOf(log, over) : null;
  const plan = useMemo(() => (picked && log ? planOverBowler(s.match, teamId, log, over, picked) : null), [picked, log, s.match, teamId, over]);
  const name = nameOfPlayer(s, picked);
  const save = () => void run(s.handleCorrectOverBowler({ inningsId: log![0]!.innings_id!, overNumber: over, bowlerId: picked! }), `Over ${over + 1} given to ${name}`);
  return (
    <Sheet
      open
      tall
      onClose={onBack}
      title={`Who bowled over ${over + 1}?`}
      note={from ? `The scorecard has ${nameOfPlayer(s, from)}` : undefined}
      footer={picked && log ? <Button testID="save-over-bowler" wide label={plan?.nothing ? `${name} has it already` : `Give over ${over + 1} to ${name}`} busy={saving} disabled={!plan || plan.nothing} onPress={save} /> : undefined}
    >
      {!log ? waiting : picked ? (
        <>
          <List><Row testID="chosen-bowler" chosen title={name} note="Tap to change" lead={<Avatar name={name} size={36} />} onPress={() => setPicked(null)} /></List>
          <Changes s={s} changes={plan?.changes} />
        </>
      ) : (
        <PlayerPicker rows={buildFielderRows({ players: bowl.players, bowlerId: from, side: bowl.rules })} chosen={from} onPick={setPicked} onAdd={s.createPickedPlayer(bowl.side)} addDisabled={s.addPlayerDisabledReason} find={s.findPlayers} regulars={regularsOf(s)} busy={s.isProcessing} />
      )}
    </Sheet>
  );
}

/** The two batters change places from one ball on: at the wrong ends, or the wrong one given out. */
function Swap({ s, log, ballId, wrongOut, teamId, waiting, onBack, onDone }: FixProps & { ballId: string; wrongOut: boolean }) {
  const colors = useColors();
  const [until, setUntil] = useState<Until | null>(wrongOut ? "innings" : null);
  const { saving, run } = useFixing(onDone);
  const from = log?.find((b) => b.id === ballId) ?? null;
  const plan = useMemo(() => (until && log && from ? planSwap(s.match, teamId, log, from, until) : null), [until, log, from, s.match, teamId]);
  const a = nameOfPlayer(s, from?.batsman_id);
  const b = nameOfPlayer(s, from?.non_striker_id);
  const at = from ? position(from) : "";
  const save = () => void run(
    s.handleSwapBatters({ inningsId: from!.innings_id!, fromBallId: ballId, toBallId: plan!.toBallId }),
    wrongOut ? `The wicket at ${at} is ${b}'s` : `${a} and ${b} swapped from ${at}`,
  );
  return (
    <Sheet
      open
      tall
      onClose={onBack}
      title={wrongOut ? "The other batter was out" : "At the wrong ends"}
      note={!from ? undefined : wrongOut ? `Ball ${at}: ${b}, not ${a}` : `${a} and ${b} change places from ball ${at}`}
      footer={from ? <Button testID="save-swap" wide label={wrongOut ? `${b} was out` : until ? "Swap them" : "Choose where it ended"} busy={saving} disabled={!plan || plan.nothing || plan.blocked} onPress={save} /> : undefined}
    >
      {!log ? waiting : !from ? (
        <T c="muted" center style={{ paddingVertical: 24 }}>This ball is still being saved. Try again in a moment.</T>
      ) : wrongOut ? (
        <T c="muted">Only the one facing can be out this way, so {b} faced this ball. They change places from here to the end of the innings.</T>
      ) : (
        <>
          <T v="label" c="muted">Until</T>
          <List>
            {swapUntils(log, from).map((u) => (
              <Row key={u.until} testID={`until-${u.until}`} title={u.label} note={u.at ? `Ball ${u.at}` : null} chosen={u.until === until} end={u.until === until ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => setUntil(u.until)} />
            ))}
          </List>
        </>
      )}
      {plan?.blocked ? (
        <T v="small" c="danger" accessibilityLiveRegion="polite">That would leave a batter in after they were out. {wrongOut ? "Correct the later balls first." : "Choose another end."}</T>
      ) : (
        <Changes s={s} changes={plan?.changes} />
      )}
    </Sheet>
  );
}
