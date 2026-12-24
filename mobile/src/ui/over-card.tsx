import { X } from "lucide-react-native";
import { use, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from "react";
import { View } from "react-native";
import type { OverEvent, OverStories } from "~/lib/ball-feed";
import { placeOf, TIP_PX, underFinger, type Seen } from "~/lib/over-touch";
import { Ball } from "./ball";
import { IconButton } from "./button";
import { OnPage } from "./tabbed-page";
import { T, useTextScale } from "./text";
import { radius, useColors, type Colors } from "./theme";

export interface OverSide { key: string; name: string; short: string; stories: OverStories }

/** Set on its corner, its lower half fills what is left between the card and the chart. */
const TIP = Math.floor(TIP_PX * Math.SQRT2);

/**
 * What happened in an over of a chart, over the page and pointing at the over:
 * where it lies is in `~/lib/over-touch`. Whoever does not see it hears it from
 * the chart itself.
 */
export function OverCard({ over, full, sides, x, y, seen, onClose }: {
  over: number;
  /** While a finger slides, the over with most to tell: the card is as high as for that one. */
  full: number | null;
  sides: readonly OverSide[]; x: number; y: number; seen: Seen; onClose: () => void;
}) {
  const colors = useColors();
  const large = useTextScale();
  const { onTap } = use(OnPage);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [tall, setTall] = useState(0);
  const [aside, setAside] = useState(false);
  // Before it is drawn, so that it is never seen to move to its place.
  useLayoutEffect(() => {
    card.current?.measureInWindow((_x, _y, _wide, high) => {
      setTall(high);
      if (underFinger(high, seen, y)) setAside(true);
    });
  });
  useEffect(() => {
    onTap(onClose);
    return () => onTap(null);
  }, [onTap, onClose]);
  const { left, wide, tip, top } = placeOf({ x, seen, large, tall, aside });
  return (
    <View
      ref={card}
      testID="over-card"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        { position: "absolute", left, width: wide, gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, boxShadow: "0 10px 30px -8px hsla(236, 45%, 20%, 0.35)" },
        top === null ? { bottom: "100%", marginBottom: TIP_PX } : { top },
      ]}
    >
      {tip !== null && <View style={{ position: "absolute", left: tip - TIP / 2 - 1, bottom: -TIP / 2 - 1, width: TIP, height: TIP, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.card, transform: [{ rotate: "45deg" }] }} />}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T v="strong" figures>Over {over}</T>
        <View style={{ marginVertical: -11, marginRight: -10 }}><IconButton icon={X} label="Close" onPress={onClose} /></View>
      </View>
      {/* Both in one place: the higher one makes the room. */}
      <View style={{ flexDirection: "row" }}>
        {full !== null && <View pointerEvents="none" style={{ width: "100%", marginRight: "-100%", opacity: 0 }}><Told over={full} sides={sides} /></View>}
        <View style={{ width: "100%" }}><Told over={over} sides={sides} /></View>
      </View>
    </View>
  );
}

/** Every side that batted in it: the score after it and its runs, who got out and how, the balls, the bowler. */
function Told({ over, sides }: { over: number; sides: readonly OverSide[] }) {
  const colors = useColors();
  const told = sides.flatMap(({ key, short, stories }, i) => {
    const story = stories.get(over);
    return story ? [{ key, short, story, color: i ? colors.series2 : colors.series1 }] : [];
  });
  return told.map(({ key, short, story, color }, i) => (
    <View key={key} style={[{ gap: 5 }, i > 0 && { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border }]}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 }}>
        {/* `maxWidth` and no `flexShrink`: beside `flexGrow` that keeps the runs from going to a line of their own. */}
        <View style={{ flexGrow: 1, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 14, height: 4, borderRadius: 2, backgroundColor: color }} />
          <T v="label" style={{ flexShrink: 1 }}>{short}</T>
          {story.score && <T v="strong" figures>{story.score}</T>}
        </View>
        <T v="tiny" c="muted" figures>{story.sum}</T>
      </View>
      {story.events.map((event, n) => <Event key={n} event={event} />)}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        {[...story.balls].reverse().map((b) => <Ball key={b.id} kind={b.kind} label={b.label} size={24} />)}
      </View>
      {story.bowlers ? <T v="tiny" c="muted" figures>Bowling: {story.bowlers}</T> : null}
    </View>
  ));
}

const MARK: Record<OverEvent["kind"], { bg: keyof Colors; fg: keyof Colors }> = {
  wicket: { bg: "wicket", fg: "onWicket" },
  milestone: { bg: "soft", fg: "onSoft" },
  quiet: { bg: "muted", fg: "mutedText" },
};

function Event({ event: { mark, kind, text } }: { event: OverEvent }) {
  const colors = useColors();
  const large = useTextScale();
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <View style={{ marginTop: 8 * (large - 1), minWidth: 26, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors[MARK[kind].bg] }}>
        <T v="tiny" c={MARK[kind].fg} figures maxFontSizeMultiplier={1.1} style={{ fontSize: 11, lineHeight: 14 }}>{mark}</T>
      </View>
      <T v="tiny" figures style={{ flex: 1 }}>{text}</T>
    </View>
  );
}
