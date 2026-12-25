import { Check, Users } from "lucide-react-native";
import { memo, useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { alpha, font, useColors, type Colors } from "@/ui/theme";
import type { BallEvent, Match } from "~/lib/match-types";
import { describeDonutSegment, polarToCartesian } from "~/lib/wagon-wheel-utils";
import { InningsTabs } from "./innings-tabs";
import { fieldOf, shotSidesOf, type ShotField, type ShotKind, type ShotSide } from "./shot-field";

/**
 * Where the runs of a side, or of one of its batters, came from: the site's
 * wagon wheel, with the names of the parts on it, as nothing here tells them
 * when a finger rests on one. Not there while no shot has a place.
 */
export const Shots = memo(function Shots({ match, log }: { match: Match; log: BallEvent[] | undefined }) {
  const colors = useColors();
  const sides = useMemo(() => shotSidesOf(match, log), [match, log]);
  const [picked, setPicked] = useState<string | null>(null);
  const [batter, setBatter] = useState<string | null>(null);
  const side = sides.find((s) => s.id === picked) ?? sides.at(-1);
  if (!side) return null;
  const who = side.batters.find((b) => b.id === batter);
  const field = fieldOf(side, who?.id ?? null);
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View>
        <T v="strong">Where the runs came from</T>
        {sides.length === 1 && <T v="small" c="muted" figures>{side.label}</T>}
      </View>
      <InningsTabs items={sides} value={side.id} onChange={setPicked} />
      {side.batters.length > 1 && <BatterPick of={side.batters} value={who?.id ?? null} onChange={setBatter} />}
      <Field field={field} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        {([["Off side", field.off], ["Leg side", field.leg]] as const).map(([label, runs]) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${runs} runs`} style={{ flexDirection: "row", gap: 6 }}>
            <T v="small" c="muted">{label}</T>
            <T v="label" figures>{runs}</T>
          </View>
        ))}
      </View>
      {/* What the colours are: nothing to who hears the page. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 }}>
        {field.kinds.map(({ key, label }) => (
          <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: paint(colors)[key] }} />
            <T v="small" c="muted">{label}</T>
          </View>
        ))}
      </View>
      <T v="tiny" c="muted">{["Seen as on TV, from behind the bowler.", field.note].filter(Boolean).join(" ")}</T>
    </Card>
  );
});

/** A button and a list, as for a club's seasons: chips that slide and tabs that are swiped take the finger from each other. */
function BatterPick({ of, value, onChange }: { of: ShotSide["batters"]; value: string | null; onChange: (id: string | null) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const all = [{ id: null, name: "All players", note: null }, ...of];
  return (
    <>
      <Button testID="pick-batter" size="sm" look="outline" icon={Users} label={all.find((b) => b.id === value)!.name} accessibilityHint="Choose a batter" onPress={() => setOpen(true)} style={{ maxWidth: "100%" }} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Batter">
        <List>
          {all.map(({ id, name, note }) => (
            <Row key={id} testID={`batter-${id ?? "all"}`} title={name} note={note} chosen={id === value} end={id === value ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => { onChange(id); setOpen(false); }} />
          ))}
        </List>
      </Sheet>
    </>
  );
}

const paint = (c: Colors): Record<ShotKind, string> => ({ four: c.four, six: c.six, rest: alpha(c.mutedText, 0.7), wicket: c.wicket });
/** One, two and three are the same colour, the more the stronger. */
const FAINT: Record<number, number> = { 1: 0.45, 2: 0.7, 3: 1 };
const WIDTH: Record<ShotKind, number> = { six: 2, four: 1.75, wicket: 1.75, rest: 1.3 };

/** A tablet's is no wider. */
const WIDEST = 400;
const RUNS = 15;
const NAME = 11;
/** What digits and capitals take of their size, and the line of a name. */
const CAPS = 0.72;
const LINE = NAME * CAPS + 4;

function Field({ field }: { field: ShotField }) {
  const [size, setSize] = useState(0);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Runs in each part of the field: ${field.said}`} onLayout={(e) => setSize(e.nativeEvent.layout.width)} style={{ width: "100%", maxWidth: WIDEST, aspectRatio: 1, alignSelf: "center" }}>
      {size > 0 && <Drawing field={field} size={size} />}
    </View>
  );
}

function Drawing({ field: { parts, shots }, size }: { field: ShotField; size: number }) {
  const colors = useColors();
  const look = paint(colors);
  const c = size / 2;
  const rim = c - 1;
  // The names need this much of a ring on a phone 320 wide.
  const grass = rim * 0.605;
  // The site's field is 172 from the middle to the rope.
  const of = (n: number) => (n / 172) * grass;
  const at = (r: number, angle: number) => polarToCartesian(c, c, r, angle);
  const crease = c - of(16);
  return (
    <Svg width={size} height={size}>
      {parts.map((p) => <Path key={p.id} d={describeDonutSegment(c, c, grass, rim, p.angleStart, p.angleEnd)} fill={colors.muted} stroke={colors.card} strokeWidth={2} />)}
      <Circle cx={c} cy={c} r={rim} fill="none" stroke={colors.border} />
      <Circle cx={c} cy={c} r={grass} fill={colors.card} stroke={colors.border} />
      <Circle cx={c} cy={c} r={of(116)} fill="none" stroke={colors.border} strokeDasharray="4 4" />
      {parts.map((p) => {
        const words = p.label.replace("-", "- ").split(" ");
        const { x, y } = at((rim + grass) / 2, p.midAngle);
        const foot = y - (RUNS * CAPS + words.length * LINE) / 2 + RUNS * CAPS;
        const edge = at(grass, p.angleStart);
        return (
          <G key={p.id}>
            <Line x1={c} y1={c} x2={edge.x} y2={edge.y} stroke={colors.border} strokeWidth={0.8} strokeDasharray="3 3" />
            <SvgText x={x} y={foot} textAnchor="middle" fill={p.runs > 0 ? colors.foreground : colors.mutedText} fontSize={RUNS} fontFamily={font.bold}>{p.runs}</SvgText>
            {words.map((word, i) => <SvgText key={word} x={x} y={foot + (i + 1) * LINE} textAnchor="middle" fill={colors.mutedText} fontSize={NAME} fontFamily={font.semibold}>{word}</SvgText>)}
          </G>
        );
      })}
      <Rect x={c - of(8)} y={c - of(26)} width={of(16)} height={of(52)} rx={1.5} fill={colors.pitch} stroke={colors.pitchEdge} />
      {/* The long ones on top: they are fewer, and what one looks for. */}
      {[...shots].sort((a, b) => a.distPercent - b.distPercent).map((s, i) => {
        const end = at(grass * s.distPercent, s.angle);
        const color = s.kind === "rest" ? alpha(colors.mutedText, FAINT[s.runs_scored] ?? 0.3) : look[s.kind];
        return (
          <G key={i}>
            <Line x1={c} y1={crease} x2={end.x} y2={end.y} stroke={color} strokeWidth={WIDTH[s.kind]} strokeLinecap="round" />
            {(s.kind === "four" || s.kind === "six") && <Circle cx={end.x} cy={end.y} r={s.kind === "six" ? 3.2 : 2.6} fill={color} stroke={colors.card} />}
          </G>
        );
      })}
      <Circle cx={c} cy={crease} r={3} fill={colors.primary} stroke={colors.card} />
    </Svg>
  );
}
