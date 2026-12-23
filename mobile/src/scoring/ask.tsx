import { View } from "react-native";
import { Button } from "@/ui/button";
import { T } from "@/ui/text";

interface AskProps {
  /** Of its buttons: `keep-unsaved`, `discard-unsaved`. */
  id: string;
  title: string;
  /** What is lost by it. */
  note: string;
  yes: string;
  busy?: boolean;
  onKeep: () => void;
  onYes: () => void;
}

/** Asked in the place that was tapped, before something is gone for good. */
export function Ask({ id, title, note, yes, busy, onKeep, onYes }: AskProps) {
  return (
    <View style={{ gap: 12 }}>
      <View accessible accessibilityLiveRegion="polite">
        <T v="strong">{title}</T>
        <T v="small" c="muted">{note}</T>
      </View>
      {/* On the left, away from the button just tapped: a double tap must not answer this. */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button testID={`keep-${id}`} size="sm" look="outline" label="Keep" disabled={busy} onPress={onKeep} />
        <Button testID={`${yes.toLowerCase()}-${id}`} size="sm" look="danger" label={yes} busy={busy} onPress={onYes} />
      </View>
    </View>
  );
}

/** A ball let go is gone for good. */
export const AskDiscard = ({ what, more, ...rest }: Pick<AskProps, "id" | "onKeep" | "onYes"> & { what: string; more?: string | null }) => (
  <Ask {...rest} title={`Discard "${what}"?`} note={["It will not be on the scorecard, and cannot be brought back.", more].filter(Boolean).join(" ")} yes="Discard" />
);
