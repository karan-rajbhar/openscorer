import { CalendarRange, Check } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Button } from "@/ui/button";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { useColors } from "@/ui/theme";

/**
 * One season out of a club's; "" is all of them. A button and a list, not
 * chips in a row: a row that slides sideways and tabs that are swiped take
 * the finger from each other.
 */
export function SeasonPick({ seasons, value, onChange }: { seasons: readonly (readonly [id: string, name: string])[]; value: string; onChange: (id: string) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (!seasons.length) return null;
  const choices = [["", "All seasons"] as const, ...seasons];
  const name = choices.find(([id]) => id === value)?.[1] ?? "All seasons";
  return (
    <>
      <Button testID="pick-season" size="sm" look="outline" icon={CalendarRange} label={name} accessibilityHint="Choose a season" onPress={() => setOpen(true)} style={{ flexShrink: 1 }} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Season">
        <List>
          {choices.map(([id, title]) => (
            <Row key={id} title={title} chosen={id === value} end={id === value ? <Check size={20} color={colors.onSoft} /> : <View />} onPress={() => { onChange(id); setOpen(false); }} />
          ))}
        </List>
      </Sheet>
    </>
  );
}
