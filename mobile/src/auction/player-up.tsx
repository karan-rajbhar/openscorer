import { View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { Press } from "@/ui/press";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { playerFigures, statsLine, type Figure } from "~/lib/auction/summary";
import type { AuctionDoc, LiveLot, PoolPlayer } from "~/lib/auction/types";
import { upNote } from "./words";

interface PlayerUpOf {
  lot: LiveLot;
  player: PoolPlayer | null;
  auction: AuctionDoc;
  /** On the auctioneer's page, where the room is for the keys. */
  small?: boolean;
  /** Opens their figures. Never their page: the bidding goes on. */
  onPress?: () => void;
}

/** Who is up: photo, name, role and the four figures that say most. No price. */
export function PlayerUp({ lot, player, auction, small = false, onPress }: PlayerUpOf) {
  const note = upNote(lot, player, auction.rules);
  const figures = player && playerFigures(player)?.key;
  const none = player && !figures ? statsLine(player) : null;
  const label = [lot.name, note, figures?.map(([name, value]) => `${name} ${value}`).join(", ") ?? none].filter(Boolean).join(". ");
  const inside = (
    <View accessible={!onPress} accessibilityLabel={onPress ? undefined : label} style={{ gap: small ? 8 : 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: small ? 10 : 14 }}>
        <Avatar name={lot.name} url={player?.avatar_url} size={small ? 48 : 76} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T v="heading" numberOfLines={2}>{lot.name}</T>
          {note ? <T v="small" c="muted" numberOfLines={small ? 1 : 2}>{note}</T> : null}
        </View>
      </View>
      {figures ? <Four figures={figures} small={small} /> : none ? <T v="small" c="muted">{none}</T> : null}
    </View>
  );
  if (!small) return <Card onPress={onPress} label={label} style={{ padding: 16 }}>{inside}</Card>;
  if (!onPress) return inside;
  return <Press onPress={onPress} accessibilityLabel={label} accessibilityHint="Shows all figures" style={{ borderRadius: radius.md }}>{inside}</Press>;
}

/** Side by side, each with its name below. They get smaller before they are cut. */
function Four({ figures, small }: { figures: Figure[]; small: boolean }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {figures.map(([name, value]) => (
        <View key={name} style={{ flex: 1, minWidth: 0 }}>
          <T v={small ? "strong" : "heading"} figures numberOfLines={1} adjustsFontSizeToFit>{value}</T>
          <T v="tiny" c="muted" numberOfLines={1} adjustsFontSizeToFit>{name}</T>
        </View>
      ))}
    </View>
  );
}
