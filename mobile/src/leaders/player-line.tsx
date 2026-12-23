import { memo } from "react";
import { View } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { go } from "@/ui/go";
import { Num } from "@/ui/num";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { PlaysFor } from "./rankings";

/** A face, with the team's crest at its corner where there is one. */
export function Face({ name, url, team, size }: { name: string; url: string | null; team?: PlaysFor; size: number }) {
  const colors = useColors();
  return (
    <View>
      <Avatar name={name} url={url} size={size} />
      {team?.logo_url ? (
        <View style={{ position: "absolute", right: -5, bottom: -4, borderRadius: 7, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.card }}>
          <Crest name={team.name} url={team.logo_url} size={Math.round(size * 0.4)} />
        </View>
      ) : null}
    </View>
  );
}

interface PlayerLineProps {
  userId: string;
  name: string;
  avatar: string | null;
  team?: PlaysFor;
  /** None: a line that is not in a ranking. Null: not placed. */
  rank?: number | null;
  note: string;
  figure: string;
  mine?: boolean;
  /** The line in one sentence. */
  label: string;
}

/** A player with one figure; it leads to their page. */
export const PlayerLine = memo(function PlayerLine({ userId, name, avatar, team, rank, note, figure, mine = false, label }: PlayerLineProps) {
  const colors = useColors();
  return (
    <Press onPress={() => go(`/players/${userId}`)} accessibilityLabel={label}>
      <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: mine ? colors.soft : undefined }}>
        {rank === undefined ? null : <Num w={26} v="label" c="muted" style={{ textAlign: "left" }}>{rank ?? "–"}</Num>}
        <Face name={name} url={avatar} team={team} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{name}</T>
          <T v="small" c="muted" numberOfLines={1}>{note}</T>
        </View>
        {mine ? <T v="tiny" c="onSoft">You</T> : null}
        <T v="heading" figures numberOfLines={1} maxFontSizeMultiplier={1.2}>{figure}</T>
      </View>
    </Press>
  );
});
