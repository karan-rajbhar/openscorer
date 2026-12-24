import { Star, UserRound } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { Figures } from "@/ui/figures";
import { go } from "@/ui/go";
import { List, Row, SwitchRow } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { describePlayer, playerFigures, statsLine } from "~/lib/auction/summary";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";

interface PlayerSheetOf {
  player: PoolPlayer | null;
  rules: AuctionRules;
  open: boolean;
  onClose: () => void;
  /** Where they stand: "The bidding starts at 1,000 pts". */
  note?: string;
  /** For an owner: whether they are on their list. */
  star?: { on: boolean; toggle: () => void } | null;
  /** Stays in reach: an owner's price and key, or what the auctioneer does with this player. */
  footer?: ReactNode;
}

/** All figures of a player, over the auction, and at its very end the way to their page. */
export function PlayerSheet({ player: now, rules, open, onClose, note, star, footer }: PlayerSheetOf) {
  const { width, fontScale } = useWindowDimensions();
  // On its way down it still shows whom it was about.
  const [last, setLast] = useState(now);
  if (now && now !== last) setLast(now);
  const player = now ?? last;
  // Four to a line would cut "Strike rate" there.
  const narrow = width / Math.min(fontScale, 1.4) < 340;
  const figures = player && playerFigures(player);
  const about = describePlayer(rules, player);
  return (
    <Sheet open={open && now !== null} onClose={onClose} title={player?.name ?? ""} note={note} footer={footer}>
      {player ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar name={player.name} url={player.avatar_url} size={72} />
            <View style={{ flex: 1, gap: 2 }}>
              {about ? <T>{about}</T> : null}
              {figures ? null : <T c="muted">{statsLine(player)}</T>}
            </View>
          </View>
          {star ? <List><SwitchRow testID="want" icon={Star} title="I want this player" on={star.on} onToggle={star.toggle} /></List> : null}
          {figures ? <Figures big={!narrow} rows={figures.key} /> : null}
          {figures?.groups.map((group) => <Figures key={group.title} title={group.title} rows={group.figures} />)}
          <List>
            <Row testID="whole-profile" icon={UserRound} title="Whole profile" onPress={() => { onClose(); go(`/players/${player.id}`); }} />
          </List>
        </>
      ) : null}
    </Sheet>
  );
}
