import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useColors } from "@/ui/theme";
import { deliveryLabelKind } from "~/lib/cricket";

/** Whoever asked their phone for less motion gets none of this. */
const calm = { reduceMotion: ReduceMotion.System } as const;

/** The score swells a little when it changes: seen from the corner of an eye. */
export function Swell({ on, children }: { on: string; children: ReactNode }) {
  const scale = useSharedValue(1);
  const last = useRef(on);
  useEffect(() => {
    if (last.current === on) return;
    last.current = on;
    scale.set(withSequence(calm.reduceMotion, withTiming(1.04, { duration: 70, ...calm }), withTiming(1, { duration: 190, ...calm })));
  }, [on, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={[{ transformOrigin: "left bottom" }, style]}>{children}</Animated.View>;
}

/** The board takes the colour of a four, a six or a wicket for a moment. */
export function Wash({ runs, wickets, balls }: { runs: number; wickets: number; balls: readonly string[] }) {
  const colors = useColors();
  const label = balls.at(-1);
  const kind = label ? deliveryLabelKind(label) : null;
  const color = kind === "four" ? colors.four : kind === "six" ? colors.six : kind === "wicket" ? colors.wicket : null;
  const opacity = useSharedValue(0);
  const last = useRef({ runs, wickets });
  useEffect(() => {
    // Forwards only: a ball taken back is not celebrated again.
    const more = runs > last.current.runs || wickets > last.current.wickets;
    last.current = { runs, wickets };
    if (more && color) opacity.set(withSequence(calm.reduceMotion, withTiming(0.26, { duration: 60, ...calm }), withTiming(0, { duration: 620, ...calm })));
  }, [runs, wickets, color, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color ?? "transparent" }, style]} />;
}
