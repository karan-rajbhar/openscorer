import { NativeTabs, type NativeTabsProps } from "expo-router/native-tabs";
import { Platform, useWindowDimensions } from "react-native";
import { play } from "@/bridge/haptics";
import { font, useColors } from "@/ui/theme";

/**
 * The pages leave room for the clock and the tab bar themselves. An iPhone
 * would add it once more; on Android this also keeps pages above the bar, so
 * it stays on there.
 */
const OWN_ROOM = Platform.OS === "ios";

/**
 * The phone's tab bar says nothing to the hand itself. Only a finger on it is
 * felt, and only when another tab opens: a link, back and a shortcut open tabs
 * too, and have their own feel or none.
 */
const FEEL: NativeTabsProps["screenListeners"] = ({ navigation }) => ({
  tabPress: () => { if (!navigation.isFocused()) play("tick"); },
});

/** The longest name, "Tournaments", is this many times as wide as its letters are high (Urbanist, bold, with the room Android puts between letters). */
const LONGEST = 6.55;

/** The phone's own tab bar, with the website's five places. */
export default function TabsLayout() {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  // On Android the names grow with the phone's text until none of them would
  // fit. An iPhone keeps them small, and shows one in large when it is held.
  const fits = Platform.OS === "android" ? { fontSize: Math.min(12, (width / 5 - 1) / LONGEST / fontScale) } : null;
  return (
    <NativeTabs
      screenListeners={FEEL}
      tintColor={colors.link}
      backgroundColor={colors.card}
      indicatorColor={colors.soft}
      labelStyle={{ default: { ...fits, fontFamily: font.semibold, color: colors.mutedText }, selected: { ...fits, fontFamily: font.bold, color: colors.link } }}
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
