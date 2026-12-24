import { View } from "react-native";
import { deliveryLabelKind, isLegalDeliveryLabel } from "~/lib/cricket";
import { Press } from "./press";
import { T } from "./text";
import { radius, useColors, type Colors } from "./theme";

export type BallKind = "dot" | "run" | "four" | "six" | "wicket" | "extra";

const LOOK: Record<BallKind, { bg: keyof Colors; fg: keyof Colors }> = {
  dot: { bg: "muted", fg: "mutedText" },
  run: { bg: "border", fg: "foreground" },
  four: { bg: "four", fg: "onFour" },
  six: { bg: "six", fg: "onSix" },
  wicket: { bg: "wicket", fg: "onWicket" },
  extra: { bg: "extra", fg: "onExtra" },
};

/** One delivery: 4 green, 6 violet, a wicket red, extras amber. */
export function Ball({ kind, label, size = 34 }: { kind: BallKind; label: string; size?: number }) {
  const colors = useColors();
  const { bg, fg } = LOOK[kind];
  const long = label.length > 2;
  return (
    <View
      style={{ minWidth: size, height: size, paddingHorizontal: long ? (size > 30 ? 8 : 5) : 0, borderRadius: size / 2, backgroundColor: colors[bg], alignItems: "center", justifyContent: "center" }}
    >
      <T v="tiny" c={fg} figures maxFontSizeMultiplier={1.1} style={{ fontSize: size > 30 ? 14 : 12 }}>
        {label === "0" ? "•" : label}
      </T>
    </View>
  );
}

/** A label of the over strip ("4", "wd+1", "W") as its ball. */
export function LabelBall({ label, size }: { label: string; size?: number }) {
  const kind = deliveryLabelKind(label);
  return <Ball kind={kind === "event" ? "dot" : kind} label={label} size={size} />;
}

/** The balls of an over, and rings for those still to come: as many as there is room for beside them. `onBall`: one was tapped. */
export function OverStrip({ balls, perOver = 6, title = "This over", onBall }: { balls: readonly string[]; perOver?: number; title?: string; onBall?: (index: number) => void }) {
  const colors = useColors();
  const legal = balls.filter(isLegalDeliveryLabel).length;
  const left = Math.max(0, perOver - legal);
  return (
    <View accessible accessibilityLabel={balls.length ? `${title}: ${balls.join(", ")}` : "New over"} style={{ flexDirection: "row", gap: balls.length ? 7 : 0 }}>
      {/* Read out as one: the tools' "Correct a ball" is the way there without seeing them. */}
      <View importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", flexWrap: "wrap", flexShrink: 1, gap: 7 }}>
        {balls.map((b, i) =>
          onBall && deliveryLabelKind(b) !== "event" ? (
            <Press key={i} testID={`this-over-${i}`} hitSlop={{ top: 7, bottom: 7, left: 3, right: 3 }} onPress={() => onBall(i)} style={{ borderRadius: radius.full }}>
              <LabelBall label={b} />
            </Press>
          ) : <LabelBall key={i} label={b} />,
        )}
      </View>
      <View style={{ flex: 1, height: 34, flexDirection: "row", flexWrap: "wrap", gap: 7, overflow: "hidden" }}>
        {Array.from({ length: left }, (_, i) => (
          <View key={i} style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.input }} />
        ))}
      </View>
    </View>
  );
}
