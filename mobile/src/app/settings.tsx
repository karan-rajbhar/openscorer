import Constants from "expo-constants";
import { router } from "expo-router";
import { BellRing, ExternalLink, LogOut, MonitorSmartphone, Smartphone } from "lucide-react-native";
import { useState } from "react";
import { Linking } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";
import { signOutEverywhere } from "@/data/account";
import { useLockScreenSwitch } from "@/live/use-lock-screen";
import { Button } from "@/ui/button";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

export default function Settings() {
  const { user, signOut } = useAuth();
  const vibrate = usePreferencesStore((p) => p.hapticFeedback);
  const toggleVibrate = usePreferencesStore((p) => p.toggleHaptic);
  const lock = useLockScreenSwitch();
  const [asking, setAsking] = useState(false);
  const leave = async (work: () => Promise<unknown>) => {
    try {
      await work();
      router.dismissTo("/");
    } catch {
      toast.error("Signing out did not work. Check your connection and try again.");
    }
  };
  return (
    <Screen>
      <SectionTitle title="This phone" />
      <List>
        <SwitchRow icon={Smartphone} title="Vibrate on each ball" on={vibrate} onToggle={toggleVibrate} />
        <SwitchRow icon={BellRing} title="Score on the lock screen" note="Of the match you are scoring" on={lock.on} onToggle={lock.toggle} />
      </List>
      {user && (
        <>
          <SectionTitle title="Your account" />
          <T c="muted">{user.email}</T>
          <List>
            <Row testID="sign-out" icon={LogOut} title="Sign out" onPress={() => void leave(signOut)} />
            <Row icon={MonitorSmartphone} title="Sign out on every device" note="If a phone was lost or lent" onPress={() => setAsking(true)} />
          </List>
        </>
      )}
      <SectionTitle title="About" />
      <List>
        <Row icon={ExternalLink} title="OpenScorer on the web" note={SITE_URL.replace(/^https?:\/\//, "")} onPress={() => void Linking.openURL(SITE_URL)} />
      </List>
      <T v="small" c="muted" center>Version {Constants.expoConfig?.version}</T>
      <Sheet open={asking} onClose={() => setAsking(false)} title="Sign out on every device?" note="Every phone and browser you are signed in on, this one too.">
        <Button wide look="danger" label="Sign out everywhere" onPress={() => { setAsking(false); void leave(async () => { await signOutEverywhere(); await signOut(); }); }} />
        <Button wide look="outline" label="Not now" onPress={() => setAsking(false)} />
      </Sheet>
    </Screen>
  );
}
