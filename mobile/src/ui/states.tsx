import type { LucideIcon } from "lucide-react-native";
import { CloudOff } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Animated, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Button } from "./button";
import { Card } from "./card";
import { whyFailed } from "./load-state";
import { T } from "./text";
import { radius, useColors } from "./theme";

export function Empty({ icon: Icon, title, note, action, onAction }: { icon: LucideIcon; title: string; note?: string; action?: string; onAction?: () => void }) {
  const colors = useColors();
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 36, paddingHorizontal: 24 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
        <Icon size={26} color={colors.onSoft} />
      </View>
      <T v="heading" center>{title}</T>
      {note ? <T c="muted" center>{note}</T> : null}
      {action && onAction ? <Button label={action} onPress={onAction} style={{ alignSelf: "center", marginTop: 4 }} /> : null}
    </View>
  );
}

/** Why it failed. Each time it tries again by itself there is no error for a moment: what was said stays. */
export function useWhy(error: unknown): string {
  const [last, setLast] = useState(error);
  if (error && error !== last) setLast(error);
  return whyFailed(error ?? last);
}

export function CouldNotLoad({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  return <Empty icon={CloudOff} title={`Could not load ${what}`} note={useWhy(error)} action="Try again" onAction={onRetry} />;
}

/** Where something is about to be: the same size, so nothing jumps. */
export function Bone({ height, width = "100%", round = radius.sm }: { height: number; width?: number | `${number}%`; round?: number }) {
  const colors = useColors();
  const still = useReducedMotion();
  const [glow] = useState(() => new Animated.Value(still ? 0.75 : 0.5));
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [glow, still]);
  return <Animated.View style={{ height, width, borderRadius: round, backgroundColor: colors.border, opacity: glow }} />;
}

export const MatchCardBone = () => (
  <Card style={{ padding: 16, gap: 14 }}>
    <Bone height={14} width="45%" />
    <Bone height={30} />
    <Bone height={30} />
    <Bone height={14} width="60%" />
  </Card>
);
