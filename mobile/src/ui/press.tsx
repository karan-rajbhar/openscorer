import { useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { felt } from "@/bridge/haptics";
import type { Feel } from "@/feel/patterns";
import { alpha, useColors } from "./theme";

interface PressProps extends Omit<PressableProps, "style" | "children" | "onPressOut"> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Shrinks a little under the finger (keys, buttons, cards). */
  shrink?: boolean;
  /** In the hand, when what it does has no feel of its own; null: none. */
  feel?: Feel | null;
  /** The colour of what is drawn on it, for the ripple: the text's, unless it is filled. */
  ink?: string;
  /**
   * Two taps at once are one: a busy phone hands on together all that waited,
   * before it draws a button grey. Not for a key of the score: there each counts.
   */
  once?: boolean;
}

const ANDROID = Platform.OS === "android";

/** For what lies in a page that scrolls: a finger that starts to scroll lights nothing up. A quick tap still counts, and shows. */
export const SCROLL_DELAY = 80;

/** Anything tapped answers at once, to the eye (a ripple on Android, a dip on iPhone) and to the hand. */
export function Press({ style, shrink = false, disabled, children, feel = "tap", ink, once = false, onPress, ...rest }: PressProps) {
  const colors = useColors();
  const still = useReducedMotion();
  const tapped = useRef(false);
  const tap = (e: GestureResponderEvent) => {
    if (once && tapped.current) return;
    tapped.current = true;
    // What the tap changes is drawn by then, and no tap comes in between.
    queueMicrotask(() => { tapped.current = false; });
    felt(feel, () => onPress?.(e));
  };
  const props: PressableProps = {
    accessibilityRole: "button",
    android_ripple: { color: alpha(ink ?? colors.foreground, 0.12), foreground: true },
    disabled,
    ...rest,
    onPress: onPress ? tap : undefined,
  };
  const look = [style, ANDROID && { overflow: "hidden" as const }];
  // Of its own, so that a long list of rows sets up no animations.
  if (shrink && !still) return <Shrinking {...props} style={look}>{children}</Shrinking>;
  const off = disabled && OFF;
  return (
    <Pressable {...props} style={ANDROID ? [look, off] : ({ pressed }) => [look, pressed && HELD, off]}>
      {children}
    </Pressable>
  );
}

const HELD = { opacity: 0.7 };
const OFF = { opacity: 0.45 };

const Springy = Animated.createAnimatedComponent(Pressable);
/** Even, without a bounce, and there in 150 ms (half as much again as `duration`). */
const SPRING = { duration: 100, dampingRatio: 1 };

function Shrinking({ style, disabled, children, onPressIn, ...rest }: Omit<PressableProps, "style" | "children"> & { style: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [held, setHeld] = useState(false);
  const scale = useSharedValue(1);
  const size = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const to = (down: boolean) => {
    scale.set(withSpring(down ? 0.97 : 1, SPRING));
    if (!ANDROID) setHeld(down);
  };
  return (
    <Springy {...rest} disabled={disabled} onPressIn={(e) => { onPressIn?.(e); to(true); }} onPressOut={() => to(false)} style={[style, held && HELD, disabled && OFF, size]}>
      {children}
    </Springy>
  );
}
