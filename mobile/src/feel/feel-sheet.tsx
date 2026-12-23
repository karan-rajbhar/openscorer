import { View } from "react-native";
import { play } from "@/bridge/haptics";
import { Ball, type BallKind } from "@/ui/ball";
import { Press } from "@/ui/press";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import type { Feel } from "./patterns";

const TRY: { feel: Feel; kind: BallKind; ball: string; name: string; like: string }[] = [
  { feel: "dot", kind: "dot", ball: "0", name: "Dot ball", like: "One soft tap" },
  { feel: "one", kind: "run", ball: "1", name: "One run", like: "One tap" },
  { feel: "two", kind: "run", ball: "2", name: "Two runs", like: "Two taps" },
  { feel: "three", kind: "run", ball: "3", name: "Three runs", like: "Three taps" },
  { feel: "four", kind: "four", ball: "4", name: "Four", like: "Rolls to the rope" },
  { feel: "six", kind: "six", ball: "6", name: "Six", like: "Goes up, then lands" },
  { feel: "wicket", kind: "wicket", ball: "W", name: "Wicket", like: "Cracks, then drops" },
  { feel: "over", kind: "extra", ball: "Ov", name: "End of the over", like: "Two short, one strong" },
];

/** Every feel under a key, to learn them before the match. */
export function FeelSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const colors = useColors();
  return (
    <Sheet open={open} onClose={onClose} title="Feel the difference" note="Tap one and keep your eyes off the phone.">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {TRY.map((t) => (
          <Press key={t.feel} shrink testID={`feel-${t.feel}`} onPress={() => play(t.feel)} accessibilityLabel={`${t.name}: ${t.like}`} style={{ flexGrow: 1, flexBasis: "46%", borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ minHeight: 76, flexDirection: "row", alignItems: "center", gap: 12, padding: 12 }}>
              <Ball kind={t.kind} label={t.ball} />
              <View style={{ flex: 1 }}>
                <T v="label">{t.name}</T>
                <T v="small" c="muted">{t.like}</T>
              </View>
            </View>
          </Press>
        ))}
      </View>
    </Sheet>
  );
}
