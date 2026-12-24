import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Card } from "./card";
import { T } from "./text";

/** A club, team, player or tournament in a list. */
export function EntityCard({ title, note, lead, end, onPress }: { title: string; note?: string | null; lead?: ReactNode; end?: ReactNode; onPress: () => void }) {
  return (
    <Card onPress={onPress} label={[title, note].filter(Boolean).join(", ")} style={{ padding: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {lead}
        <View style={{ flex: 1, gap: 2 }}>
          <T v="strong" numberOfLines={2}>{title}</T>
          {note ? <T v="small" c="muted" numberOfLines={2}>{note}</T> : null}
        </View>
        {end}
      </View>
    </Card>
  );
}

/** Such a name stands smaller: it takes many lines, or a word of it would be cut in two. */
export const isLong = (name: string) => name.length > 40 || /\S{14}/.test(name);

interface HeadProps {
  title: string;
  note?: string | null;
  /** Under the note: a way on. */
  under?: ReactNode;
  lead: ReactNode;
  /** The picture lies on what is above: beside it, the name begins at its top. */
  top?: boolean;
  children?: ReactNode;
}

/**
 * The top of a page about one of them, its name in full. On a narrow phone or
 * with large text the picture stands above it: beside one there is no room
 * for a word like "Association".
 */
export function EntityHead({ title, note, under, lead, top = false, children }: HeadProps) {
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / Math.min(fontScale, 1.4) < 340;
  return (
    <View style={{ gap: 14 }}>
      <View style={narrow ? { gap: 12 } : { flexDirection: "row", alignItems: top ? "flex-start" : "center", gap: 16 }}>
        <View style={narrow && { alignSelf: "flex-start" }}>{lead}</View>
        <View style={{ flex: narrow ? undefined : 1, gap: 2 }}>
          <T v={isLong(title) ? "heading" : "title"} accessibilityRole="header">{title}</T>
          {note ? <T v="small" c="muted">{note}</T> : null}
          {under}
        </View>
      </View>
      {children}
    </View>
  );
}
