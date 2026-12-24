import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Platform, RefreshControl, ScrollView, View, type ScrollViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { play } from "@/bridge/haptics";
import { toast } from "@/bridge/toast";
import { UnderKeyboard, useKeyboardRoom } from "./keyboard-room";
import { whyFailed } from "./load-state";
import { T } from "./text";
import { useColors } from "./theme";
import { ToTop } from "./to-top";

/** Pulling down reads again; the wheel stays until it is done. */
export function usePull(refresh?: () => Promise<unknown>) {
  const colors = useColors();
  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(async () => {
    play("pull");
    // Without a network a query waits for one, and the wheel would turn until then.
    if (!navigator.onLine) return void toast.error("Could not refresh", { description: whyFailed(null) });
    setPulling(true);
    try { await refresh?.(); } finally { setPulling(false); }
  }, [refresh]);
  return refresh ? (
    <RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} progressBackgroundColor={colors.card} />
  ) : undefined;
}

/**
 * What a tab's page leaves free at its edges. On Android its end is above the
 * tab bar already (`OWN_ROOM` in `(tabs)/_layout.tsx`), so nothing below.
 */
export function useTabInsets() {
  const inset = useSafeAreaInsets();
  return Platform.OS === "android" ? { ...inset, bottom: 0 } : inset;
}

interface ScreenProps extends ScrollViewProps {
  children: ReactNode;
  refresh?: () => Promise<unknown>;
  /** A tab's own title (pages opened from one have the phone's header). */
  title?: string;
  actions?: ReactNode;
}

export function Screen({ children, refresh, title, actions, contentContainerStyle, ...rest }: ScreenProps) {
  const colors = useColors();
  const inset = useSafeAreaInsets();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const keyboard = useKeyboardRoom(page);
  return (
    <UnderKeyboard value={keyboard}>
      <ScrollView
        ref={page}
        style={{ flex: 1, backgroundColor: colors.background }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        refreshControl={usePull(refresh)}
        {...rest}
        contentContainerStyle={[
          { padding: 16, gap: 14, paddingTop: title ? inset.top + 12 : 16, paddingBottom: Math.max(inset.bottom, keyboard.room) + 32, width: "100%", maxWidth: 720, alignSelf: "center" },
          contentContainerStyle,
          // Whatever the page asks for: a field above a `Dock` could not be scrolled out from under the keyboard.
          keyboard.room > 0 && { paddingBottom: keyboard.room + 32 },
        ]}
      >
        {title ? <ScreenTitle title={title} actions={actions} /> : null}
        <ToTop value={() => page.current?.scrollTo({ y: 0, animated: false })}>{children}</ToTop>
      </ScrollView>
    </UnderKeyboard>
  );
}

export function ScreenTitle({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
      <T v="title" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
      {actions ? <View style={{ flexDirection: "row", gap: 8 }}>{actions}</View> : null}
    </View>
  );
}
