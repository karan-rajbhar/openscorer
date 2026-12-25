import { View } from "react-native";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { keep } from "~/lib/legal/accepted";
import { useRulesAgain } from "~/lib/legal/accepting";
import { RULES } from "~/lib/legal/words";

/** The rules in short, once in three months. On Home alone, where nobody is in the middle of a match or an auction. */
export function RulesAgain({ uid }: { uid: string }) {
  if (!useRulesAgain(uid)) return null;
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <T v="heading" accessibilityRole="header">{RULES.title}</T>
      <T c="muted">{RULES.note}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Button testID="rules-read" look="soft" label={RULES.read} onPress={() => go("/terms")} />
        <Button testID="rules-ok" look="outline" label={RULES.ok} onPress={() => keep({ since: Date.now() })} />
      </View>
    </Card>
  );
}
