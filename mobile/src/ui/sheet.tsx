import { X } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconButton } from "./button";
import { T } from "./text";
import { felt } from "@/bridge/haptics";
import { useColors } from "./theme";
import { Toaster } from "./toaster";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  note?: string | null;
  children: ReactNode;
  /** Stays in reach under what scrolls: the button that does it. */
  footer?: ReactNode;
  /** Nearly the whole height (pickers with a search box). */
  tall?: boolean;
}

/**
 * True two frames after `open`: what changed with it is on screen first. The
 * last ball of an over changes the score and asks for the next bowler, and
 * drawing the sheet held up the score by a third of a second.
 */
function useAfterPaint(open: boolean): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    if (!open) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPainted(true));
    });
    return () => {
      cancelAnimationFrame(frame);
      setPainted(false);
    };
  }, [open]);
  return open && painted;
}

/** Pulled down past this, or thrown (px a second), a sheet closes. */
const CLOSE_PX = 90;
const CLOSE_SPEED = 900;
/** Longer than the phone takes to slide a sheet away. */
const GONE_MS = 450;

/** A sheet by its top: it comes down with the finger, and closes or goes back. */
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
      const down = !e.canceled && e.velocityY > -200 && (e.translationY > CLOSE_PX || (e.translationY > 20 && e.velocityY > CLOSE_SPEED));
      if (down) scheduleOnRN(close);
      // Closing, it goes on from here; one that has to be answered comes back.
      y.set(down ? withDelay(GONE_MS, withTiming(0, { duration: 180 })) : withTiming(0, { duration: 180 }));
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return { hands, style };
}

/** Comes up from the bottom, where the thumb is. Back, a tap beside it or a pull down closes it. */
export function Sheet({ open, onClose, title, note, children, footer, tall = false }: SheetProps) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const visible = useAfterPaint(open);
  const pull = usePullDown(onClose);
  return (
    <Modal visible={visible} onRequestClose={onClose} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent>
      {/* A window of its own: fingers are followed there too. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end", paddingTop: inset.top + 12 }}>
          <Pressable accessible={false} importantForAccessibility="no" onPress={() => felt("tap", onClose)} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.scrim }} />
          <Animated.View
            accessibilityViewIsModal
            style={[{ flexGrow: tall ? 1 : 0, flexShrink: 1, width: "100%", maxWidth: 640, alignSelf: "center", backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" }, pull.style]}
          >
            <GestureDetector gesture={pull.hands}>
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
            </GestureDetector>
            <ScrollView
              style={{ flexShrink: 1, flexGrow: tall ? 1 : 0 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: footer ? 16 : inset.bottom + 20, gap: 14 }}
            >
              {children}
            </ScrollView>
            {footer ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(inset.bottom, 12) + 4, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: 8 }}>
                {footer}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
        <Toaster />
      </GestureHandlerRootView>
    </Modal>
  );
}
