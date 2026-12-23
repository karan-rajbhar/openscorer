import { useRef, useState } from "react";
import { View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import { play } from "@/bridge/haptics";
import { niceTicks, overTicks } from "~/lib/chart-ticks";
import { font, useColors } from "./theme";

export interface OverSeries {
  key: string;
  label: string;
  points: readonly { over: number; value: number; wickets: number }[];
}

const HEIGHT = 220;
/** Less is a finger that is not quite still. */
const SLIDE_PX = 6;
const EDGE = { left: 36, right: 10, top: 12, bottom: 26 };

/**
 * Runs along the overs: a line per side (`lines`) or bars side by side. A
 * finger along it reads the overs, each one felt as it goes by; a tap reads
 * one, and on the same one again puts it away. A finger that goes up or down
 * scrolls the page, and reads nothing.
 */
export function OverChart({ kind, series, overs, over, onOver, label }: {
  kind: "lines" | "bars"; series: readonly OverSeries[]; overs: number; over: number | null; onOver: (over: number | null) => void; label: string;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const paint = [colors.series1, colors.series2];
  const w = Math.max(1, width - EDGE.left - EDGE.right);
  const h = HEIGHT - EDGE.top - EDGE.bottom;
  const ticks = niceTicks(Math.max(kind === "lines" ? 40 : 8, ...series.flatMap((s) => s.points.map((p) => p.value))));
  const top = ticks.at(-1) ?? 1;
  const slot = w / Math.max(1, overs);
  const x = (o: number) => EDGE.left + (kind === "lines" ? o : o - 0.5) * slot;
  const y = (v: number) => EDGE.top + h - (v / top) * h;
  const touch = useRef({ x: 0, y: 0, sliding: false });
  const overAt = (e: GestureResponderEvent) => {
    const at = (e.nativeEvent.locationX - EDGE.left) / slot;
    return Math.min(overs, Math.max(1, kind === "lines" ? Math.round(at) : Math.ceil(at)));
  };
  const show = (next: number | null) => {
    if (next === over) return;
    play("tick");
    onOver(next);
  };
  const down = ({ nativeEvent: e }: GestureResponderEvent) => { touch.current = { x: e.pageX, y: e.pageY, sliding: false }; };
  const move = (e: GestureResponderEvent) => {
    const t = touch.current;
    const [dx, dy] = [Math.abs(e.nativeEvent.pageX - t.x), Math.abs(e.nativeEvent.pageY - t.y)];
    if (dx > SLIDE_PX && dx > dy) t.sliding = true;
    if (t.sliding) show(overAt(e));
  };
  const up = (e: GestureResponderEvent) => {
    if (touch.current.sliding) return;
    const at = overAt(e);
    show(at === over ? null : at);
  };
  const step = (by: number) => onOver(Math.min(overs, Math.max(1, (over ?? 0) + by)));
  const text = { fill: colors.mutedText, fontSize: 11, fontFamily: font.semibold } as const;
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: over ? `Over ${over}` : "All overs" }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => false}
      onResponderGrant={down}
      onResponderMove={move}
      onResponderRelease={up}
      style={{ height: HEIGHT }}
    >
      {width > 0 && (
        <View pointerEvents="none">
          <Svg width={width} height={HEIGHT}>
            {ticks.map((t) => (
              <G key={t}>
                <Line x1={EDGE.left} x2={EDGE.left + w} y1={y(t)} y2={y(t)} stroke={colors.border} />
                <SvgText x={EDGE.left - 8} y={y(t) + 4} textAnchor="end" {...text}>{t}</SvgText>
              </G>
            ))}
            {overTicks(overs, kind === "bars" ? slot : undefined).map((o) => <SvgText key={o} x={x(o)} y={HEIGHT - 8} textAnchor="middle" {...text}>{o}</SvgText>)}
            {over !== null && <Line x1={x(over)} x2={x(over)} y1={EDGE.top} y2={EDGE.top + h} stroke={kind === "lines" ? colors.mutedText : colors.muted} strokeWidth={kind === "lines" ? 1 : slot} strokeDasharray={kind === "lines" ? "3 3" : undefined} />}
            {series.map((s, i) => (kind === "lines"
              ? <Run key={s.key} s={s} x={x} y={y} color={paint[i % 2]!} hole={colors.card} over={over} />
              : <Bars key={s.key} s={s} x={x} y={y} slot={slot} at={i} of={series.length} color={paint[i % 2]!} red={colors.wicket} />))}
          </Svg>
        </View>
      )}
    </View>
  );
}

interface Drawn { s: OverSeries; x: (o: number) => number; y: (v: number) => number; color: string }

function Run({ s, x, y, color, hole, over }: Drawn & { hole: string; over: number | null }) {
  const d = [{ over: 0, value: 0 }, ...s.points].map((p, i) => `${i ? "L" : "M"}${x(p.over).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const at = s.points.find((p) => p.over === over);
  return (
    <G>
      <Path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {s.points.filter((p) => p.wickets > 0).map((p) => <Circle key={p.over} cx={x(p.over)} cy={y(p.value)} r={4.5} fill={color} stroke={hole} strokeWidth={2} />)}
      {at ? <Circle cx={x(at.over)} cy={y(at.value)} r={6} fill={hole} stroke={color} strokeWidth={2.5} /> : null}
    </G>
  );
}

function Bars({ s, x, y, slot, at, of, color, red }: Drawn & { slot: number; at: number; of: number; red: string }) {
  const gap = slot > 14 ? 2 : 1;
  const wide = Math.max(2, (slot - gap * (of + 1)) / of);
  return (
    <G>
      {s.points.map((p) => {
        const left = x(p.over) - slot / 2 + gap + at * (wide + gap);
        const [up, down] = [y(p.value), y(0)];
        const r = Math.min(3, wide / 2, down - up);
        return (
          <G key={p.over}>
            {p.value > 0 && <Path fill={color} d={`M${left},${down} V${up + r} Q${left},${up} ${left + r},${up} H${left + wide - r} Q${left + wide},${up} ${left + wide},${up + r} V${down} Z`} />}
            {Array.from({ length: p.wickets }, (_, n) => <Circle key={n} cx={left + wide / 2} cy={up - 6 - n * 7} r={Math.min(3, wide / 2 + 1)} fill={red} />)}
          </G>
        );
      })}
    </G>
  );
}
