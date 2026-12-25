import { DatePickerDialog, Host, TimePickerDialog } from "@expo/ui/jetpack-compose";
import type { PickerWindowProps } from "./picker-window";
import { useColors, useIsDark, type Colors } from "./theme";

/** All that Material colours by itself: its own violet-grey, and on our green its blue digits could hardly be read. */
const coloursOf = (c: Colors) => ({
  containerColor: c.card,
  titleContentColor: c.mutedText,
  headlineContentColor: c.foreground,
  weekdayContentColor: c.mutedText,
  subheadContentColor: c.foreground,
  navigationContentColor: c.foreground,
  yearContentColor: c.foreground,
  currentYearContentColor: c.link,
  selectedYearContainerColor: c.brand,
  selectedYearContentColor: c.onBrand,
  dayContentColor: c.foreground,
  selectedDayContainerColor: c.brand,
  selectedDayContentColor: c.onBrand,
  todayContentColor: c.link,
  todayDateBorderColor: c.brand,
  dividerColor: c.border,
  clockDialColor: c.muted,
  clockDialContentColor: c.foreground,
  clockDialSelectedContentColor: c.onBrand,
  selectorColor: c.brand,
  timeSelectorSelectedContainerColor: c.soft,
  timeSelectorSelectedContentColor: c.onSoft,
  timeSelectorContainerColor: c.muted,
  timeSelectorContentColor: c.foreground,
});

/** Android's own calendar and clock, in a window over the page, in the app's colours. */
export function PickerWindow({ mode, at, first, onPick, onClose }: PickerWindowProps) {
  const colors = useColors();
  const dark = useIsDark();
  const shared = { color: colors.link, elementColors: coloursOf(colors), showVariantToggle: true, onDismissRequest: onClose };
  const pick = (value: Date) => {
    onClose();
    onPick(value);
  };
  return (
    // The window takes no room here, and must not leave a gap for it.
    <Host colorScheme={dark ? "dark" : "light"} style={{ position: "absolute" }}>
      {mode === "time" ? (
        <TimePickerDialog {...shared} initialDate={at.toISOString()} is24Hour onDateSelected={pick} />
      ) : (
        <DatePickerDialog
          {...shared}
          // The calendar's days are those of London: asked and answered as such, wherever the phone is.
          initialDate={new Date(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())).toISOString()}
          selectableDates={first && { start: first }}
          onDateSelected={(day) => pick(new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 12))}
        />
      )}
    </Host>
  );
}
