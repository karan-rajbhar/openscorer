import { View } from "react-native";
import { Segmented } from "@/ui/tabs";
import type { InningsChoice } from "~/lib/ball-feed";

/** The innings of a match beside each other; a Test's third and fourth, or a super over's two, on a line of their own. */
export function InningsTabs({ items, value, onChange }: { items: InningsChoice[]; value: string; onChange: (id: string) => void }) {
  if (items.length < 2) return null;
  const lines = Array.from({ length: Math.ceil(items.length / 2) }, (_, i) => items.slice(i * 2, i * 2 + 2));
  return (
    <View style={{ gap: 6 }}>
      {lines.map((line) => (
        <Segmented key={line[0]!.id} label="Innings" value={line.some((i) => i.id === value) ? value : null} onChange={onChange} items={line.map((i) => ({ value: i.id, label: i.label }))} />
      ))}
    </View>
  );
}
