import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useKeptFresh, useOpened } from "@/data/in-front";
import { Button, IconButton } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { getOnboardingProgress } from "~/app/dashboard/actions";
import { getStartedKey, nextStep } from "~/app/dashboard/onboarding";
import type { Who } from "~/lib/listed-match";
import { stepsOver } from "./home-parts";

/** Back from having done one, the next is asked for. */
const SOON_MS = 5_000;

/**
 * What somebody new does first, one thing at a time, until they have a match
 * or put this away. Kept on the phone, as the site does, so that the server is
 * not asked for ever.
 */
export function FirstSteps({ who }: { who: Who }) {
  const colors = useColors();
  const opened = useOpened();
  const key = getStartedKey(who.id);
  const teams = who.teamIds.join(" ");
  const [away, setAway] = useState(() => stepsOver(localStorage.getItem(key), teams));
  const steps = useQuery({
    queryKey: ["first-steps", who.id],
    queryFn: async () => {
      const progress = await getOnboardingProgress();
      const next = nextStep(progress);
      // No answer: they play in others' teams, or the server did not know them just now.
      if (!next && (progress || teams)) localStorage.setItem(key, progress ? "done" : teams);
      return next;
    },
    enabled: opened && !away,
    refetchOnWindowFocus: false,
  });
  const step = steps.data;
  // Nothing left to ask once they are through.
  useKeptFresh(step ? [[steps, SOON_MS]] : []);
  if (away || !step) return null;
  const { before, of } = step;
  return (
    <Card style={{ padding: 16, paddingTop: 8, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginRight: -10 }}>
        <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>Your team and first match</T>
        <IconButton icon={X} label="Put the first steps away" onPress={() => { localStorage.setItem(key, "dismissed"); setAway(true); }} />
      </View>
      <View accessible accessibilityLabel={`${before} of ${of} done`} style={{ flexDirection: "row", gap: 4 }}>
        {Array.from({ length: of }, (_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < before ? colors.brand : colors.border }} />)}
      </View>
      <T c="muted">{step.description}</T>
      <Button testID="first-step" look="soft" label={step.label} onPress={() => go(step.href!)} />
    </Card>
  );
}
