import { Download } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { getApp, OWN_VERSION, useNewestApp } from "@/data/newest-app";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { T } from "@/ui/text";
import { isNewer, isPutOff, newerSaid, putOff } from "./newer-app";

const KEY = "openscorer-newer-app-later";

/** Said on Home alone, where nobody is in the middle of a match or an auction. */
export function NewVersion() {
  const newest = useNewestApp();
  const [later, setLater] = useState(() => localStorage.getItem(KEY));
  if (!newest || !isNewer(newest.version, OWN_VERSION) || isPutOff(later, newest.version)) return null;
  const notNow = () => {
    const kept = putOff(newest.version);
    setLater(kept);
    localStorage.setItem(KEY, kept);
  };
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <T v="heading" accessibilityRole="header">A new version of OpenScorer</T>
      <T c="muted">{newerSaid(newest, OWN_VERSION)}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Button testID="get-new-version" icon={Download} label="Get it" onPress={() => getApp(newest)} />
        <Button testID="new-version-later" look="outline" label="Later" onPress={notNow} />
      </View>
    </Card>
  );
}
