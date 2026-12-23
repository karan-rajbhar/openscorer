import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { triggerHaptic } from "~/lib/haptics";
import { followed, START_PX, turnedTo } from "./swipe-to";

const OUT_MS = 110;
const IN_MS = 210;
/** Down the page by this much first, and the finger is scrolling. */
const DOWN_PX = 10;

interface SwipeOf<V extends string> {
  items: readonly { value: V }[];
  value: V;
  onChange: (value: V) => void;
}

/**
 * A finger along the page opens the tab beside it, as in the phone's own
 * apps. The page follows the finger; a tab tapped slides in from its side
 * too. All of it on the phone's own thread: a ball being saved, or a long
 * scorecard being drawn, does not hold it up.
 */
export function useSwipe<V extends string>({ items, value, onChange }: SwipeOf<V>) {
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const x = useSharedValue(0);
  const at = items.findIndex((i) => i.value === value);
  const count = items.length;

  // The tab that has just been opened comes in from where it lies.
  const shown = useRef(value);
  useLayoutEffect(() => {
    const from = items.findIndex((i) => i.value === shown.current);
    if (shown.current === value) return;
    shown.current = value;
    const side = from < 0 || at < 0 || still ? 0 : Math.sign(at - from) * width * 0.7;
    x.set(withSequence(withTiming(side, { duration: 0 }), withTiming(0, { duration: side ? IN_MS : 0, easing: Easing.out(Easing.cubic) })));
  }, [value, at, items, still, width, x]);

  const open = (to: number) => {
    const next = items[to];
    if (next) onChange(next.value);
  };
  const hands = usePanGesture({
    enabled: count > 1 && at >= 0,
    maxPointers: 1,
    activeOffsetX: [-START_PX, START_PX],
    failOffsetY: [-DOWN_PX, DOWN_PX],
    onUpdate: (e) => {
      "worklet";
      if (!still) x.set(followed(at, count, e.translationX));
    },
    onDeactivate: (e) => {
      "worklet";
      const to = e.canceled ? null : turnedTo(at, count, e.translationX, e.velocityX / 1000, width);
      if (to === null) {
        x.set(withTiming(0, { duration: IN_MS, easing: Easing.out(Easing.cubic) }));
        return;
      }
      scheduleOnRN(triggerHaptic);
      if (still) {
        scheduleOnRN(open, to);
        return;
      }
      x.set(withTiming(at < to ? -width : width, { duration: OUT_MS }, (done) => {
        "worklet";
        if (!done) return;
        scheduleOnRN(open, to);
        // The tab that opens brings the page in; gone meanwhile, this does.
        x.set(withDelay(800, withTiming(0, { duration: IN_MS })));
      }));
    },
  });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return { hands, style };
}

/** The page under a row of tabs. */
export function Swipe<V extends string>({ children, style, ...of }: SwipeOf<V> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const swipe = useSwipe(of);
  const { height } = useWindowDimensions();
  return (
    <GestureDetector gesture={swipe.hands}>
      {/* A tab with little on it can be swiped under it too. */}
      <Animated.View style={[{ minHeight: height * 0.6 }, style, swipe.style]}>{children}</Animated.View>
    </GestureDetector>
  );
}
