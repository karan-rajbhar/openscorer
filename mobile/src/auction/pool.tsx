import { ChevronDown, ChevronUp, Star } from "lucide-react-native";
import { memo } from "react";
import { View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { Divider } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors, useIsDark } from "@/ui/theme";
import type { PoolPlayer } from "~/lib/auction/types";
import type { Fold, PlayerLine } from "./board-words";

interface FoldHeadOf {
  fold: Fold;
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  /** Null: too few to look for one. */
  search: { query: string; onQuery: (query: string) => void; onTyping: (typing: boolean) => void } | null;
}

/** The name of a list of players and how many there are. A tap opens or closes it. */
export function FoldHead({ fold, title, count, open, onToggle, search }: FoldHeadOf) {
  const colors = useColors();
  const Arrow = open ? ChevronUp : ChevronDown;
  const head = (
    <View style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <T v="heading">{title}</T>
      <T v="heading" c="muted" figures style={{ flex: 1 }}>{count}</T>
      {count > 0 ? <Arrow size={22} color={colors.mutedText} /> : null}
    </View>
  );
  return (
    <View style={{ gap: 6, paddingBottom: 10 }}>
      {count > 0 ? (
        <Press testID={`fold-${fold}`} unstable_pressDelay={SCROLL_DELAY} onPress={onToggle} accessibilityState={{ expanded: open }} accessibilityLabel={`${title}, ${count}`} style={{ borderRadius: radius.sm }}>
          {head}
        </Press>
      ) : head}
      {fold === "list" ? <T v="small" c="muted">{count > 0 ? "" : "Tap the star of a player you want. "}Only you see this list. It stays on this phone.</T> : null}
      {search ? (
        <View onFocus={() => search.onTyping(true)} onBlur={() => search.onTyping(false)}>
          <SearchField value={search.query} onChange={search.onQuery} placeholder="Find a player" />
        </View>
      ) : null}
    </View>
  );
}

/** Each by itself, as every bid makes new lines of the same words. */
interface PlayerRowOf extends PlayerLine {
  first: boolean;
  last: boolean;
  /** Whether they are on the owner's list; null: whoever looks has none. */
  starred: boolean | null;
  onOpen: (player: PoolPlayer) => void;
  onStar: (id: string) => void;
}

/**
 * One of up to 400: each is a row of the page's list, and together they look
 * like one card. Not drawn again with each bid.
 */
export const PlayerRow = memo(function PlayerRow({ player, note, end, gone, first, last, starred, onOpen, onStar }: PlayerRowOf) {
  const colors = useColors();
  const dark = useIsDark();
  const [top, bottom] = [first ? radius.lg : 0, last ? radius.lg : 0];
  const star = starred !== null && !gone;
  return (
    <View
      style={{
        marginBottom: last ? 12 : 0, overflow: "hidden", backgroundColor: colors.card, borderColor: dark ? colors.border : "transparent",
        borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: first ? 1 : 0, borderBottomWidth: last ? 1 : 0,
        borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom,
      }}
    >
      {first ? null : <Divider inset={64} />}
      <View style={{ flexDirection: "row", alignItems: "stretch" }}>
        <Press testID={`player-${player.name}`} unstable_pressDelay={SCROLL_DELAY} onPress={() => onOpen(player)} accessibilityLabel={[player.name, note, end].filter(Boolean).join(", ")} style={{ flex: 1 }}>
          <View style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: star ? 4 : 16, paddingVertical: 8 }}>
            <Avatar name={player.name} url={player.avatar_url} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="strong" numberOfLines={2}>{player.name}</T>
              <T v="small" c="muted" numberOfLines={3}>{note}</T>
            </View>
            {end ? <T v="label" figures>{end}</T> : null}
          </View>
        </Press>
        {star ? (
          <Press
            testID={`star-${player.name}`} unstable_pressDelay={SCROLL_DELAY} feel={starred ? "off" : "on"} onPress={() => onStar(player.id)}
            accessibilityRole="switch" accessibilityState={{ checked: starred }} accessibilityLabel={`I want ${player.name}`}
            style={{ width: TOUCH + 4, alignItems: "center", justifyContent: "center" }}
          >
            <Star size={22} color={starred ? colors.brand : colors.mutedText} fill={starred ? colors.brand : "transparent"} />
          </Press>
        ) : null}
      </View>
    </View>
  );
});
