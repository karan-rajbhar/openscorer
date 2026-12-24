import { use, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";
import { play } from "@/bridge/haptics";
import { spokenOver } from "~/lib/ball-feed";
import { niceTicks, overTicks } from "~/lib/chart-ticks";
import type { OverPoint } from "~/lib/match-charts";
import { fullestOver, overNear, oversTold, stepOver, type Seen } from "~/lib/over-touch";
import { OverCard, type OverSide } from "./over-card";
import { OnPage } from "./tabbed-page";
import { font, useColors } from "./theme";

type Side = OverSide & { overs: readonly OverPoint[] };
type Kind = "lines" | "bars";
/** The over that was touched, and in which chart: both mark it, the card is at that one. */
export interface Touched { on: Kind; over: number }

const HEIGHT = 220;
/**
 * Less is a finger that is not quite still. Under what turns the page
 * (`START_PX` in `./swipe-to`): along a chart, the chart has it first.
 */
const SLIDE_PX = 6;
const DOWN_PX = 10;
/** A finger that rests this long reads the over under it, and may then go along. */
const HOLD_MS = 200;
const EDGE = { left: 36, right: 10, top: 12, bottom: 26 };

/**
 * Runs along the overs: a line per side (`lines`) or bars side by side. A
 * finger along it, or one that rests, reads the overs, each one felt as it goes
 * by: `./over-card` says what happened there. A tap reads one, and on the same
 * one again puts it away. A finger that goes up or down scrolls the page, and
 * reads nothing.
 */
export function OverChart({ kind, sides, overs, open, onOpen, label }: {
  kind: Kind; sides: readonly Side[]; overs: number; open: Touched | null; onOpen: (open: Touched | null) => void; label: string;
}) {
  const colors = useColors();
  const page = use(OnPage);
  const chart = useRef<ComponentRef<typeof View>>(null);
  const [width, setWidth] = useState(0);
  const [touch, setTouch] = useState<{ y: number; slides: boolean; seen: Seen } | null>(null);
  const over = open?.over ?? null;
  const here = open?.on === kind;
  const told = oversTold(sides);
  // By hand: the compiler does not keep it, and then every over would draw the chart again.
  const scale = useMemo(() => scaleOf(kind, sides, overs, width), [kind, sides, overs, width]);
  const overAt = (px: number) => overNear(told, (px - EDGE.left) / scale.slot + (kind === "lines" ? 0 : 0.5));
  // Kept apart from what is drawn: with it, the gestures would be set up anew at every over.
  const now = useRef<number | null>(null);
  useLayoutEffect(() => { now.current = here ? over : null; }, [here, over]);
  const show = (next: number | null) => {
    if (next === now.current) return;
    now.current = next;
    play("scrub");
    onOpen(next === null ? null : { on: kind, over: next });
  };
  /** Where the chart is on the page is asked at every touch: it may have been scrolled since. */
  const begin = (next: number | null, y: number, slides: boolean) => {
    const seen = page.seen();
    chart.current?.measureInWindow((left, top) => setTouch({ y, slides, seen: { left: seen.left - left, right: seen.right - left, top: seen.top - top } }));
    show(next);
  };
  const follow = (px: number) => {
    const at = overAt(px);
    if (at === now.current) return;
    setTouch((t) => t && { ...t, slides: true });
    show(at);
  };
  // Written out for both: Worklets' Babel plugin takes no spread in what a gesture is given.
  const slide = usePanGesture({ runOnJS: true, maxPointers: 1, activeOffsetX: [-SLIDE_PX, SLIDE_PX], failOffsetY: [-DOWN_PX, DOWN_PX], onActivate: (e) => begin(overAt(e.x), e.y, true), onUpdate: (e) => follow(e.x) });
  const hold = usePanGesture({ runOnJS: true, maxPointers: 1, activateAfterLongPress: HOLD_MS, onActivate: (e) => begin(overAt(e.x), e.y, false), onUpdate: (e) => follow(e.x) });
  const tap = useTapGesture({
    runOnJS: true,
    // By itself a tap may go anywhere: a quick flick that scrolls the page would be one.
    maxDistance: DOWN_PX,
    onActivate: (e) => {
      const at = overAt(e.x);
      begin(at === now.current ? null : at, e.y, false);
    },
  });
  const hands = useCompetingGestures(slide, hold, tap);
  return (
    // A tap on the chart or its card is theirs, and no tap on the rest of the page.
    <View onTouchEnd={(e) => e.preventDefault()} style={{ zIndex: 1 }}>
      <GestureDetector gesture={hands}>
        <View
          ref={chart}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: over ? spokenOver(over, sides) : "All overs" }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => begin(stepOver(told, now.current, e.nativeEvent.actionName === "increment" ? 1 : -1), Infinity, true)}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ height: HEIGHT }}
        >
          {width > 0 && (
            <View pointerEvents="none">
              {over !== null && <View style={{ position: "absolute", top: 0, height: HEIGHT - EDGE.bottom, ...(kind === "lines" ? { left: scale.x(over) - 0.5, width: 1, backgroundColor: colors.mutedText } : { left: scale.x(over) - scale.slot / 2, width: scale.slot, backgroundColor: colors.muted }) }} />}
              <Drawing kind={kind} sides={sides} overs={overs} width={width} scale={scale} />
              {kind === "lines" && sides.map((s, i) => {
                const at = s.overs.find((o) => o.overNumber === over);
                return at && <View key={s.key} style={{ position: "absolute", left: scale.x(at.overNumber) - RING / 2, top: scale.y(at.cumulativeRuns) - RING / 2, width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2.5, borderColor: i ? colors.series2 : colors.series1, backgroundColor: colors.card }} />;
              })}
            </View>
          )}
        </View>
      </GestureDetector>
      {here && over !== null && touch && <OverCard key={`${touch.seen.top} ${touch.y}`} over={over} full={touch.slides ? fullestOver(told, sides) : null} sides={sides} x={scale.x(over)} y={touch.y} seen={touch.seen} onClose={() => onOpen(null)} />}
    </View>
  );
}

const RING = 14;

interface Scale { ticks: number[]; slot: number; x: (over: number) => number; y: (runs: number) => number }

function scaleOf(kind: Kind, sides: readonly Side[], overs: number, width: number): Scale {
  const lines = kind === "lines";
  const h = HEIGHT - EDGE.top - EDGE.bottom;
  const ticks = niceTicks(Math.max(lines ? 40 : 8, ...sides.flatMap((s) => s.overs.map((o) => (lines ? o.cumulativeRuns : o.runs)))));
  const top = ticks.at(-1) ?? 1;
  const slot = Math.max(1, width - EDGE.left - EDGE.right) / Math.max(1, overs);
  return { ticks, slot, x: (o) => EDGE.left + (lines ? o : o - 0.5) * slot, y: (v) => EDGE.top + h - (v / top) * h };
}

/** What stays as it is while a finger goes along: drawn once. */
function Drawing({ kind, sides, overs, width, scale: { ticks, slot, x, y } }: { kind: Kind; sides: readonly Side[]; overs: number; width: number; scale: Scale }) {
  const colors = useColors();
  const text = { fill: colors.mutedText, fontSize: 11, fontFamily: font.semibold } as const;
  return (
    <Svg width={width} height={HEIGHT}>
      {ticks.map((t) => (
        <G key={t}>
          <Line x1={EDGE.left} x2={width - EDGE.right} y1={y(t)} y2={y(t)} stroke={colors.border} />
          <SvgText x={EDGE.left - 8} y={y(t) + 4} textAnchor="end" {...text}>{t}</SvgText>
        </G>
      ))}
      {overTicks(overs, kind === "bars" ? slot : undefined).map((o) => <SvgText key={o} x={x(o)} y={HEIGHT - 8} textAnchor="middle" {...text}>{o}</SvgText>)}
      {sides.map((s, i) => {
        const color = i ? colors.series2 : colors.series1;
        return kind === "lines"
          ? <Run key={s.key} overs={s.overs} x={x} y={y} color={color} hole={colors.card} />
          : <Bars key={s.key} overs={s.overs} x={x} y={y} slot={slot} at={i} of={sides.length} color={color} red={colors.wicket} />;
      })}
    </Svg>
  );
}

interface Drawn { overs: readonly OverPoint[]; x: Scale["x"]; y: Scale["y"]; color: string }

function Run({ overs, x, y, color, hole }: Drawn & { hole: string }) {
  const d = [{ overNumber: 0, cumulativeRuns: 0 }, ...overs].map((p, i) => `${i ? "L" : "M"}${x(p.overNumber).toFixed(1)},${y(p.cumulativeRuns).toFixed(1)}`).join(" ");
  return (
    <G>
      <Path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {overs.filter((p) => p.wickets > 0).map((p) => <Circle key={p.overNumber} cx={x(p.overNumber)} cy={y(p.cumulativeRuns)} r={4.5} fill={color} stroke={hole} strokeWidth={2} />)}
    </G>
  );
}

function Bars({ overs, x, y, slot, at, of, color, red }: Drawn & { slot: number; at: number; of: number; red: string }) {
  const gap = slot > 14 ? 2 : 1;
  const wide = Math.max(2, (slot - gap * (of + 1)) / of);
  return (
    <G>
      {overs.map((p) => {
        const left = x(p.overNumber) - slot / 2 + gap + at * (wide + gap);
        const [up, down] = [y(p.runs), y(0)];
        const r = Math.min(3, wide / 2, down - up);
        return (
          <G key={p.overNumber}>
            {p.runs > 0 && <Path fill={color} d={`M${left},${down} V${up + r} Q${left},${up} ${left + r},${up} H${left + wide - r} Q${left + wide},${up} ${left + wide},${up + r} V${down} Z`} />}
            {Array.from({ length: p.wickets }, (_, n) => <Circle key={n} cx={left + wide / 2} cy={up - 6 - n * 7} r={Math.min(3, wide / 2 + 1)} fill={red} />)}
          </G>
        );
      })}
    </G>
  );
}
