import { CalendarDays, Clock, X, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Keyboard, Platform, View } from "react-native";
import { cardDate } from "~/lib/dates";
import { IconButton } from "./button";
import { PickerWindow } from "./picker-window";
import { Press } from "./press";
import { useReadOut } from "./read-out";
import { T } from "./text";
import { radius, TOUCH, useColors } from "./theme";

interface DateFieldProps {
  label: string;
  /** "2026-12-23", or empty. */
  value: string;
  onChange: (day: string) => void;
  /** The first day that may be chosen. */
  from?: string;
  error?: string | null;
  /** It may be left empty: a chosen day can be taken back. */
  optional?: boolean;
}

const two = (n: number) => String(n).padStart(2, "0");
/** Midday: the same day whatever the picker does with the hours. */
const dayOf = (text: string) => {
  const [y, m, d] = text.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d, 12) : new Date();
};
const timeOf = (text: string) => {
  const [h = 0, m = 0] = (text || "10:00").split(":").map(Number);
  return new Date(2026, 0, 1, h, m);
};

/** A day, chosen with the phone's own calendar. */
export function DateField({ value, onChange, from, optional = false, ...rest }: DateFieldProps) {
  return (
    <Picked
      {...rest}
      icon={CalendarDays}
      mode="date"
      text={value ? cardDate(value) : null}
      empty="Choose a day"
      at={dayOf(value || from || "")}
      first={from ? dayOf(from) : undefined}
      onPick={(d) => onChange(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`)}
      onClear={optional && value ? () => onChange("") : undefined}
    />
  );
}

/** A time of day ("15:30"), chosen with the phone's own clock. */
export function TimeField({ value, onChange, ...rest }: { label: string; value: string; onChange: (time: string) => void; error?: string | null }) {
  return <Picked {...rest} icon={Clock} mode="time" text={value || null} empty="Choose a time" at={timeOf(value)} onPick={(d) => onChange(`${two(d.getHours())}:${two(d.getMinutes())}`)} />;
}

function Picked({ label, text, empty, icon: Icon, mode, at, first, onPick, onClear, error }: {
  label: string; text: string | null; empty: string; icon: LucideIcon; mode: "date" | "time"; at: Date; first?: Date; onPick: (value: Date) => void; onClear?: () => void; error?: string | null;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  useReadOut(error);
  const show = () => {
    Keyboard.dismiss();
    // An iPhone has one chosen from the start, and a tap on that one says nothing: it counts at once.
    if (Platform.OS === "ios" && !open && text === null) onPick(at);
    setOpen((o) => Platform.OS === "android" || !o);
  };
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: "row", alignItems: "center", borderRadius: radius.md, borderWidth: error ? 2 : 1, borderColor: error ? colors.danger : open ? colors.primary : colors.input, backgroundColor: colors.card }}>
        <Press
          onPress={show}
          accessibilityLabel={`${label}: ${text ?? "not set"}`}
          accessibilityHint={empty}
          style={{ flex: 1, minHeight: TOUCH, borderRadius: radius.md }}
        >
          <View style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
            <Icon size={18} color={colors.mutedText} />
            <T c={text ? "foreground" : "muted"} style={{ flexShrink: 1 }}>{text ?? empty}</T>
          </View>
        </Press>
        {onClear ? <IconButton icon={X} label={`Clear ${label.toLowerCase()}`} onPress={() => { setOpen(false); onClear(); }} /> : null}
      </View>
      {open ? <PickerWindow mode={mode} at={at} first={first} onPick={onPick} onClose={() => setOpen(false)} /> : null}
      {error ? <T v="small" c="danger" accessibilityLiveRegion="polite">{error}</T> : null}
    </View>
  );
}
