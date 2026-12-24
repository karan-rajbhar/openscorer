import { View } from "react-native";
import { Button } from "@/ui/button";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { HELD, LET_GO, letGo } from "./remote-words";
import { useDesk } from "./use-desk";

/** For who scores: whoever holds the stream may have forgotten it, and nobody at the ground sees that it stands still. One read as the page opens, none for a ball. */
export function Held({ matchId }: { matchId: string }) {
  const colors = useColors();
  const { there, sending, tell } = useDesk(matchId);
  if (!there?.scene.hold) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.soft, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 10 }}>
      <T v="strong" style={{ flex: 1 }}>{HELD}</T>
      <Button testID="let-go" size="sm" label={LET_GO} busy={sending !== null} onPress={() => void tell(letGo, LET_GO)} />
    </View>
  );
}
