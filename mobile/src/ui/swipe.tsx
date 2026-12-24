import { useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import { Platform, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { triggerHaptic } from "~/lib/haptics";
import { REST } from "./pull-down";
import { followed, START_PX, turnedTo } from "./swipe-to";
import { ToTop } from "./to-top";

/** So near the side of an Android phone a finger means "back". */
const EDGE = Platform.OS === "android" ? 24 : 0;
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

  // The tab that has just been opened comes in from where it lies, as fast as
  // the finger that opened it.
  const shown = useRef(value);
  const speed = useRef(0);
  useLayoutEffect(() => {
    const from = items.findIndex((i) => i.value === shown.current);
    if (shown.current === value) return;
    shown.current = value;
    const side = from < 0 || at < 0 || still ? 0 : Math.sign(at - from) * width * 0.7;
    // Not as a sequence: a spring that follows in one starts without a speed.
    x.set(side);
    x.set(withSpring(0, { ...REST, velocity: speed.current }));
    speed.current = 0;
  }, [value, at, items, still, width, x]);

  const open = (to: number, velocity: number) => {
    const next = items[to];
    if (!next) return;
    speed.current = velocity;
    onChange(next.value);
  };
  const back = useSharedValue(false);
  const hands = usePanGesture({
    enabled: count > 1 && at >= 0,
    maxPointers: 1,
    activeOffsetX: [-START_PX, START_PX],
    failOffsetY: [-DOWN_PX, DOWN_PX],
    onBegin: (e) => {
      "worklet";
      back.set(e.absoluteX < EDGE || e.absoluteX > width - EDGE);
    },
    onUpdate: (e) => {
      "worklet";
      if (!still && !back.get()) x.set(followed(at, count, e.translationX));
    },
    onDeactivate: (e) => {
      "worklet";
      if (back.get()) return;
      const to = e.canceled ? null : turnedTo(at, count, e.translationX, e.velocityX / 1000, width);
      if (to === null) {
        x.set(withSpring(0, { ...REST, velocity: e.velocityX }));
        return;
      }
      scheduleOnRN(triggerHaptic);
      scheduleOnRN(open, to, e.velocityX);
      // On its way out while the next tab is drawn, which then brings the page
      // in; that tab gone meanwhile, this does.
      if (!still) x.set(withSequence(withSpring(at < to ? -width : width, { ...REST, velocity: e.velocityX }), withDelay(800, withSpring(0, REST))));
    },
  });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return { hands, style };
}

/** For one in a sheet: down to its foot, where a thumb is, but no higher than the sheet, which would grow or scroll for it. */
export const IN_SHEET = { minHeight: 0, flexGrow: 1, gap: 14 } as const;

/** The page under a row of tabs. */
export function Swipe<V extends string>({ children, style, onChange, ...of }: SwipeOf<V> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const toTop = useContext(ToTop);
  // Opened from far down, the next one starts at its top, under the name of what it is.
  const swipe = useSwipe({ ...of, onChange: (to) => { onChange(to); toTop(); } });
  const { height } = useWindowDimensions();
  return (
    <GestureDetector gesture={swipe.hands}>
      {/* A tab with little on it can be swiped under it too. */}
      <Animated.View style={[{ minHeight: height * 0.6 }, style, swipe.style]}>{children}</Animated.View>
    </GestureDetector>
  );
}
