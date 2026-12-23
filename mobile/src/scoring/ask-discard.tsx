import { View } from "react-native";
import { Button } from "@/ui/button";
import { T } from "@/ui/text";

/** Asked in the place that was tapped: a ball let go is gone for good. */
export function AskDiscard({ id, what, more, onKeep, onDiscard }: { id: string; what: string; more?: string | null; onKeep: () => void; onDiscard: () => void }) {
  return (
    <View style={{ gap: 12 }}>
      <View accessible accessibilityLiveRegion="polite">
        <T v="strong">{`Discard "${what}"?`}</T>
        <T v="small" c="muted">{["It will not be on the scorecard, and cannot be brought back.", more].filter(Boolean).join(" ")}</T>
      </View>
      {/* On the left, away from the "Discard" just tapped: a double tap must not answer this. */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button testID={`keep-${id}`} size="sm" look="outline" label="Keep" onPress={onKeep} />
        <Button testID={`discard-${id}`} size="sm" look="danger" label="Discard" onPress={onDiscard} />
      </View>
    </View>
  );
}
