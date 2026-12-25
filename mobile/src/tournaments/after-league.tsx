import { Check } from "lucide-react-native";
import { useState } from "react";
import { List, Row } from "@/ui/list";
import { useColors } from "@/ui/theme";
import { PLAY_ON, playOnWords } from "~/lib/tournament-scheduler";

interface AfterLeagueOf {
  /** How many play on, of those who can. */
  through: number;
  most: number;
  onChange: (through: number) => void;
  /** Nobody does. */
  onTable: () => void;
}

/** What comes after a league: how many of its first play on, or nobody. */
export function AfterLeague({ through, most, onChange, onTable }: AfterLeagueOf) {
  const colors = useColors();
  const [all, setAll] = useState(false);
  const every: number[] = PLAY_ON.filter((n) => n <= most);
  // The two usual ones, and the others behind one more row; not when that would hide only one, or the one that is chosen.
  const listed = all || every.length < 4 || every.indexOf(through) > 1 ? every : every.slice(0, 2);
  return (
    <List>
      {listed.map((n) => {
        const chosen = n === through;
        return <Row key={n} testID={`play-on-${n}`} title={playOnWords(n)} titleLines={0} chosen={chosen} end={chosen ? <Check size={20} color={colors.onSoft} /> : null} onPress={() => { if (!chosen) onChange(n); }} />;
      })}
      {listed.length < every.length ? <Row testID="play-on-more" title="Another number" onPress={() => setAll(true)} /> : null}
      <Row testID="table-decides" title="The table decides" note="Close the tournament" onPress={onTable} />
    </List>
  );
}
