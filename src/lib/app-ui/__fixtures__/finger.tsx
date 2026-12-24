import { act } from "@testing-library/react";
import { useRef, useState, type ReactNode, type Ref } from "react";
import { vi } from "vitest";

/**
 * A finger along a page of the app: `Swipe` itself, over stand-ins for what
 * follows a finger on a phone. For a test in node's environment; brought in
 * before the page is.
 */

interface Hands {
  enabled: boolean;
  activeOffsetX?: [number, number];
  onBegin: (e: { absoluteX: number }) => void;
  onUpdate: (e: { translationX: number }) => void;
  onDeactivate: (e: { translationX: number; velocityX: number; canceled: boolean }) => void;
}
/** Those of the page drawn last. */
let hands: Hands | undefined;

const APP = "../../../../mobile";
const Plain = ({ children }: { children?: ReactNode }) => children;
const nothing = () => undefined;
/** What a phone moves by itself is there at once here. */
const there = (to: unknown) => to;

vi.doMock(`${APP}/node_modules/react-native-gesture-handler`, () => ({
  GestureDetector: Plain,
  GestureHandlerRootView: Plain,
  // One that follows a finger to the side: a sheet follows one down as well.
  usePanGesture: (of: Hands) => { if (of.activeOffsetX) hands = of; return of; },
  useNativeGesture: there,
  useSimultaneousGestures: nothing,
}));
vi.doMock(`${APP}/node_modules/react-native-reanimated`, () => ({
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div>, ScrollView: ({ children, ref }: { children?: ReactNode; ref?: Ref<HTMLDivElement> }) => <div ref={ref} data-testid="scrolls">{children}</div> },
  useSharedValue: (first: unknown) => useState(() => { let now = first; return { get: () => now, set: (to: unknown) => { now = to; } }; })[0],
  useAnimatedRef: () => useRef(null),
  useAnimatedStyle: (style: () => object) => style(),
  useAnimatedScrollHandler: nothing,
  useReducedMotion: () => false,
  scrollTo: nothing,
  withSpring: there,
  withTiming: there,
  withDelay: (_ms: number, to: unknown) => to,
  withSequence: (...all: unknown[]) => all.at(-1),
}));
vi.doMock(`${APP}/node_modules/react-native-worklets`, () => ({ scheduleOnRN: (run: (...of: unknown[]) => void, ...of: unknown[]) => run(...of) }));
vi.doMock("@/ui/swipe", () => vi.importActual(`${APP}/src/ui/swipe`));

/** Slowly along the page by so much: to the left (below 0) for the next one. `from`: how far from the left of the screen it came down. */
export function finger(by: number, from = 180) {
  if (!hands?.enabled) return;
  const { onBegin, onUpdate, onDeactivate } = hands;
  act(() => {
    onBegin({ absoluteX: from });
    onUpdate({ translationX: by });
    onDeactivate({ translationX: by, velocityX: 0, canceled: false });
  });
}
