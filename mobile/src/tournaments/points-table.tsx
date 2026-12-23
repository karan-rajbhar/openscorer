import { useState, type ComponentRef, type Ref } from "react";
import { Image, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { Crest, pictureUrl } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { Num } from "@/ui/num";
import { Press } from "@/ui/press";
import { T, type TProps } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { initialsOf } from "~/lib/utils";
import type { Standing } from "@/data/tournament";
import { changesOf, columnsOf, fits, isOut, isThrough, nameIn, nameOf, nrrText, sayRow, WIDE, type TableOf } from "./table";

/** The points table. `first`: only so many rows, for an overview. */
export function PointsTable({ of: { name, rows }, first, onTeam }: { of: TableOf; first?: number; onTeam: (teamId: string) => void }) {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const columns = columnsOf(rows);
  // The page's edges, the card's line and its padding.
  const { crest, room } = nameIn(Math.min(width, 720) - 32 - 2 - 24, columns.length, Math.min(fontScale, 1.4));
  /** The name whole, else the short one; cut where even that is too long, as a word is not broken. */
  const named = (r: Standing) => {
    const name = fits(nameOf(r), room) ? nameOf(r) : r.team?.short_name || nameOf(r);
    return <T v="label" numberOfLines={fits(name, room) ? 2 : 1} style={{ flex: 1, marginLeft: 4 }}>{name}</T>;
  };
  return (
    <Card style={{ overflow: "hidden" }}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: "row", gap: WIDE.gap, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.muted }}>
        <T v="tiny" c="muted" numberOfLines={1} style={{ flex: 1 }}>{name ?? "Team"}</T>
        {columns.map((c) => <Num key={c.key} w={WIDE.figure} v="tiny" c="muted">{c.label}</Num>)}
        <Num w={WIDE.nrr} v="tiny" c="muted">NRR</Num>
        <Num w={WIDE.points} v="tiny" c="muted">Pts</Num>
      </View>
      {rows.slice(0, first).map((r, i) => (
        <Press key={r.team_id} testID={`table-${i + 1}`} onPress={() => onTeam(r.team_id)} accessibilityLabel={sayRow(r, i + 1)}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: WIDE.gap, paddingHorizontal: 12, minHeight: 50, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, opacity: isOut(r) ? 0.5 : 1 }}>
            {isThrough(r) ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.brand }} /> : null}
            <T v="small" c="muted" figures maxFontSizeMultiplier={1.12} style={{ width: WIDE.place }}>{i + 1}</T>
            {crest ? <Crest name={nameOf(r)} short={r.team?.short_name} url={r.team?.logo_url} size={WIDE.crest} /> : null}
            {named(r)}
            {columns.map((c) => <Num key={c.key} w={WIDE.figure} v="small">{r[c.key] ?? 0}</Num>)}
            <Num w={WIDE.nrr} v="small" c="muted">{nrrText(r.net_run_rate)}</Num>
            <Num w={WIDE.points} v="strong">{r.points}{r.points_adjustment ? "*" : ""}</Num>
          </View>
        </Press>
      ))}
    </Card>
  );
}

/** What the marks in the table mean, when there are any. */
export function TableNotes({ rows }: { rows: Standing[] }) {
  const lines = [
    ...changesOf(rows).map((line) => `* ${line}`),
    ...(rows.some(isThrough) ? ["Green edge: qualified"] : []),
    ...(rows.some(isOut) ? ["Faded: out"] : []),
  ];
  return lines.map((line) => <T key={line} v="small" c="muted">{line}</T>);
}

/** The same on every phone, whatever its width and text size (as `ScorePicture`). */
export const TABLE_PICTURE_WIDTH = 400;
const P = (props: TProps) => <T allowFontScaling={false} {...props} />;

/** `expo-image` cannot be in a view that is made a picture (`score-picture.tsx`). */
function PictureCrest({ row }: { row: Standing }) {
  const colors = useColors();
  const [missing, setMissing] = useState(false);
  return (
    <View style={{ width: 28, height: 28, borderRadius: 8, overflow: "hidden", backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
      <P v="tiny" c="onSoft" style={{ fontSize: 10 }}>{initialsOf(row.team?.short_name?.trim() || nameOf(row), 2)}</P>
      {row.team?.logo_url && !missing ? (
        <Image source={{ uri: pictureUrl(row.team.logo_url, 28) }} fadeDuration={0} onError={() => setMissing(true)} style={{ position: "absolute", width: 28, height: 28 }} />
      ) : null}
    </View>
  );
}

/** The table as it is sent to a group: names whole, however long. */
export function TablePicture({ title, facts, tables, ref, onLayout }: { title: string; facts: string; tables: TableOf[]; ref?: Ref<ComponentRef<typeof View>>; onLayout?: (e: LayoutChangeEvent) => void }) {
  const colors = useColors();
  const cell = (key: string, w: number, text: string | number, strong = false) => <P key={key} v={strong ? "strong" : "small"} c={strong ? "foreground" : "muted"} figures style={{ width: w, textAlign: "right" }}>{text}</P>;
  return (
    <View ref={ref} collapsable={false} onLayout={onLayout} style={{ width: TABLE_PICTURE_WIDTH, padding: 14, gap: 12, backgroundColor: colors.background }}>
      <View style={{ paddingHorizontal: 4 }}>
        <P v="heading">{title}</P>
        <P v="tiny" c="muted">{facts}</P>
      </View>
      {tables.map(({ name, rows }) => {
        const columns = columnsOf(rows);
        return (
          <View key={name ?? ""} style={{ backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
            <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.muted }}>
              <P v="tiny" c="muted" style={{ flex: 1 }}>{name ?? "Team"}</P>
              {[...columns.map((c) => [c.label, WIDE.figure] as const), ["NRR", WIDE.nrr] as const, ["Pts", WIDE.points] as const].map(([label, w]) => <P key={label} v="tiny" c="muted" style={{ width: w, textAlign: "right" }}>{label}</P>)}
            </View>
            {rows.map((r, i) => (
              <View key={r.team_id} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                {isThrough(r) ? <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.brand }} /> : null}
                <P v="small" c="muted" figures style={{ width: 20 }}>{i + 1}</P>
                <PictureCrest row={r} />
                <P v="label" c={isOut(r) ? "muted" : "foreground"} style={{ flex: 1, marginLeft: 4 }}>{nameOf(r)}</P>
                {columns.map((c) => cell(c.key, WIDE.figure, r[c.key] ?? 0))}
                {cell("nrr", WIDE.nrr, nrrText(r.net_run_rate))}
                {cell("points", WIDE.points, `${r.points}${r.points_adjustment ? "*" : ""}`, true)}
              </View>
            ))}
          </View>
        );
      })}
      <View style={{ paddingHorizontal: 4, gap: 2 }}>
        {changesOf(tables.flatMap((t) => t.rows)).map((line) => <P key={line} v="tiny" c="muted">* {line}</P>)}
        <P v="tiny" c="link" style={{ textAlign: "right" }}>openscorer.in</P>
      </View>
    </View>
  );
}
