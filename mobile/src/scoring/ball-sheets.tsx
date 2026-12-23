import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, UserX } from "lucide-react-native";
import { play } from "@/bridge/haptics";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { correctionMissing, correctionOf, dismissalsFor, formOfDelivery, KINDS, needsFielder, runsLabelOf, type Form, type LoggedBall } from "~/app/matches/[id]/score/ball-correction";
import { buildFielderRows } from "~/app/matches/[id]/score/components/player-rows";
import type { FigureChange } from "~/app/matches/[id]/score/correction-preview";
import { canGoToOtherBatter, editMissing, editPreviewOf } from "~/app/matches/[id]/score/edit-check";
import { position } from "~/app/matches/[id]/score/fix-mistake";
import { withCorrections } from "~/app/matches/[id]/score/saving/corrections";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { useSave } from "~/app/matches/[id]/score/useSave";
import { ALL_DISMISSAL_TYPES, isRetirementType, RETIREMENT_TYPES, UNKNOWN_FIELDER, wicketMissing } from "~/app/matches/[id]/score/wicket-rules";
import { readBallLabel } from "~/lib/ball-label";
import { deliveryLabel, dismissesEitherBatter } from "~/lib/cricket";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { ballNow, changeWords } from "./fix";
import { joining, PlayerPicker } from "./player-picker";
import { Stepper } from "./stepper";
import { SENT_LATER } from "./words";

/** Choices as tiles, two or more on a line, each a full thumb wide. */
export function Tiles<V extends string | number>({ items, value, onChange, across = 2 }: { items: readonly { value: V; label: string }[]; value: V | null; onChange: (v: V) => void; across?: number }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, rowGap: 8 }}>
      {items.map((i) => {
        const on = i.value === value;
        return (
          <View key={i.value} style={{ width: `${100 / across}%`, paddingHorizontal: 4 }}>
            <Press testID={`tile-${i.value}`} feel="tick" ink={on ? colors.onPrimary : colors.foreground} onPress={() => onChange(i.value)} accessibilityLabel={i.label} accessibilityState={{ selected: on }} style={{ minHeight: 48, borderRadius: radius.md, backgroundColor: on ? colors.primary : colors.muted }}>
              <View style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
                <T v="label" center c={on ? "onPrimary" : "foreground"} numberOfLines={2}>{i.label}</T>
              </View>
            </Press>
          </View>
        );
      })}
    </View>
  );
}

const RUNS = [0, 1, 2, 3, 4, 5, 6].map((value) => ({ value, label: String(value) }));

/** Who batted and who bowled in an innings: the other way round than now in the one before. */
export function sidesIn(s: LoadedScreen, battingTeamId?: string | null) {
  const now = { side: "batting" as const, players: s.battingTeamPlayers, rules: s.battingSide };
  const other = { side: "bowling" as const, players: s.bowlingTeamPlayers, rules: s.fieldingSide };
  return battingTeamId && battingTeamId !== s.battingTeam?.id ? { bat: other, bowl: now } : { bat: now, bowl: other };
}
type Side = ReturnType<typeof sidesIn>["bat"];

/** A name of either squad. */
export const nameOfPlayer = (s: LoadedScreen, id: string | null | undefined) =>
  [...s.battingTeamPlayers, ...s.bowlingTeamPlayers].find((p) => p.user_id === id)?.user?.full_name ?? "Unknown player";

function Fielders({ s, side, bowlerId, value, onPick, stumping }: { s: LoadedScreen; side: Side; bowlerId: string | null; value: string; onPick: (id: string) => void; stumping: boolean }) {
  const { players, rules } = side;
  const rows = useMemo(() => buildFielderRows({ players, bowlerId, side: rules }), [players, bowlerId, rules]);
  const [changing, setChanging] = useState(false);
  const pick = (id: string) => {
    setChanging(false);
    onPick(id);
  };
  if (value && !changing) {
    const name = value === UNKNOWN_FIELDER ? "Not sure who" : (rows.find((r) => r.id === value)?.name ?? "Fielder");
    return (
      <List>
        <Row testID="chosen-fielder" chosen title={name} note="Tap to change" lead={value === UNKNOWN_FIELDER ? undefined : <Avatar name={name} size={36} />} onPress={() => setChanging(true)} />
      </List>
    );
  }
  return (
    <>
      <Button wide testID="unknown-fielder" look={value === UNKNOWN_FIELDER ? "primary" : "soft"} label={stumping ? "Not sure who kept" : "Not sure who"} onPress={() => pick(UNKNOWN_FIELDER)} />
      <PlayerPicker rows={rows} chosen={value} onPick={pick} joins={joining(s, side.side)} />
    </>
  );
}

/** How the batter was out; only what that dismissal needs is asked. */
export function WicketSheet({ s }: { s: LoadedScreen }) {
  const { dismissalType: how, wicketExtraType: extra } = s;
  useDropMissing(s.bowlingTeamPlayers.map((p) => p.user_id), s.fielderId, () => s.setFielderId(""));
  const nameOf = (id: string | null) => s.battingTeamPlayers.find((p) => p.user_id === id)?.user?.full_name ?? "Batter";
  const list = ALL_DISMISSAL_TYPES.filter((d) => {
    if (extra === "wide") return d.allowedOnWide;
    if (extra === "no_ball") return d.allowedOnNoBall;
    // A free hit: out only as off a no-ball, or stumped is not possible.
    return s.isFreeHit ? d.allowedOnNoBall : true;
  });
  const items = [...list, ...(extra ? [] : RETIREMENT_TYPES)].map((d) => ({ value: d.value as string, label: d.label }));
  const missing = wicketMissing(how, s.fielderId);
  const either = how === "run_out" || dismissesEitherBatter(how) || isRetirementType(how);
  const fielding = needsFielder(how);
  return (
    <Sheet
      open={s.showWicketDialog}
      tall
      onClose={() => s.setShowWicketDialog(false)}
      title={extra === "wide" ? "Out on a wide" : extra === "no_ball" ? "Out on a no-ball" : "How were they out?"}
      note={s.isFreeHit ? "Free hit: only the ways out that count are shown" : `Facing: ${nameOf(s.strikerId)}`}
      footer={<Button testID="confirm-wicket" wide look="danger" label={missing ?? (isRetirementType(how) ? "Record the retirement" : "Record the wicket")} busy={s.isProcessing} disabled={Boolean(missing)} onPress={() => { play(isRetirementType(how) ? "tick" : "wicket"); void s.onWicketConfirm(); }} />}
    >
      {fielding ? (
        // Chosen: out of the way of the fielders, one tap from changing.
        <List>
          <Row testID="chosen-dismissal" chosen title={items.find((i) => i.value === how)?.label ?? how} note="Tap to change" onPress={() => { s.setDismissalType(""); s.setFielderId(""); }} />
        </List>
      ) : (
        <Tiles items={items} value={how || null} onChange={(v) => { s.setDismissalType(v); s.setFielderId(""); }} />
      )}
      {either && how ? (
        <>
          <T v="label" c="muted">Who is out?</T>
          <Segmented label="Who is out" value={s.dismissedPlayerId ?? null} onChange={s.setDismissedPlayerId} items={[{ value: s.strikerId ?? "s", label: nameOf(s.strikerId) }, { value: s.nonStrikerId ?? "n", label: nameOf(s.nonStrikerId) }]} />
        </>
      ) : null}
      {how === "run_out" && (
        <>
          <T v="label" c="muted">Runs completed before the run out</T>
          <Tiles across={4} items={RUNS.slice(0, 4)} value={s.runsCompletedBeforeRunOut} onChange={s.setRunsCompletedBeforeRunOut} />
          {s.runsCompletedBeforeRunOut > 0 && extra !== "wide" && (
            <Segmented label="What the runs were" value={s.wicketRunsKind} onChange={s.setWicketRunsKind} items={[{ value: "bat", label: "Off the bat" }, { value: "bye", label: "Byes" }, { value: "leg_bye", label: "Leg byes" }]} />
          )}
        </>
      )}
      {fielding && (
        <>
          <T v="label" c="muted">{how === "caught" ? "Who took the catch?" : how === "stumped" ? "Who kept wicket?" : "Who ran them out?"}</T>
          <Fielders s={s} side={sidesIn(s).bowl} bowlerId={s.currentBowlerId} value={s.fielderId} onPick={s.setFielderId} stumping={how === "stumped"} />
        </>
      )}
    </Sheet>
  );
}

/** Every ball of the match, one read per change of it (shared with the site's own views of it), with what is corrected here. */
export function useBallLog(s: LoadedScreen) {
  const queries = useQueryClient();
  const { corrections } = s;
  // Until they are read again: as they were last read, also by a sheet closed since.
  const before = (kept: LoggedBall[] | undefined) =>
    kept ?? (queries.getQueryCache().findAll({ queryKey: s.ballLogKey.slice(0, 2) }).filter((q) => q.state.data).sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0]?.state.data as LoggedBall[] | undefined);
  const select = useCallback((log: LoggedBall[]) => withCorrections(log, corrections), [corrections]);
  return useQuery({ queryKey: s.ballLogKey, queryFn: s.fetchBallLog, enabled: !s.isOffline, staleTime: Infinity, placeholderData: before, select });
}

/** Each player's line as it is and as it will be. */
export function Changes({ s, changes }: { s: LoadedScreen; changes: FigureChange[] | null | undefined }) {
  const colors = useColors();
  if (!changes?.length) return null;
  return (
    <View style={{ backgroundColor: colors.soft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
      {changes.map((c) => {
        const who = `${nameOfPlayer(s, c.playerId)}${c.role === "bowling" ? ", bowling" : ""}`;
        return (
          <View key={`${c.playerId}-${c.role}`} accessible accessibilityLabel={`${who}: ${c.before ?? "no figures"} becomes ${c.after ?? "no figures"}`}>
            <T v="label">{who}</T>
            <T v="small" c="muted" figures>{c.before ?? "No figures"} → {c.after ?? "no figures"}</T>
          </View>
        );
      })}
    </View>
  );
}

/** Correct a ball: as it should have been tapped. */
export function EditBallSheet({ s }: { s: LoadedScreen }) {
  const d = s.editingDelivery as LoggedBall | null;
  return s.showEditBallDialog && d ? <EditBall key={d.id} s={s} tapped={d} /> : null;
}

/** From seven on they are counted. */
const MORE = 7;

function EditBall({ s, tapped }: { s: LoadedScreen; tapped: LoggedBall }) {
  const { match } = s;
  const read = useBallLog(s);
  const log = read.isPlaceholderData ? undefined : read.data;
  const known = ballNow(tapped, s.rawDeliveries as LoggedBall[], log, read.isPlaceholderData && !s.isOffline);
  const delivery = known ?? tapped;
  const before = useMemo(() => formOfDelivery(delivery), [delivery]);
  /** Only what is changed here: the rest is as the ball has it by now. */
  const [changed, setChanged] = useState<Partial<Form>>({});
  const form = useMemo(() => ({ ...before, ...changed }), [before, changed]);
  const [asking, setAsking] = useState<"batter" | "bowler" | "later" | null>(null);
  /** A wicket added where the batter batted on: who came in. */
  const [laterId, setLaterId] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => {
    setChanged((c) => ({ ...c, ...patch }));
    setLaterId(null);
  };
  const teamId = s.editingBattingTeamId ?? s.battingTeam?.id ?? null;
  const { bat, bowl } = sidesIn(s, teamId);
  const nameOf = (id?: string | null) => nameOfPlayer(s, id);
  const at = position(delivery);
  const inningsId = delivery.innings_id ?? s.currentInnings?.id;

  const checked = useMemo(
    () => editPreviewOf({ rules: match, teamId, finished: match.status === "completed", nameOf: String }, log, delivery, correctionOf(delivery, form), laterId),
    [match, teamId, log, delivery, form, laterId],
  );
  const conflict = checked?.conflict ?? null;
  const same = JSON.stringify(form) === JSON.stringify(before);
  const missing = editMissing(form, checked, laterId);
  const correction = correctionOf(delivery, form);
  const now = deliveryLabel({ runs_scored: correction.runsScored, extras: correction.extras, extra_type: correction.extraType, is_wicket: correction.isWicket, dismissal_type: correction.dismissalType, no_ball_runs: correction.noBallRuns });
  const says = same || missing ? null : changeWords(match, inningsId, deliveryLabel(delivery), now, checked?.result?.total);
  const endsFrom = same || missing ? null : (checked?.endsFrom ?? null);

  const close = () => {
    s.setShowEditBallDialog(false);
    s.setEditingBattingTeamId(null);
  };
  /** Back to the overs, or on to what else can be wrong with a ball: that reaches further than it. */
  const fix = (ballId: string, mode: "ball" | "ends" | "wrong_batter_out") => {
    close();
    if (!inningsId) return;
    s.setFixStart({ inningsId, ballId, mode });
    s.setShowFixMistake(true);
  };
  const { saving, save } = useSave(delivery.id, close);
  const waiting = saving || (!known && !same);
  const correct = async () => {
    // It says itself what went wrong.
    const res = await s.handleCorrectBall({ ...correction, laterBatterId: conflict ? laterId : null });
    if (!res.error) toast.success(`Ball ${at} corrected`, res.queued ? { description: SENT_LATER } : undefined);
    return !res.error;
  };

  if (asking) {
    const bowling = asking === "bowler";
    const side = bowling ? bowl : bat;
    const rows = buildFielderRows({ players: side.players, bowlerId: bowling ? form.bowlerId : null, side: side.rules });
    const pick = (id: string) => {
      if (asking === "later") setLaterId(id);
      else if (bowling) set({ bowlerId: id });
      // Out, they are still the one out.
      else set({ batsmanId: id, dismissedPlayerId: form.dismissedPlayerId === form.batsmanId ? id : form.dismissedPlayerId });
      setAsking(null);
    };
    return (
      <Sheet open tall onClose={() => setAsking(null)} title={asking === "later" ? "Who came in?" : bowling ? `Who bowled ball ${at}?` : `Who faced ball ${at}?`} note={asking === "later" && conflict ? `In the place of ${nameOf(conflict.outId)}` : undefined}>
        <PlayerPicker
          rows={asking === "later" ? rows.filter((r) => conflict?.canComeIn(r.id)) : bowling ? rows : rows.map((r) => (r.id === delivery.non_striker_id ? { ...r, disabledReason: "At the other end" } : r))}
          chosen={asking === "later" ? laterId : bowling ? form.bowlerId : form.batsmanId}
          onPick={pick}
          joins={joining(s, side.side)}
          empty={asking === "later" ? "Everybody in the squad has batted. Type who came in." : undefined}
        />
      </Sheet>
    );
  }

  const byes = form.kind === "bye" || form.kind === "leg_bye";
  const partner = delivery.non_striker_id ? nameOf(delivery.non_striker_id) : null;
  return (
    <Sheet
      open
      tall
      // Back to the overs it was picked from; tapped under the score, there is nothing behind it.
      onClose={() => (s.editingBattingTeamId ? fix(delivery.id, "ball") : close())}
      title={`Correct ball ${at}`}
      note={`Recorded as ${readBallLabel(deliveryLabel(delivery)).spoken.toLowerCase()}, ${nameOf(delivery.bowler_id)} to ${nameOf(delivery.batsman_id)}`}
      footer={
        <>
          {says ? <T v="small" c="muted" center figures accessibilityLiveRegion="polite">{says}</T> : null}
          {conflict && !laterId && !correctionMissing(form) ? (
            <Button testID="save-ball" wide label="Choose who came in" onPress={() => setAsking("later")} />
          ) : (
            <Button testID="save-ball" wide label={missing ?? (same && !saving ? "Nothing changed yet" : "Save the change")} busy={waiting} disabled={same || Boolean(missing)} onPress={() => save(correct)} />
          )}
          {endsFrom ? <Button testID="save-and-ends" wide look="outline" label={`Save, then fix the ends from ${endsFrom.position}`} disabled={saving} onPress={() => save(correct, () => fix(endsFrom.id, "ends"))} /> : null}
        </>
      }
    >
      <Tiles across={3} items={KINDS.map(([value, label]) => ({ value, label }))} value={form.kind} onChange={(kind) => set({ kind, runs: (kind === "bye" || kind === "leg_bye") && form.runs < 1 ? 1 : form.runs, noBallRuns: "bat", dismissalType: "", fielderId: "" })} />
      {form.kind === "no_ball" && (
        <Segmented label="What the runs were" value={form.noBallRuns} onChange={(noBallRuns) => set({ noBallRuns })} items={[{ value: "bat", label: "Off the bat" }, { value: "bye", label: "Byes" }, { value: "leg_bye", label: "Leg byes" }]} />
      )}
      <T v="label" c="muted">{runsLabelOf(form)}</T>
      <Tiles across={4} items={[...(byes ? RUNS.slice(1) : RUNS), { value: MORE, label: `${MORE}+` }]} value={Math.min(form.runs, MORE)} onChange={(runs) => set({ runs })} />
      {form.runs >= MORE && <List><Stepper title="Runs" one="run" value={form.runs} min={MORE} max={99} onChange={(runs) => set({ runs })} /></List>}
      <T v="label" c="muted">Wicket</T>
      <Segmented label="Was it a wicket" value={form.isWicket ? "yes" : "no"} onChange={(v) => set({ isWicket: v === "yes", dismissalType: "", fielderId: "" })} items={[{ value: "no", label: "Not out" }, { value: "yes", label: "Out" }]} />
      {form.isWicket && (
        <>
          <Tiles items={dismissalsFor(form.kind, form.dismissalType)} value={form.dismissalType || null} onChange={(dismissalType) => set({ dismissalType, fielderId: "", dismissedPlayerId: dismissesEitherBatter(dismissalType) ? form.dismissedPlayerId : form.batsmanId })} />
          {dismissesEitherBatter(form.dismissalType) && delivery.non_striker_id ? (
            <Segmented label="Who is out" value={form.dismissedPlayerId ?? form.batsmanId} onChange={(dismissedPlayerId) => set({ dismissedPlayerId })} items={[{ value: form.batsmanId ?? "s", label: nameOf(form.batsmanId) }, { value: delivery.non_striker_id, label: nameOf(delivery.non_striker_id) }]} />
          ) : null}
          {needsFielder(form.dismissalType) && <Fielders s={s} side={bowl} bowlerId={form.bowlerId} value={form.fielderId} onPick={(fielderId) => set({ fielderId })} stumping={form.dismissalType === "stumped"} />}
          {conflict && laterId ? <List><Row testID="later-batter" title={nameOf(laterId)} note={`Came in for ${nameOf(conflict.outId)}`} lead={<Avatar name={nameOf(laterId)} size={36} />} onPress={() => setAsking("later")} /></List> : null}
          {conflict && !laterId && !correctionMissing(form) ? <T v="small" c="muted">{nameOf(conflict.outId)} is still batting at {conflict.positions.slice(0, 3).join(", ")}{conflict.positions.length > 3 ? " and later" : ""}: whoever came in had those balls.</T> : null}
        </>
      )}
      {checked?.blocked ? <T v="small" c="danger" accessibilityLiveRegion="polite">That would leave a batter in after they were out. Correct the later balls first.</T> : null}
      <List>
        <Row testID="ball-batter" title={nameOf(form.batsmanId)} note="Faced it" lead={<Avatar name={nameOf(form.batsmanId)} size={36} />} onPress={() => setAsking("batter")} />
        <Row testID="ball-bowler" title={nameOf(form.bowlerId)} note="Bowled it" lead={<Avatar name={nameOf(form.bowlerId)} size={36} />} onPress={() => setAsking("bowler")} />
      </List>
      {same ? null : <Changes s={s} changes={missing ? null : checked?.result?.changes} />}
      {/* What was changed here would be lost on the way: offered while nothing is. */}
      {same && partner && s.isScorer && log?.some((b) => b.id === delivery.id) ? (
        <List>
          <Row testID="wrong-ends" icon={ArrowLeftRight} title="The batters were at the wrong ends" note="From this ball on" onPress={() => fix(delivery.id, "ends")} />
          {canGoToOtherBatter(delivery) ? <Row testID="wrong-out" icon={UserX} title={`${partner} was out, not ${nameOf(delivery.batsman_id)}`} onPress={() => fix(delivery.id, "wrong_batter_out")} /> : null}
        </List>
      ) : null}
    </Sheet>
  );
}
