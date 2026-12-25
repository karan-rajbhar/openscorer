import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { Children, Fragment, type ReactNode } from "react";
import { View } from "react-native";
import { play } from "@/bridge/haptics";
import { Card, Divider } from "./card";
import { Press, SCROLL_DELAY } from "./press";
import { Toggle } from "./switch";
import { T } from "./text";
import { TOUCH, useColors } from "./theme";

/** Rows on one card, with a line between them. */
export function List({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <Card style={{ overflow: "hidden" }}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {/* Over the edge of the row: between two that are chosen, what the line leaves free would show as a white stroke. */}
          {i > 0 && <View style={{ height: 0, zIndex: 1 }}><Divider inset={16} /></View>}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

interface RowProps {
  title: string;
  note?: string | null;
  /** Two of each, unless the end of it is what has to be read (0: all of it). */
  titleLines?: number;
  noteLines?: number;
  lead?: ReactNode;
  icon?: LucideIcon;
  end?: ReactNode;
  onPress?: () => void;
  /** Marks what is chosen in a picker. */
  chosen?: boolean;
  /** For one that opens in its place: whether it is open, for who hears the screen. */
  expanded?: boolean;
  disabled?: boolean;
  danger?: boolean;
  testID?: string;
}

export function Row({ title, note, titleLines = 2, noteLines = 2, lead, icon: Icon, end, onPress, chosen, expanded, disabled, danger, testID }: RowProps) {
  const colors = useColors();
  const inside = (
    <View style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: chosen ? colors.soft : undefined }}>
      {lead ?? (Icon ? <Icon size={21} color={danger ? colors.danger : colors.mutedText} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="strong" c={danger ? "danger" : "foreground"} numberOfLines={titleLines}>{title}</T>
        {note ? <T v="small" c="muted" numberOfLines={noteLines}>{note}</T> : null}
      </View>
      {end ?? (onPress && chosen === undefined ? <ChevronRight size={18} color={colors.mutedText} /> : null)}
    </View>
  );
  if (!onPress) return inside;
  return (
    <Press once testID={testID} unstable_pressDelay={SCROLL_DELAY} onPress={onPress} disabled={disabled} accessibilityState={{ selected: chosen, expanded, disabled }} accessibilityLabel={[title, note].filter(Boolean).join(", ")}>
      {inside}
    </Press>
  );
}

/** A setting that is on or off: the whole row turns it, not the switch alone. */
export function SwitchRow({ on, onToggle, title, ...row }: Pick<RowProps, "title" | "note" | "titleLines" | "noteLines" | "icon" | "testID"> & { on: boolean; onToggle: () => void }) {
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={() => { onToggle(); play(on ? "off" : "on"); }} testID={row.testID} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={[title, row.note].filter(Boolean).join(", ")}>
      <Row {...row} title={title} end={<View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Toggle on={on} /></View>} />
    </Press>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 8 }}>
      <T v="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</T>
      {action && onAction && (
        <Press onPress={onAction} hitSlop={15} accessibilityLabel={`${action}: ${title}`} style={{ borderRadius: 8, paddingHorizontal: 4 }}>
          <T v="label" c="onSoft">{action}</T>
        </Press>
      )}
    </View>
  );
}
