import { useIsFocused } from "expo-router";
import { X } from "lucide-react-native";
import { createContext, memo, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, useNativeGesture, usePanGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import Animated, { scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconButton } from "./button";
import { AWAY, BELOW, closes, DOWN_MS, follow, leaning, REST } from "./pull-down";
import { T } from "./text";
import { felt } from "@/bridge/haptics";
import { BackFinger } from "@/links/back-preview";
import { useColors } from "./theme";
import { ToTop } from "./to-top";
import { Toaster } from "./toaster";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** The phone's own Back, in a step of the sheet that has one before it: goes there, and the sheet stays. */
  onBack?: () => void;
  title: string;
  note?: string | null;
  children: ReactNode;
  /** Stays in reach under what scrolls: the button that does it. */
  footer?: ReactNode;
  /** Nearly the whole height (pickers with a search box). */
  tall?: boolean;
  /** Pulled down by its top only: what is in it is moved with a finger itself. */
  byTop?: boolean;
  /** Also over a page that lies before its own: what is asked there holds that one back too. */
  overAll?: boolean;
}

/** Whether the window of a sheet is up: soon after `open`, and `downMs` longer. */
function useWindow(open: boolean, downMs: number): boolean {
  const [there, setThere] = useState(false);
  useEffect(() => follow(open, there, setThere, downMs), [open, there, downMs]);
  return there;
}

/** What a sheet is of: its name and the way out, what scrolls, and what stays under it. */
function Head({ title, note, onClose }: Pick<SheetProps, "title" | "note" | "onClose">) {
  const colors = useColors();
  return (
    <View collapsable={false}>
      <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: colors.input, marginTop: 8 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 20, paddingRight: 8, paddingTop: 4, paddingBottom: 8 }}>
        <View style={{ flex: 1 }}>
          <T v="heading" accessibilityRole="header">{title}</T>
          {note ? <T v="small" c="muted">{note}</T> : null}
        </View>
        <IconButton icon={X} label="Close" onPress={onClose} />
      </View>
    </View>
  );
}

function Foot({ children, room }: { children: ReactNode; room: number }) {
  const colors = useColors();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(room, 12) + 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: 8 }}>
      {children}
    </View>
  );
}

const card = (tall: boolean, color: string) =>
  ({ flexGrow: tall ? 1 : 0, flexShrink: 1, width: "100%", maxWidth: 640, alignSelf: "center", backgroundColor: color, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" }) as const;

const inside = (footer: ReactNode, room: number) =>
  ({ flexGrow: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: footer ? 16 : room + 20, gap: 14 }) as const;

/** Longer than an iPhone takes to slide a sheet away. */
const GONE_MS = 450;

/** Another step in the same sheet is read from its top. So is what a finger opens in it: this is its way there. */
function useFromTop(list: RefObject<{ scrollTo: (to: { y: number; animated: boolean }) => void } | null>, open: boolean, title: string) {
  useEffect(() => {
    if (open) list.current?.scrollTo({ y: 0, animated: false });
  }, [list, open, title]);
  return () => list.current?.scrollTo({ y: 0, animated: false });
}

/** An iPhone's sheet by its top: it comes down with the finger, and closes or goes back. */
function usePullDown(onClose: () => void) {
  const y = useSharedValue(0);
  const close = () => felt("tap", onClose);
  const hands = usePanGesture({
    maxPointers: 1,
    activeOffsetY: [-6, 6],
    onUpdate: (e) => {
      "worklet";
      y.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      "worklet";
      const down = !e.canceled && closes(e.translationY, e.velocityY, Infinity);
      if (down) scheduleOnRN(close);
      // Closing, it goes on from here; one that has to be answered comes back.
      y.set(down ? withDelay(GONE_MS, withTiming(0, { duration: 180 })) : withTiming(0, { duration: 180 }));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return { hands, style };
}

/** On an iPhone the window slides, and all of the sheet with it. */
function PhoneSheet({ open, onClose, title, note, children, footer, tall = false }: SheetProps) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const there = useWindow(open, 0);
  const pull = usePullDown(onClose);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const toTop = useFromTop(list, open, title);
  return (
    <Modal visible={open && there} onRequestClose={onClose} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent>
      {/* A window of its own: fingers are followed there too. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* A second tap that came before the sheet was told to go chooses nothing (`Drawer`). */}
        <KeyboardAvoidingView behavior="padding" onStartShouldSetResponderCapture={() => !open} style={{ flex: 1, justifyContent: "flex-end", paddingTop: inset.top + 12 }}>
          <Pressable accessible={false} importantForAccessibility="no" onPress={() => felt("tap", onClose)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
          <Animated.View accessibilityViewIsModal style={[card(tall, colors.background), pull.style]}>
            <GestureDetector gesture={pull.hands}>
              <Head title={title} note={note} onClose={onClose} />
            </GestureDetector>
            <ScrollView ref={list} style={{ flexShrink: 1, flexGrow: tall ? 1 : 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={inside(footer, inset.bottom)}>
              <ToTop value={toTop}>{children}</ToTop>
            </ScrollView>
            {footer ? <Foot room={inset.bottom}>{footer}</Foot> : null}
          </Animated.View>
        </KeyboardAvoidingView>
        <Toaster />
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * On Android the window stands still and the sheet moves in it, so that the
 * page behind darkens by itself and a finger can take the sheet at any time.
 *
 * The window follows `open` alone, by a clock (`follow`): no animation that
 * is cut short can leave it up, where it would eat every tap.
 */
function AndroidSheet({ open, onClose, onBack, ...shown }: SheetProps) {
  const still = useReducedMotion();
  const there = useWindow(open, still ? 0 : DOWN_MS);
  // Mounted open, it is taken away the moment it closes, with no time to go
  // down: then the window fades. So it does for who asked for less motion.
  const [fades] = useState(open || still);
  const [asked, setAsked] = useState(0);
  const asking = useRef(false);
  useEffect(() => {
    asking.current = false;
  }, [asked]);
  const close = () => {
    if (!open || asking.current) return;
    asking.current = true;
    setAsked((n) => n + 1);
    onClose();
  };
  return (
    <Modal visible={there} onRequestClose={(open && onBack) || close} transparent animationType={fades ? "fade" : "none"} statusBarTranslucent navigationBarTranslucent>
      <Drawer {...shown} open={open} onClose={close} onBack={onBack} asked={asked} still={still} />
    </Modal>
  );
}

/** On its way down a sheet stays as it was last: many a title, and the height of one, changes as it closes. */
const WhileOpen = memo(
  function WhileOpen({ children }: { open: boolean; children: ReactNode }) {
    return children;
  },
  (_, now) => !now.open,
);

/**
 * The keyboard covers the navigation bar: no room for that is needed above it.
 * One that was up for the page goes as the sheet comes, and does not count.
 */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const heard = [Keyboard.addListener("keyboardDidShow", () => setUp(true)), Keyboard.addListener("keyboardDidHide", () => setUp(false))];
    return () => heard.forEach((h) => h.remove());
  }, []);
  return up;
}

/** A tap that slips by less than this is still a tap. */
const SLIP_PX = 14;

function Drawer({ open, onClose, onBack, asked, still, title, note, children, footer, tall = false, byTop = false }: SheetProps & { asked: number; still: boolean }) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const { height: screen } = useWindowDimensions();
  const typing = useKeyboardUp();
  const room = typing ? 0 : inset.bottom;

  /** How far down it is: 0 is open, 1 its whole height. */
  const down = useSharedValue(still ? 0 : 1);
  const height = useSharedValue(screen);
  /** A finger has the sheet, not the list in it. */
  const held = useSharedValue(false);
  const list = useAnimatedRef<Animated.ScrollView>();
  const scrolled = useSharedValue(0);
  const fromTop = useSharedValue(false);
  const toTop = useFromTop(list, open, title);

  useEffect(() => {
    // `asked` and still open: this one has to be answered, and comes back.
    if (open || !still) down.set(withSpring(open ? 0 : BELOW, open ? REST : AWAY));
  }, [open, asked, still, down]);

  // Opened again before it was down, what is in it starts anew as well.
  const [turn, setTurn] = useState({ open, n: 0 });
  if (turn.open !== open) setTurn({ open, n: turn.n + (open ? 1 : 0) });

  const shut = () => felt("tap", onClose);
  const pull = (by: number) => {
    "worklet";
    held.set(true);
    down.set(Math.max(0, down.get() + by / height.get()));
  };
  const letGo = (e: { canceled: boolean; velocityY: number }) => {
    "worklet";
    if (!held.get()) return;
    held.set(false);
    if (down.get() === 0) return;
    const velocity = e.velocityY / height.get();
    if (e.canceled || !closes(down.get() * height.get(), e.velocityY, height.get())) {
      down.set(withSpring(0, { ...REST, velocity }));
      return;
    }
    scheduleOnRN(shut);
    if (!still) down.set(withSpring(BELOW, { ...AWAY, velocity }));
  };
  const top = usePanGesture({
    maxPointers: 1,
    activeOffsetY: [-6, 6],
    onUpdate: (e) => {
      "worklet";
      pull(e.changeY);
    },
    onDeactivate: letGo,
  });
  const body = usePanGesture({
    // While they type, a finger here is on its way to a word or a name.
    enabled: !byTop && !typing,
    maxPointers: 1,
    activeOffsetY: SLIP_PX,
    failOffsetX: [-SLIP_PX, SLIP_PX],
    onBegin: () => {
      "worklet";
      // Who scrolls back to the top in one go wants the top, not to close it.
      fromTop.set(scrolled.get() <= 0);
    },
    onUpdate: (e) => {
      "worklet";
      // Pushed up again, the sheet goes back first, and then the list scrolls.
      if ((held.get() && down.get() > 0) || (e.changeY > 0 && fromTop.get() && scrolled.get() <= 0)) pull(e.changeY);
    },
    onDeactivate: letGo,
  });
  // Both follow one finger, as gesture-handler's own list does.
  const scrolls = useNativeGesture({ enabled: !byTop, disallowInterruption: true, shouldCancelWhenOutside: false });
  const both = useSimultaneousGestures(body, scrolls);
  const onScroll = useAnimatedScrollHandler((e) => {
    const { y } = e.contentOffset;
    if (y > 0 && held.get() && down.get() > 0) scrollTo(list, 0, 0, false);
    else scrolled.set(y);
  });

  // A finger that goes back takes the sheet along a little; it closes, or comes back.
  const leans = ({ nativeEvent: { progress } }: { nativeEvent: { progress: number } }) => {
    if (open && !still) down.set(leaning(progress));
  };
  const stands = () => {
    if (open && !still) down.set(withSpring(0, REST));
  };

  const back = () => {
    if (!open || !onBack) return onClose();
    stands();
    onBack();
  };

  const dark = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, 1 - down.get())) }));
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: `${down.get() * 100}%` }] }));
  return (
    // A window of its own: fingers are followed there too.
    <GestureHandlerRootView style={{ flex: 1 }}>
      {BackFinger && <BackFinger onBackProgress={leans} onBackCancel={stands} onBack={back} />}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, dark]} />
      {/*
        On its way down a second tap chooses nothing. (Android's root view above does not know `pointerEvents`.)
        A slow phone hands on one that came before the sheet was told: a batter was out twice. It is refused here.
      */}
      <KeyboardAvoidingView behavior="height" pointerEvents={open ? "auto" : "none"} onStartShouldSetResponderCapture={() => !open} style={{ flex: 1, justifyContent: "flex-end", paddingTop: inset.top + 12 }}>
        <Pressable accessible={false} importantForAccessibility="no" onPress={shut} style={StyleSheet.absoluteFill} />
        <WhileOpen open={open}>
          <Animated.View accessibilityViewIsModal onLayout={(e) => height.set(e.nativeEvent.layout.height)} style={[card(tall, colors.background), place]}>
            <GestureDetector gesture={top}>
              <Head title={title} note={note} onClose={onClose} />
            </GestureDetector>
            <GestureDetector gesture={both}>
              <Animated.ScrollView
                ref={list}
                onScroll={onScroll}
                overScrollMode={byTop ? "auto" : "never"}
                style={{ flexShrink: 1, flexGrow: tall ? 1 : 0 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={inside(footer, room)}
              >
                <ToTop key={turn.n} value={toTop}>{children}</ToTop>
              </Animated.ScrollView>
            </GestureDetector>
            {footer ? <Foot room={room}>{footer}</Foot> : null}
          </Animated.View>
        </WhileOpen>
      </KeyboardAvoidingView>
      <Toaster />
    </GestureHandlerRootView>
  );
}

const OnThisPhone = Platform.OS === "android" ? AndroidSheet : PhoneSheet;

const Up = createContext(true);
/** Whether the sheet this is in is up. On its way down it is not, though all of it is still there: an iPhone opens nothing on one that goes. */
export const useSheetUp = () => useContext(Up);

/**
 * Comes up from the bottom, where the thumb is. Back (`onBack`), a tap beside
 * it or a pull down closes it. It belongs to its page: when a link from another app
 * puts one before that, it goes, and is there again when that one is closed.
 */
export function Sheet({ open, overAll = false, ...sheet }: SheetProps) {
  const inFront = useIsFocused();
  const up = open && (inFront || overAll);
  return <Up value={up}><OnThisPhone {...sheet} open={up} /></Up>;
}
