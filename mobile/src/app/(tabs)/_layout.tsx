import { useSegments } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { play } from "@/bridge/haptics";
import { font, useColors } from "@/ui/theme";

/**
 * The pages leave room for the clock and the tab bar themselves. An iPhone
 * would add it once more; on Android this also keeps pages above the bar, so
 * it stays on there.
 */
const OWN_ROOM = Platform.OS === "ios";

/** The phone's tab bar says nothing to the hand itself. */
function useTabFeel() {
  const [group, tab = "index"] = useSegments() as string[];
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (group !== "(tabs)") return;
    if (last.current !== null && last.current !== tab) play("tick");
    last.current = tab;
  }, [group, tab]);
}

/** The phone's own tab bar, with the website's five places. */
export default function TabsLayout() {
  const colors = useColors();
  useTabFeel();
  return (
    <NativeTabs
      tintColor={colors.link}
      backgroundColor={colors.card}
      indicatorColor={colors.soft}
      labelStyle={{ default: { fontFamily: font.semibold, color: colors.mutedText }, selected: { fontFamily: font.bold, color: colors.link } }}
      iconColor={{ default: colors.mutedText, selected: colors.link }}
      labelVisibilityMode="labeled"
      minimizeBehavior="onScrollDown"
    >
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets={OWN_ROOM}>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="matches" disableAutomaticContentInsets={OWN_ROOM}>
        <NativeTabs.Trigger.Icon sf={{ default: "figure.cricket", selected: "figure.cricket" }} md="sports_cricket" />
        <NativeTabs.Trigger.Label>Matches</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="clubs" disableAutomaticContentInsets={OWN_ROOM}>
        <NativeTabs.Trigger.Icon sf={{ default: "shield", selected: "shield.fill" }} md="shield" />
        <NativeTabs.Trigger.Label>Clubs</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tournaments" disableAutomaticContentInsets={OWN_ROOM}>
        <NativeTabs.Trigger.Icon sf={{ default: "trophy", selected: "trophy.fill" }} md="emoji_events" />
        <NativeTabs.Trigger.Label>Tournaments</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more" disableAutomaticContentInsets={OWN_ROOM}>
        <NativeTabs.Trigger.Icon sf={{ default: "ellipsis.circle", selected: "ellipsis.circle.fill" }} md="more_horiz" />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
