import { Minus, Plus } from "lucide-react-native";
import { View } from "react-native";
import { IconButton } from "@/ui/button";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";

/** A number a few steps from where it is: no keyboard, one thumb. */
export function Stepper({ title, note, value, onChange, min, max, one, of = "", testID }: {
  title: string; note?: string | null; value: number; onChange: (value: number) => void; min: number; max: number;
  /** What is counted, for who cannot see the row: "over". Where two rows count the same, also `of` which: "in the largest squad". */
  one: string; of?: string; testID?: string;
}) {
  return (
    <Row
      title={title}
      note={note}
      testID={testID}
      end={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <IconButton icon={Minus} look="soft" label={`One ${one} less ${of}`.trim()} disabled={value <= min} onPress={() => onChange(Math.max(min, value - 1))} />
          <T v="heading" figures center accessibilityLiveRegion="polite" style={{ minWidth: 34 }}>{value}</T>
          <IconButton icon={Plus} look="soft" label={`One ${one} more ${of}`.trim()} disabled={value >= max} onPress={() => onChange(Math.min(max, value + 1))} />
        </View>
      }
    />
  );
}
