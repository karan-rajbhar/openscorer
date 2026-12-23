import { Host, Switch } from "@expo/ui/jetpack-compose";
import { useColors } from "./theme";

/** Material's own switch, in the app's colours. Without `onCheckedChange` it only shows: its row is what is tapped. */
export function Toggle({ on }: { on: boolean }) {
  const colors = useColors();
  return (
    // Material's size, said here: measured, the row would jump as it opens.
    <Host style={{ width: 52, height: 32 }}>
      <Switch
        value={on}
        colors={{
          checkedThumbColor: colors.onPrimary,
          checkedTrackColor: colors.primary,
          checkedBorderColor: colors.primary,
          uncheckedThumbColor: colors.mutedText,
          uncheckedTrackColor: colors.muted,
          uncheckedBorderColor: colors.mutedText,
        }}
      />
    </Host>
  );
}
