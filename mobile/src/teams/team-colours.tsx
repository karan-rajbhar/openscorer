import { Check } from "lucide-react-native";
import { View } from "react-native";
import { play } from "@/bridge/haptics";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { textOn } from "~/lib/team-colors";
import { colourChoices, type Colours } from "./team";

interface OneProps {
  label: string;
  /** As it is saved. */
  was: string | null;
  value: string | null;
  onChange: (value: string | null) => void;
}

function OneColour({ label, was, value, onChange }: OneProps) {
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T v="label">{label}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {colourChoices(was).map(({ name, hex }) => {
          const on = hex === (value?.toLowerCase() ?? null);
          return (
            <Press
              key={name}
              testID={`${label}: ${name}`}
              hitSlop={4}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={name}
              onPress={() => { play("tick"); onChange(hex); }}
              style={{ minWidth: 44, minHeight: 44, paddingHorizontal: hex ? 0 : 16, alignItems: "center", justifyContent: "center", borderRadius: radius.full, borderWidth: on ? 3 : 1, borderColor: on ? colors.primary : colors.input, backgroundColor: hex ?? colors.card }}
            >
              {hex ? on && <Check size={20} strokeWidth={3} color={textOn(hex).best} /> : <T v="label">{name}</T>}
            </Press>
          );
        })}
      </View>
    </View>
  );
}

/** Both of a team's colours, out of the site's twelve. */
export function TeamColours({ was, now, onChange }: { was: Colours; now: Colours; onChange: (changed: Partial<Colours>) => void }) {
  return (
    <View style={{ gap: 14 }}>
      <OneColour label="Main colour" was={was.primary} value={now.primary} onChange={(primary) => onChange({ primary })} />
      <OneColour label="Second colour" was={was.secondary} value={now.secondary} onChange={(secondary) => onChange({ secondary })} />
      <T v="small" c="muted">On the stream and in the auction</T>
    </View>
  );
}
