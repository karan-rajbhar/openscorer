import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useColors, useIsDark } from "./theme";

export interface PickerWindowProps {
  mode: "date" | "time";
  at: Date;
  /** The first day that may be chosen. */
  first?: Date;
  onPick: (value: Date) => void;
  onClose: () => void;
}

/** An iPhone's calendar or wheels, under the field (Android has a window: `.android`). */
export function PickerWindow({ mode, at, first, onPick, onClose }: PickerWindowProps) {
  const colors = useColors();
  const dark = useIsDark();
  return (
    <DateTimePicker
      mode={mode}
      value={at}
      minimumDate={first}
      display={mode === "date" ? "inline" : "spinner"}
      accentColor={colors.brand}
      themeVariant={dark ? "dark" : "light"}
      onDismiss={onClose}
      onValueChange={(_, picked) => {
        // The wheels are turned more than once.
        if (mode === "date") onClose();
        onPick(picked);
      }}
    />
  );
}
