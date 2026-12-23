import { ChevronRight } from "lucide-react-native";
import { View } from "react-native";
import type { Team } from "@/data/team";
import { Crest } from "@/ui/avatar";
import { EntityHead } from "@/ui/entity";
import { go } from "@/ui/go";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";

export function TeamHead({ team: { name, short_name, logo_url, club } }: { team: Team }) {
  const colors = useColors();
  return (
    <EntityHead
      title={name}
      lead={<Crest name={name} short={short_name} url={logo_url} size={76} />}
      under={club ? (
        <Press testID="team-club" hitSlop={6} onPress={() => go(`/clubs/${club.id}`)} accessibilityLabel={`Club: ${club.name}`} style={{ alignSelf: "flex-start", borderRadius: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2, minHeight: 36 }}>
            <T v="label" c="link" numberOfLines={1} style={{ flexShrink: 1 }}>{club.name}</T>
            <ChevronRight size={16} color={colors.link} />
          </View>
        </Press>
      ) : null}
    />
  );
}
