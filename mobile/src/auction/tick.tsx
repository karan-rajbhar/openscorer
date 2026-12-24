import { Check } from "lucide-react-native";
import { View } from "react-native";
import { useColors } from "@/ui/theme";

/** At the end of a row of which several can be chosen. The row says it to who cannot see it (`chosen`). */
export function Tick({ on }: { on: boolean }) {
  const colors = useColors();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 2, borderColor: colors.input, backgroundColor: on ? colors.primary : undefined }}>
      {on ? <Check size={16} color={colors.onPrimary} /> : null}
    </View>
  );
}
