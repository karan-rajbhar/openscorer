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
import { IN_SHEET, Swipe } from "@/ui/swipe";
import { Segmented, Tabs } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import type { LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import { buildFielderRows } from "~/app/matches/[id]/score/components/player-rows";
import { inningsLog, overBowlerOf, overRuns, oversToCorrect, planOverBowler, planSwap, position, swapUntils, type Until } from "~/app/matches/[id]/score/fix-mistake";
import { withCorrections } from "~/app/matches/[id]/score/saving/corrections";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave, useSavesOnWay } from "~/app/matches/[id]/score/useSave";
import { readBallLabel } from "~/lib/ball-label";
import { deliveryLabel } from "~/lib/cricket";
import { Changes, nameOfPlayer, sidesIn, useBallLog } from "./ball-sheets";
import { bowlersOf, firstInnings, inningsTabs, listFrom, missingOvers, withThisOver } from "./fix";
import { joining, PlayerPicker } from "./player-picker";
import { SAVING_LAST, SENT_LATER, stillSaving } from "./words";

type Step = { at: "list" } | { at: "bowler"; over: number; id: string | null } | { at: "swap"; ballId: string; wrongOut: boolean };

/** Overs put on the screen at once: what is wrong is mostly among the last. */
const FEW = 20;

/** Every ball of the match, during it and after: tap the one that went wrong. */
export function FixSheet({ s }: { s: LoadedScreen }) {
  return s.showFixMistake ? <Fix s={s} /> : null;
}

function Fix({ s }: { s: LoadedScreen }) {
  const { match, fixStart: start } = s;
  const [inningsId, setInningsId] = useState(() => start?.inningsId ?? firstInnings(match, s.currentInnings?.id));
  const [step, setStep] = useState<Step>(() =>
    !start || start.mode === "ball" ? { at: "list" } : start.mode === "bowler" ? { at: "bowler", over: start.over, id: null } : { at: "swap", ballId: start.ballId, wrongOut: start.mode === "wrong_batter_out" },
  );
  const [open, setOpen] = useState<number | null>(null);
  const [many, setMany] = useState(FEW);
  const read = useBallLog(s);
  const saved = read.data;
  const tabs = useMemo(() => inningsTabs(match), [match]);
  const overs = useMemo(
    () => (inningsId ? oversToCorrect(withCorrections(withThisOver(saved ?? [], s.rawDeliveries as LoggedBall[], s.currentInnings?.id), s.corrections), inningsId) : []),
    [saved, s.rawDeliveries, s.corrections, s.currentInnings?.id, inningsId],
  );
  const teamId = match.innings?.find((i) => i.id === inningsId)?.team_id ?? "";
  const nameOf = (id: string | null | undefined) => nameOfPlayer(s, id);

  const close = () => {
    s.setShowFixMistake(false);
    s.setFixStart(null);
  };
  const back = () => setStep({ at: "list" });
  // What is on its way is still listed as it was: it would be done twice.
  const onWay = useSavesOnWay();
  const overId = (over: number) => `${inningsId}:${over}`;
  const askBowler = (over: number) => {
    if (onWay.includes(overId(over))) toast.info(stillSaving("over"));
    else setStep({ at: "bowler", over, id: null });
  };
  const correct = (ball: LoggedBall) => {
    if (onWay.includes(ball.id)) {
      toast.info(stillSaving("ball"));
      return;
    }
    close();
    s.setEditingBattingTeamId(teamId);
    s.setEditingDelivery(ball);
    s.setShowEditBallDialog(true);
  };

  // What a fix does is worked out from every ball, as they are now.
  const all = step.at !== "list" && saved && inningsId && !read.isPlaceholderData ? inningsLog(saved, inningsId) : null;
  const has = all && step.at === "bowler" ? overBowlerOf(all, step.over) : null;
  const had = has && step.at === "bowler" ? bowlersOf(all!.filter((b) => b.over_number === step.over), nameOf) : null;
  // And the ball or the over it is about must be there: only this phone may have it yet.
  const log = has || (step.at === "swap" && all?.some((b) => b.id === step.ballId)) ? all : null;
  const waiting = read.isError ? (
    <CouldNotLoad what="the balls" error={read.error} onRetry={() => void read.refetch()} />
  ) : s.isOffline ? (
    <T c="muted" center style={{ paddingVertical: 24 }}>This needs a signal: it changes more than one ball.</T>
  ) : all ? (
    <T c="muted" center style={{ paddingVertical: 24 }}>{stillSaving(step.at === "swap" ? "ball" : "over")}</T>
  ) : (
    <><Bone height={56} /><Bone height={56} /></>
  );

  const fixing = { s, log, teamId, waiting, onDone: close };
  if (step.at === "swap") return <Swap {...fixing} ballId={step.ballId} wrongOut={step.wrongOut} onBack={back} />;
  if (step.at === "bowler") {
    // The list's own sheet: another would slide this one away first.
    return (
      <Sheet open tall={!step.id} onClose={back} title={`Who bowled over ${step.over + 1}?`} note={had ? `The scorecard has ${had}` : undefined}>
        <OverBowler {...fixing} id={overId(step.over)} over={step.over} has={has} picked={step.id} onPick={(id) => setStep({ ...step, id })} />
      </Sheet>
    );
  }

  const { over: first, count } = listFrom(overs, start, many);
  const shown = open ?? first;
  const missing = missingOvers({ offline: s.isOffline, loaded: Boolean(saved), unsent: s.pendingCount });
  const go = (id: string) => {
    setInningsId(id);
    setOpen(null);
    setMany(FEW);
  };
  return (
    <Sheet open tall onClose={close} title="Correct a ball" note="Tap the one that went wrong">
      {tabs.length > 3 ? <View style={{ marginHorizontal: -16 }}><Tabs items={tabs} value={inningsId ?? ""} onChange={go} /></View> : tabs.length > 1 ? <Segmented label="Innings" items={tabs} value={inningsId} onChange={go} /> : null}
      <Swipe items={tabs} value={inningsId ?? ""} onChange={go} style={IN_SHEET}>
        {missing || onWay.length > 0 ? <T v="small" c="muted" accessibilityLiveRegion="polite">{missing ?? SAVING_LAST}</T> : null}
        {overs.length > 0 ? (
          <List>
            {overs.slice(0, count).map((o) => (
              <Over key={o.over} over={o.over} balls={o.balls} bowler={bowlersOf(o.balls, nameOf)} open={o.over === shown} onOpen={() => setOpen(o.over)} onBall={correct} onBowler={() => askBowler(o.over)} />
            ))}
          </List>
        ) : null}
        {overs.length > count ? <Button wide look="soft" label="Earlier overs" onPress={() => setMany(count + FEW)} /> : null}
        {saved || s.isOffline ? (
          overs.length === 0 && !missing ? <T c="muted" center style={{ paddingVertical: 24 }}>No ball has been bowled in this innings yet.</T> : null
        ) : waiting}
      </Swipe>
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

interface FixProps { s: LoadedScreen; /** The innings' every ball; null until it is known. */ log: LoggedBall[] | null; teamId: string; waiting: React.ReactNode; onDone: () => void }

/** The same for both: said when it is done, and kept on the phone when there is no signal. */
function useFixing(id: string, onDone: () => void) {
  const { saving, save } = useSave(id, onDone);
  const run = (work: () => Promise<{ error: string | null; queued: boolean }>, done: string) =>
    save(async () => {
      const res = await work();
      if (res.error) toast.error(res.error);
      else toast.success(done, res.queued ? { description: SENT_LATER } : undefined);
      return !res.error;
    });
  return { saving, run };
}

/** A whole over goes to who really bowled it. */
function OverBowler({ s, log, id, over, has, picked, onPick, teamId, waiting, onDone }: FixProps & { id: string; over: number; has: string | null; picked: string | null; onPick: (id: string | null) => void }) {
  const { saving, run } = useFixing(id, onDone);
  const { bowl } = sidesIn(s, teamId);
  const plan = useMemo(() => (picked && log ? planOverBowler(s.match, teamId, log, over, picked) : null), [picked, log, s.match, teamId, over]);
  const name = nameOfPlayer(s, picked);
  if (!log) return waiting;
  if (!picked) return <PlayerPicker rows={buildFielderRows({ players: bowl.players, bowlerId: has, side: bowl.rules })} chosen={has} onPick={onPick} joins={joining(s, bowl.side)} />;
  const save = () => run(() => s.handleCorrectOverBowler({ inningsId: log[0]!.innings_id!, overNumber: over, bowlerId: picked }), `Over ${over + 1} given to ${name}`);
  return (
    <>
      <List><Row testID="chosen-bowler" chosen title={name} note="Tap to change" lead={<Avatar name={name} size={36} />} onPress={() => onPick(null)} /></List>
      <Changes s={s} changes={plan?.changes} />
      <Button testID="save-over-bowler" wide label={plan?.nothing ? `${name} has it already` : `Give over ${over + 1} to ${name}`} busy={saving} disabled={!plan || plan.nothing} onPress={save} />
    </>
  );
}

/** The two batters change places from one ball on: at the wrong ends, or the wrong one given out. */
function Swap({ s, log, ballId, wrongOut, teamId, waiting, onBack, onDone }: FixProps & { ballId: string; wrongOut: boolean; onBack: () => void }) {
  const colors = useColors();
  const [chosen, setChosen] = useState<Until | null>(wrongOut ? "innings" : null);
  const { saving, run } = useFixing(ballId, onDone);
  const from = log?.find((b) => b.id === ballId) ?? null;
  const ends = useMemo(() => (log && from ? swapUntils(log, from) : []), [log, from]);
  // From the last ball there is one end only: nothing to ask.
  const until = chosen ?? (ends.length === 1 ? ends[0]!.until : null);
  const plan = useMemo(() => (until && log && from ? planSwap(s.match, teamId, log, from, until) : null), [until, log, from, s.match, teamId]);
  const a = nameOfPlayer(s, from?.batsman_id);
  const b = nameOfPlayer(s, from?.non_striker_id);
  const at = from ? position(from) : "";
  const save = () => run(
    () => s.handleSwapBatters({ inningsId: from!.innings_id!, fromBallId: ballId, toBallId: plan!.toBallId, strikerId: from!.batsman_id }),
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
      {!log || !from ? waiting : wrongOut ? (
        <T c="muted">Only the one facing can be out this way, so {b} faced this ball. They change places from here to the end of the innings.</T>
      ) : (
        <>
          <T v="label" c="muted">Until</T>
          <List>
            {ends.map((u) => (
              <Row key={u.until} testID={`until-${u.until}`} title={u.label} note={u.at ? `Ball ${u.at}` : null} chosen={u.until === until} end={u.until === until ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => setChosen(u.until)} />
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
