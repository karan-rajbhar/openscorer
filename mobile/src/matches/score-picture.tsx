import type { ComponentRef, Ref } from "react";
import { View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { PictureFace } from "@/ui/avatar";
import { T, type TProps } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import type { Match } from "~/lib/match-types";
import { StatusChip } from "./match-card";
import { pictureOf, type PictureFigure, type PictureSide } from "./picture-data";

/** The same on every phone, whatever its width and text size. */
export const PICTURE_WIDTH = 360;
export const P = (props: TProps) => <T allowFontScaling={false} {...props} />;

const CREST = 40;

function Side({ side }: { side: PictureSide }) {
  const c = side.quiet ? "muted" : "foreground";
  // A Test's "450/7d & 212/3" is long: the name still needs its room.
  const long = (side.score?.length ?? 0) > 7;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <PictureFace name={side.name} short={side.short} url={side.logo} size={CREST} />
      <P v="strong" c={c} numberOfLines={2} style={{ flex: 1 }}>{side.name}</P>
      {side.score || side.under ? (
        <View style={{ alignItems: "flex-end" }}>
          {side.score ? <P v="title" c={c} figures numberOfLines={1} style={long ? { fontSize: 18, lineHeight: 24 } : { lineHeight: 32 }}>{side.score}</P> : null}
          {side.under ? <P v="tiny" c="muted" figures>{side.under}</P> : null}
        </View>
      ) : null}
    </View>
  );
}

function Best({ title, rows }: { title: string; rows: PictureFigure[] }) {
  if (!rows.length) return null;
  return (
    <View style={{ flex: 1, gap: 5 }}>
      <P v="tiny" c="muted" numberOfLines={1}>{title}</P>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
          <P v="small" numberOfLines={1} style={{ flex: 1 }}>{r.name}</P>
          <P v="label" figures>{r.figure}</P>
          <P v="tiny" c="muted" figures>{r.small}</P>
        </View>
      ))}
    </View>
  );
}

/** The score as it is sent to a group: only lines and words, no shadows, which a picture loses. */
export function ScorePicture({ match, ref, onLayout }: { match: Match; ref?: Ref<ComponentRef<typeof View>>; onLayout?: (e: LayoutChangeEvent) => void }) {
  const colors = useColors();
  const said = pictureOf(match);
  const box: ViewStyle = { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16 };
  return (
    <View ref={ref} collapsable={false} onLayout={onLayout} style={{ width: PICTURE_WIDTH, padding: 14, gap: 12, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 }}>
        <View style={{ flex: 1 }}>
          <P v="strong" numberOfLines={2}>{said.title}</P>
          {said.format ? <P v="tiny" c="muted" numberOfLines={1}>{said.format}</P> : null}
        </View>
        <StatusChip match={match} fixed />
      </View>
      <View style={[box, { gap: 12 }]}>
        {said.sides.map((s) => <Side key={s.id} side={s} />)}
        {[said.line, said.on].map((l) => (l ? <P key={l} v="strong" c={match.status === "completed" ? "success" : "foreground"} numberOfLines={3}>{l}</P> : null))}
        {said.award ? <P v="small" c="muted" numberOfLines={2}>Player of the match: {said.award}</P> : null}
      </View>
      {said.innings.map((i, n) => (
        <View key={n} style={[box, { flexDirection: "row", gap: 16, paddingVertical: 12 }]}>
          <Best title={`Batting: ${i.batting}`} rows={i.batters} />
          <Best title={`Bowling: ${i.bowling}`} rows={i.bowlers} />
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 }}>
        <P v="tiny" c="muted" numberOfLines={1} style={{ flex: 1 }}>{said.foot}</P>
        <P v="tiny" c="link">openscorer.in</P>
      </View>
    </View>
  );
}
