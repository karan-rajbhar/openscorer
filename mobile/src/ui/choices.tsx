import { View } from "react-native";
import { play } from "@/bridge/haptics";
import { Press } from "./press";
import { T } from "./text";
import { radius, useColors } from "./theme";

/** One of a few, all in sight; a tap on the chosen one takes it back. */
export function Choices({ label, items, value, onChange }: { label: string; items: readonly (readonly [string, string])[]; value: string; onChange: (value: string) => void }) {
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T v="label">{label}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {items.map(([v, text]) => {
          const on = v === value;
          return (
            <Press
              key={v}
              testID={`choice-${v}`}
              ink={on ? colors.onPrimary : colors.foreground}
              hitSlop={4}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={text}
              onPress={() => { play(on ? "off" : "tick"); onChange(on ? "" : v); }}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: radius.full, borderWidth: 1, borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card }}
            >
              <T v="label" c={on ? "onPrimary" : "foreground"}>{text}</T>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
