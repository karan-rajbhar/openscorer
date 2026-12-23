import { play } from "@/bridge/haptics";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { Avatar } from "@/ui/avatar";
import { LabelBall } from "@/ui/ball";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { correctionMissing, correctionOf, dismissalsFor, formOfDelivery, KINDS, needsFielder, runsLabelOf, type DeliveryToEdit, type Form } from "~/app/matches/[id]/score/ball-correction";
import { buildFielderRows } from "~/app/matches/[id]/score/components/player-rows";
import type { LoadedScreen } from "~/app/matches/[id]/score/screen/use-scoring-screen";
import { ALL_DISMISSAL_TYPES, isRetirementType, RETIREMENT_TYPES, UNKNOWN_FIELDER, wicketMissing } from "~/app/matches/[id]/score/wicket-rules";
import { deliveryLabel, dismissesEitherBatter } from "~/lib/cricket";
import { PlayerPicker, regularsOf } from "./player-picker";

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

function Fielders({ s, value, onPick, stumping }: { s: LoadedScreen; value: string; onPick: (id: string) => void; stumping: boolean }) {
  const rows = useMemo(
    () => buildFielderRows({ players: s.bowlingTeamPlayers, bowlerId: s.currentBowlerId, side: s.fieldingSide }),
    [s.bowlingTeamPlayers, s.currentBowlerId, s.fieldingSide],
  );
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
      <PlayerPicker rows={rows} chosen={value} onPick={pick} onAdd={s.createPickedPlayer("bowling")} addDisabled={s.addPlayerDisabledReason} find={s.findPlayers} regulars={regularsOf(s)} busy={s.isProcessing} />
    </>
  );
}

/** How the batter was out; only what that dismissal needs is asked. */
export function WicketSheet({ s }: { s: LoadedScreen }) {
  const { dismissalType: how, wicketExtraType: extra } = s;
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
          <Fielders s={s} value={s.fielderId} onPick={s.setFielderId} stumping={how === "stumped"} />
        </>
      )}
    </Sheet>
  );
}

/** Correct a ball: as it should have been tapped. */
export function EditBallSheet({ s }: { s: LoadedScreen }) {
  const d = s.editingDelivery as DeliveryToEdit | null;
  return s.showEditBallDialog && d ? <EditBall key={d.id} s={s} delivery={d} /> : null;
}

function EditBall({ s, delivery }: { s: LoadedScreen; delivery: DeliveryToEdit }) {
  const [form, setForm] = useState<Form>(() => formOfDelivery(delivery));
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const missing = correctionMissing(form);
  const close = () => s.setShowEditBallDialog(false);
  const save = async () => {
    setSaving(true);
    const res = await s.handleCorrectBall(correctionOf(delivery, form));
    setSaving(false);
    if (res && res.error) toast.error(res.error);
    else close();
  };
  const nameOf = (id?: string | null) => s.battingTeamPlayers.find((p) => p.user_id === id)?.user?.full_name ?? "Batter";
  return (
    <Sheet
      open
      tall
      onClose={close}
      title="Correct this ball"
      note={`Over ${(delivery.over_number ?? 0) + 1} · recorded as ${deliveryLabel(delivery as never)}`}
      footer={<Button testID="save-ball" wide label={missing ?? "Save the change"} busy={saving} disabled={Boolean(missing)} onPress={() => void save()} />}
    >
      <Tiles across={3} items={KINDS.map(([value, label]) => ({ value, label }))} value={form.kind} onChange={(kind) => set({ kind, runs: (kind === "bye" || kind === "leg_bye") && form.runs < 1 ? 1 : form.runs })} />
      {form.kind === "no_ball" && (
        <Segmented label="What the runs were" value={form.noBallRuns} onChange={(noBallRuns) => set({ noBallRuns })} items={[{ value: "bat", label: "Off the bat" }, { value: "bye", label: "Byes" }, { value: "leg_bye", label: "Leg byes" }]} />
      )}
      <T v="label" c="muted">{runsLabelOf(form)}</T>
      <Tiles across={4} items={RUNS} value={form.runs} onChange={(runs) => set({ runs })} />
      <T v="label" c="muted">Wicket</T>
      <Segmented label="Was it a wicket" value={form.isWicket ? "yes" : "no"} onChange={(v) => set({ isWicket: v === "yes" })} items={[{ value: "no", label: "Not out" }, { value: "yes", label: "Out" }]} />
      {form.isWicket && (
        <>
          <Tiles items={dismissalsFor(form.kind, form.dismissalType)} value={form.dismissalType || null} onChange={(dismissalType) => set({ dismissalType, fielderId: "" })} />
          {dismissesEitherBatter(form.dismissalType) && delivery.non_striker_id ? (
            <Segmented label="Who is out" value={form.dismissedPlayerId} onChange={(dismissedPlayerId) => set({ dismissedPlayerId })} items={[{ value: delivery.batsman_id ?? "s", label: nameOf(delivery.batsman_id) }, { value: delivery.non_striker_id, label: nameOf(delivery.non_striker_id) }]} />
          ) : null}
          {needsFielder(form.dismissalType) && <Fielders s={s} value={form.fielderId} onPick={(fielderId) => set({ fielderId })} stumping={form.dismissalType === "stumped"} />}
        </>
      )}
    </Sheet>
  );
}

/** The balls of this over (and the last), to tap the one that is wrong. */
export function ChooseBallSheet({ s, open, onClose }: { s: LoadedScreen; open: boolean; onClose: () => void }) {
  const overs = useMemo(() => {
    const by = new Map<number, LoadedScreen["rawDeliveries"]>();
    for (const d of s.rawDeliveries) by.set(d.over_number ?? 0, [...(by.get(d.over_number ?? 0) ?? []), d]);
    return [...by].sort((a, b) => b[0] - a[0]);
  }, [s.rawDeliveries]);
  return (
    <Sheet open={open} onClose={onClose} title="Which ball is wrong?" note="Tap it to correct it. The score works itself out again.">
      {overs.map(([over, balls]) => (
        <View key={over} style={{ gap: 8 }}>
          <T v="label" c="muted">Over {over + 1}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {balls.map((b) => (
              <Press key={b.id} accessibilityLabel={`Correct ${deliveryLabel(b as never)}`} onPress={() => { onClose(); s.setEditingDelivery(b as never); s.setShowEditBallDialog(true); }} style={{ borderRadius: radius.full }}>
                <LabelBall label={deliveryLabel(b as never)} size={46} />
              </Press>
            ))}
          </View>
        </View>
      ))}
      {overs.length === 0 && <T c="muted" center>No ball has been bowled in this over yet.</T>}
    </Sheet>
  );
}
