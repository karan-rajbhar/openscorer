import { ChevronDown, X } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { go } from "@/ui/go";
import { List } from "@/ui/list";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import type { NamedPlayer } from "~/lib/claims/types";
import { becomesYours } from "~/lib/claims/words";
import { figuresLine, teamsLine } from "./claims";
import { notThese } from "./kept";
import { useThatsMe } from "./use-thats-me";

/**
 * What becomes theirs, and the button. Who runs the team themselves has nobody
 * between that tap and the end of it, so it says that there is no way back.
 * `quiet`: among other things to do.
 */
export function ThatsMe({ player, quiet = false }: { player: NamedPlayer; quiet?: boolean }) {
  const { say, busy, problem } = useThatsMe(player);
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 10 }}>
      <T v="small">{`${becomesYours(player)} This cannot be undone.`}</T>
      {problem ? <T v="small" c="danger" accessibilityLiveRegion="polite">{problem}</T> : null}
      <Button testID="thats-me" wide look={quiet ? "outline" : "primary"} label="That's me" busy={busy} onPress={say} />
    </View>
  );
}

/** Who they are, from where, and what they have done: three lines, as a row cuts off after two. */
function Who({ player, inSquad, open, onPress }: { player: NamedPlayer; inSquad: boolean; open: boolean; onPress: () => void }) {
  const colors = useColors();
  const [teams, figures] = [inSquad ? "" : teamsLine(player), figuresLine(player)];
  return (
    <Press testID={`is-it-${player.name}`} unstable_pressDelay={SCROLL_DELAY} onPress={onPress} accessibilityState={{ expanded: open }} accessibilityLabel={[player.name, teams, figures].filter(Boolean).join(", ")}>
      <View style={{ minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
        <Avatar name={player.name} url={player.photo} size={44} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="strong" numberOfLines={2}>{player.name}</T>
          {teams ? <T v="small" c="muted" numberOfLines={2}>{teams}</T> : null}
          <T v="small" c="muted" figures numberOfLines={2}>{figures}</T>
        </View>
        {open ? null : <ChevronDown size={18} color={colors.mutedText} />}
      </View>
    </Press>
  );
}

/**
 * Players one may be. The one that is tapped opens where it stands, with what
 * happens and the button, so that it needs no sheet and fits on any page. A
 * single one is open. `inSquad`: all of one team, which is said above.
 */
export function Candidates({ players, inSquad = false, quiet }: { players: readonly NamedPlayer[]; inSquad?: boolean; quiet?: boolean }) {
  const colors = useColors();
  const [tapped, setTapped] = useState<string | null>(null);
  const open = tapped ?? (players.length === 1 ? players[0]!.id : null);
  return (
    <List>
      {players.map((p) => (
        <View key={p.id} style={p.id === open && { backgroundColor: colors.soft }}>
          <Who player={p} inSquad={inSquad} open={p.id === open} onPress={() => setTapped(p.id === open ? "" : p.id)} />
          {p.id === open ? <ThatsMe player={p} quiet={quiet} /> : null}
        </View>
      ))}
    </List>
  );
}

export const noneOf = (players: readonly NamedPlayer[]) => (players.length === 1 ? "That is not me" : "None of these is me");

/** Asked by itself it is short; the page for it has them all. */
const FEW = 3;

/** On Home and on one's own page, until it is answered or put away. */
export function IsItYou({ uid, players }: { uid: string; players: NamedPlayer[] }) {
  if (!players.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginRight: -10 }}>
        <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{players.length === 1 ? "Is this you?" : "Is one of these you?"}</T>
        <IconButton icon={X} label={noneOf(players)} onPress={() => notThese(uid, players)} />
      </View>
      <Candidates quiet players={players.slice(0, FEW)} />
      {players.length > FEW ? <Button testID="see-all-of-them" size="sm" look="ghost" label={`See all ${players.length}`} onPress={() => go("/join")} /> : null}
    </View>
  );
}
