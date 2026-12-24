import { History, Plus, UserPlus, Users, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Crest } from "@/ui/avatar";
import { Card, Divider } from "@/ui/card";
import { Press } from "@/ui/press";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, TOUCH, useColors } from "@/ui/theme";
import { playersWords, type Side } from "./setup";
import type { NewMatch } from "./use-new-match";

/** A full side: with fewer, more are asked for. */
const FULL = 11;

interface Asks {
  onTeam: (side: Side) => void;
  onPlayers: (side: Side) => void;
}

/** Who plays whom. */
export function Sides({ m, ...asks }: { m: NewMatch } & Asks) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      {m.ready ? <><Place m={m} side={1} {...asks} /><Place m={m} side={2} {...asks} /></> : [1, 2].map((n) => <View key={n} style={{ flex: 1 }}><Bone height={160} round={radius.lg} /></View>)}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", left: 0, right: 0, top: 42, alignItems: "center" }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}><T v="tiny" c="muted" maxFontSizeMultiplier={1}>v</T></View>
      </View>
    </View>
  );
}

/** One side; under it what is next for it: the team of last time again, or its players. */
function Place({ m, side, onTeam, onPlayers }: { m: NewMatch; side: Side } & Asks) {
  const colors = useColors();
  const team = m.sides[side];
  const name = m.names[side];
  const again = m.lastTime[side];
  const count = team?.player_count ?? 0;
  const more = team && count < FULL && m.mayAddTo(team);
  return (
    <Card style={[{ flex: 1, overflow: "hidden" }, !team && { borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.input }]}>
      <Press testID={`side-${side}`} onPress={() => onTeam(side)} accessibilityLabel={team ? `${name}: ${team.name}` : `Choose: ${name.toLowerCase()}`} accessibilityHint={team ? "Changes the team" : undefined} style={{ flexGrow: 1 }}>
        <View style={{ flexGrow: 1, minHeight: 112, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 12 }}>
          {team ? <Crest name={team.name} short={team.short_name} url={team.logo_url} size={48} /> : <Plus size={28} color={colors.onSoft} />}
          <T v="label" center numberOfLines={2} c={team ? "foreground" : "onSoft"}>{team?.name ?? name}</T>
        </View>
      </Press>
      {team ? <Next testID={`players-${side}`} icon={more ? UserPlus : Users} words={count ? playersWords(count) : more ? "Add players" : "Players"} label={`${count ? playersWords(count) : "Players"} of ${team.name}`} onPress={() => onPlayers(side)} />
        : again ? <Next testID={`again-${side}`} icon={History} words={again.name} label={`${again.name} again, as last time`} onPress={() => m.choose(side, again.id)} /> : null}
    </Card>
  );
}

function Next({ icon: Icon, words, label, ...rest }: { icon: LucideIcon; words: string; label: string; onPress: () => void; testID: string }) {
  const colors = useColors();
  return (
    <>
      <Divider />
      <Press {...rest} accessibilityLabel={label}>
        <View style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Icon size={16} color={colors.onSoft} />
          <T v="label" c="onSoft" center figures numberOfLines={2} style={{ flexShrink: 1 }}>{words}</T>
        </View>
      </Press>
    </>
  );
}
