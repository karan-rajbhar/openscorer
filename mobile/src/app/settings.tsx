import { router } from "expo-router";
import { Ban, BellRing, Check, Download, ExternalLink, FileText, Hand, LogOut, Mail, MonitorSmartphone, ShieldCheck, Smartphone, SunMoon, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Platform, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";
import { signOutEverywhere } from "@/data/account";
import { getApp, OWN_VERSION, useNewestApp } from "@/data/newest-app";
import { isNewer } from "@/home/newer-app";
import { writeToUs } from "@/legal/write-to-us";
import { openSitePage } from "@/links/site-page";
import { useLockScreenSwitch } from "@/live/use-lock-screen";
import { FeelSheet } from "@/feel/feel-sheet";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle, SwitchRow } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { setLook, useColors, useLook, type Look } from "@/ui/theme";
import { useAuth } from "~/lib/auth";
import { SUPPORT_EMAIL } from "~/lib/legal/text";
import { getTotalPendingCount } from "~/lib/offline-queue";
import { usePreferencesStore } from "~/lib/stores/usePreferencesStore";

/** Android takes a short pattern of ours for a touch too: both follow the switch in the phone's settings. */
const VIBRATES = Platform.OS === "android" ? "Balls and touches, if touch vibration is on in your phone's settings" : "Taps, swipes and every ball, felt in the hand";

const LOOKS: [Look, string][] = [["auto", "Same as the phone"], ["light", "Light"], ["dark", "Dark"]];

export default function Settings() {
  const colors = useColors();
  const { user, signOut } = useAuth();
  const look = useLook();
  const [looking, setLooking] = useState(false);
  const vibrate = usePreferencesStore((p) => p.hapticFeedback);
  const toggleVibrate = usePreferencesStore((p) => p.toggleHaptic);
  const lock = useLockScreenSwitch();
  const newest = useNewestApp();
  const newer = newest && isNewer(newest.version, OWN_VERSION) ? newest : null;
  const [trying, setTrying] = useState(false);
  const [asking, setAsking] = useState<null | "unsent" | "everywhere">(null);
  const unsent = asking === "unsent" ? getTotalPendingCount() : 0;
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
        <Row testID="look" icon={SunMoon} title="Look" note={LOOKS.find(([l]) => l === look)?.[1]} onPress={() => setLooking(true)} />
        <SwitchRow icon={Smartphone} title="Vibration" note={VIBRATES} on={vibrate} onToggle={toggleVibrate} />
        {vibrate ? <Row testID="try-feel" icon={Hand} title="Feel the difference" note="What a run, a four, a six and a wicket feel like" onPress={() => setTrying(true)} /> : null}
        <SwitchRow icon={BellRing} title="Score on the lock screen" note="Of the match you are scoring" on={lock.on} onToggle={lock.toggle} />
      </List>
      {user && (
        <>
          <SectionTitle title="Your account" />
          <T c="muted">{user.email}</T>
          <List>
            <Row icon={Ban} title="People you blocked" onPress={() => go("/blocked")} />
            <Row testID="sign-out" icon={LogOut} title="Sign out" onPress={() => (getTotalPendingCount() > 0 ? setAsking("unsent") : void leave(signOut))} />
            <Row icon={MonitorSmartphone} title="Sign out on every device" note="If a phone was lost or lent" onPress={() => setAsking("everywhere")} />
          </List>
        </>
      )}
      <SectionTitle title="About" />
      <List>
        {newer ? <Row testID="get-new-version" icon={Download} title={`Get version ${newer.version}`} note={`You have ${OWN_VERSION}`} onPress={() => getApp(newer)} /> : null}
        <Row icon={ShieldCheck} title="Privacy policy" onPress={() => go("/privacy")} />
        <Row icon={FileText} title="Terms" onPress={() => go("/terms")} />
        <Row icon={Mail} title="Write to us" note={SUPPORT_EMAIL} onPress={writeToUs} />
        <Row icon={ExternalLink} title="OpenScorer on the web" note={SITE_URL.replace(/^https?:\/\//, "")} onPress={() => void openSitePage(SITE_URL)} />
      </List>
      {/* Last and by itself: nobody comes past it on the way to something else. */}
      {user && (
        <View style={{ paddingTop: 16 }}>
          <List>
            <Row testID="delete-account" danger icon={Trash2} title="Delete your account" note="At once, and for good" onPress={() => go("/account/delete")} />
          </List>
        </View>
      )}
      <T v="small" c="muted" center>Version {OWN_VERSION}{newest?.version === OWN_VERSION ? ", the newest" : ""}</T>
      <Sheet open={looking} onClose={() => setLooking(false)} title="Look">
        <List>
          {LOOKS.map(([l, title]) => <Row key={l} testID={`look-${l}`} title={title} chosen={l === look} end={l === look ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => { setLook(l); setLooking(false); }} />)}
        </List>
      </Sheet>
      <FeelSheet open={trying} onClose={() => setTrying(false)} />
      <Sheet
        open={asking === "unsent"}
        onClose={() => setAsking(null)}
        title={unsent === 1 ? "1 ball has not been sent" : `${unsent} balls have not been sent`}
        note={`${unsent === 1 ? "It stays" : "They stay"} on this phone. Open the match with internet to send ${unsent === 1 ? "it" : "them"} before you sign out.`}
      >
        <Button wide label="Stay signed in" onPress={() => setAsking(null)} />
        <Button wide look="danger" label="Sign out anyway" onPress={() => { setAsking(null); void leave(signOut); }} />
      </Sheet>
      <Sheet
        open={asking === "everywhere"}
        onClose={() => setAsking(null)}
        title="Sign out on every device?"
        note={`Every phone and browser you are signed in on, this one too.${getTotalPendingCount() > 0 ? " This phone has balls that are not sent yet: open the match with internet first." : ""}`}
      >
        <Button wide look="danger" label="Sign out everywhere" onPress={() => { setAsking(null); void leave(async () => { await signOutEverywhere(); await signOut(); }); }} />
        <Button wide look="outline" label="Not now" onPress={() => setAsking(null)} />
      </Sheet>
    </Screen>
  );
}
