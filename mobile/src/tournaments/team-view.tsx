import { Minus, Plus, SlidersHorizontal } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { isOverdue } from "@/matches/list-parts";
import { Crest } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { Field } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Segmented } from "@/ui/tabs";
import { T } from "@/ui/text";
import { alpha, useColors, type Colors } from "@/ui/theme";
import { overridePointsTableEntry } from "~/app/tournaments/actions";
import { cardDate, timeOfDay } from "~/lib/dates";
import type { CupMatch, Standing } from "@/data/tournament";
import { stageOf } from "./rounds";
import { formOf, matchesOf, resultFor, type Form } from "./table";
import { useSend } from "./send";

const SAID: Record<Form, string> = { W: "won", L: "lost", T: "tied", D: "drawn", NR: "no result" };

/** The last five, the latest on the right. */
function FormDots({ form }: { form: Form[] }) {
  const colors = useColors();
  const LOOK: Partial<Record<Form, { bg: string; fg: keyof Colors }>> = { W: { bg: alpha(colors.success, 0.14), fg: "success" }, L: { bg: alpha(colors.danger, 0.12), fg: "danger" } };
  return (
    <View accessible accessibilityLabel={`Last matches: ${form.map((f) => SAID[f]).join(", ")}`} style={{ flexDirection: "row", gap: 8 }}>
      {form.map((f, i) => (
        <View key={i} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: LOOK[f]?.bg ?? colors.muted }}>
          <T v="label" maxFontSizeMultiplier={1.1} c={LOOK[f]?.fg ?? "muted"}>{f}</T>
        </View>
      ))}
    </View>
  );
}

/**
 * Its matches as its own people tell them: against whom, and how it went. Not
 * `MatchRows`: one held there opens a sheet of its own, which an iPhone does
 * not show over this one.
 */
function Against({ teamId, matches, onOpen }: { teamId: string; matches: CupMatch[]; onOpen: (path: string) => void }) {
  return (
    <List>
      {matches.map((m) => {
        const other = m.team1_id === teamId ? m.team2 : m.team1;
        const when = m.scheduled_at ? cardDate(m.scheduled_at) : "No date yet";
        const words = m.status === "live" ? [m.venue] : m.status === "scheduled" ? [[when, timeOfDay(m.scheduled_at)].filter(Boolean).join(", "), m.venue] : [resultFor(teamId, m), when];
        return (
          <Row
            key={m.id} title={`v ${other.name}`} note={[m.stage === "knockout" ? stageOf(m) : null, ...words].filter(Boolean).join(" · ")}
            lead={<Crest name={other.name} short={other.short_name} url={other.logo_url} size={36} />}
            end={m.status === "live" ? <View><Chip label="Live" tone="live" /></View> : undefined}
            onPress={() => onOpen(`/matches/${m.id}`)}
          />
        );
      })}
    </List>
  );
}

/** A team in this tournament: how it goes, what is next, what it played. */
export function TeamView({ tournamentId, row, matches, organiser, onClose }: { tournamentId: string; row: Standing; matches: CupMatch[]; organiser: boolean; onClose: () => void }) {
  const [changing, setChanging] = useState(false);
  const its = matchesOf(row.team_id, matches);
  const form = formOf(row.team_id, its);
  const now = new Date();
  const planned = its.filter((m) => m.status === "scheduled");
  const next = its.find((m) => m.status === "live") ?? planned.find((m) => !isOverdue(m, now)) ?? planned[0];
  const played = its.filter((m) => m.status !== "live" && m.status !== "scheduled").reverse();
  const open = (path: string) => { onClose(); go(path); };
  if (changing) return <ChangePoints tournamentId={tournamentId} row={row} onDone={() => setChanging(false)} />;
  return (
    <>
      {form.length > 0 ? <FormDots form={form} /> : null}
      {next ? <><SectionTitle title={next.status === "live" ? "On now" : isOverdue(next, now) ? "Not started" : "Next"} /><Against teamId={row.team_id} matches={[next]} onOpen={open} /></> : null}
      {played.length > 0 ? <><SectionTitle title="Played here" /><Against teamId={row.team_id} matches={played} onOpen={open} /></> : null}
      {organiser ? <List><Row testID="change-points" icon={SlidersHorizontal} title="Points and place" note="Add or take points, set who is through" onPress={() => setChanging(true)} /></List> : null}
      <Button wide look="outline" label="Team page" onPress={() => open(`/teams/${row.team_id}`)} />
    </>
  );
}

const PLACES = [{ value: "in_contention", label: "Playing on" }, { value: "qualified", label: "Qualified" }, { value: "eliminated", label: "Out" }] as const;
type Place = (typeof PLACES)[number]["value"];

function ChangePoints({ tournamentId, row, onDone }: { tournamentId: string; row: Standing; onDone: () => void }) {
  const { busy, send } = useSend();
  const [by, setBy] = useState(row.points_adjustment ?? 0);
  const [reason, setReason] = useState(row.adjustment_reason ?? "");
  const [place, setPlace] = useState<Place>(PLACES.find((p) => p.value === row.qualification_status)?.value ?? "in_contention");
  const total = row.points - (row.points_adjustment ?? 0) + by;
  return (
    <>
      <View style={{ gap: 6 }}>
        <T v="label">Points added or taken</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <IconButton icon={Minus} label="One point less" look="outline" size={48} onPress={() => setBy((n) => n - 1)} />
          <T v="title" figures center accessibilityLiveRegion="polite" accessibilityLabel={`${by} points, ${total} in all`} style={{ minWidth: 56 }}>{by > 0 ? `+${by}` : by}</T>
          <IconButton icon={Plus} label="One point more" look="outline" size={48} onPress={() => setBy((n) => n + 1)} />
          <T c="muted" style={{ flex: 1 }}>{total} in all</T>
        </View>
      </View>
      {by !== 0 ? <Field label="Why" value={reason} onChangeText={setReason} placeholder="Late start" hint="Everyone sees it under the table." maxLength={120} /> : null}
      <View style={{ gap: 8 }}>
        <T v="label">Place</T>
        <Segmented label="Place" items={PLACES} value={place} onChange={setPlace} />
      </View>
      <Button
        testID="save-points" wide label="Save" busy={busy !== null}
        onPress={() => void send("points", () => overridePointsTableEntry(tournamentId, row.team_id, by, by ? reason.trim() || null : null, place), onDone)}
      />
    </>
  );
}
