import { useCallback, useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, View, type ScrollViewProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { play } from "@/bridge/haptics";
import { T } from "./text";
import { useColors } from "./theme";

/** Pulling down reads again; the wheel stays until it is done. */
export function usePull(refresh?: () => Promise<unknown>) {
  const colors = useColors();
  const [pulling, setPulling] = useState(false);
  const onRefresh = useCallback(async () => {
    play("pull");
    setPulling(true);
    try {
      await refresh?.();
      play("fresh");
    } finally { setPulling(false); }
  }, [refresh]);
  return refresh ? (
    <RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} progressBackgroundColor={colors.card} />
  ) : undefined;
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
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      refreshControl={usePull(refresh)}
      {...rest}
      contentContainerStyle={[
        { padding: 16, gap: 14, paddingTop: title ? inset.top + 12 : 16, paddingBottom: inset.bottom + 32, width: "100%", maxWidth: 720, alignSelf: "center" },
        contentContainerStyle,
      ]}
    >
      {title ? <ScreenTitle title={title} actions={actions} /> : null}
      {children}
    </ScrollView>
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
