import { CircleAlert, CircleCheck, Info, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeInUp, FadeOutUp, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { toast, useToasts, type Toast, type ToastKind } from "@/bridge/toast";
import { Press } from "./press";
import { putAway, REST } from "./pull-down";
import { T } from "./text";
import { radius, useColors, type Colors } from "./theme";

const LOOK: Record<ToastKind, { icon: LucideIcon; color: keyof Colors }> = {
  plain: { icon: Info, color: "onSoft" },
  info: { icon: Info, color: "onSoft" },
  loading: { icon: Info, color: "onSoft" },
  success: { icon: CircleCheck, color: "success" },
  warning: { icon: CircleAlert, color: "warning" },
  error: { icon: CircleAlert, color: "danger" },
};

/** Short messages at the top, clear of the scoring keys. A tap puts one away, and so does a finger that pushes it up or aside. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const inset = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: inset.top + 8, left: 12, right: 12, gap: 8, alignItems: "center" }}>
      {toasts.map((t) => <OneToast key={t.id} toast={t} />)}
    </View>
  );
}

/** Long enough to be seen leaving. */
const LEAVE_MS = 140;

/** A message follows the finger, up or to a side, and goes or comes back. */
function usePush(away: () => void) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const hands = usePanGesture({
    maxPointers: 1,
    activeOffsetX: [-12, 12],
    activeOffsetY: -8,
    failOffsetY: 12,
    onUpdate: (e) => {
      "worklet";
      x.set(e.translationX);
      y.set(Math.min(0, e.translationY));
    },
    onDeactivate: (e) => {
      "worklet";
      const to = e.canceled ? null : putAway(e.translationX, e.translationY, e.velocityX, e.velocityY);
      if (to === null) {
        x.set(withSpring(0, { ...REST, velocity: e.velocityX }));
        y.set(withSpring(0, { ...REST, velocity: e.velocityY }));
        return;
      }
      const gone = (done?: boolean) => {
        "worklet";
        if (done) scheduleOnRN(away);
      };
      if (to === "up") y.set(withTiming(-200, { duration: LEAVE_MS }, gone));
      else x.set(withTiming(to === "left" ? -width : width, { duration: LEAVE_MS }, gone));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  return { hands, style };
}

function OneToast({ toast: t }: { toast: Toast }) {
  const colors = useColors();
  const { icon: Icon, color } = LOOK[t.kind];
  const push = usePush(() => toast.dismiss(t.id));
  useEffect(() => {
    if (t.until === null) return;
    const timer = setTimeout(() => toast.dismiss(t.id), Math.max(0, t.until - Date.now()));
    return () => clearTimeout(timer);
  }, [t.id, t.until]);
  return (
    <Animated.View entering={FadeInUp.duration(180)} exiting={FadeOutUp.duration(150)} style={{ width: "100%", maxWidth: 480 }}>
      <GestureDetector gesture={push.hands}>
        <Animated.View style={push.style}>
          <Press
            onPress={() => toast.dismiss(t.id)}
            accessibilityRole="alert"
            accessibilityLabel={[t.message, t.description].filter(Boolean).join(". ")}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, boxShadow: "0 10px 30px -8px hsla(236, 45%, 20%, 0.35)" }}
          >
            <Icon size={20} color={colors[color]} />
            <View style={{ flex: 1 }}>
              <T v="label">{t.message}</T>
              {t.description ? <T v="small" c="muted">{t.description}</T> : null}
            </View>
            {t.action ? (
              <Press onPress={() => { t.action?.onClick(); toast.dismiss(t.id); }} hitSlop={8} style={{ borderRadius: radius.full, backgroundColor: colors.soft, paddingHorizontal: 12, paddingVertical: 8 }}>
                <T v="label" c="onSoft">{t.action.label}</T>
              </Press>
            ) : null}
          </Press>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}
