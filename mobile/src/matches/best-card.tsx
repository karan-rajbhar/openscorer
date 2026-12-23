import { ChevronRight } from "lucide-react-native";
import { View } from "react-native";
import { Card } from "@/ui/card";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import type { InningsBest } from "~/lib/innings-best";
import type { Match } from "~/lib/match-types";
import { restOf } from "./innings-card";
import { Batters, Bowlers, InningsHead, useLines } from "./innings-table";

/** An innings by those who did most in it, and the way to all of them. */
export function BestCard({ match, best, onFull }: { match: Match; best: InningsBest; onFull: () => void }) {
  const { inn, team, which, won, extra, batters, bowlers } = best;
  const stored = match.innings?.find((i) => i.id === inn.id);
  return (
    <Card style={{ overflow: "hidden" }}>
      <InningsHead team={team} inn={inn} note={which} won={won} extra={extra} />
      <Batters rows={batters} />
      <Bowlers rows={bowlers} />
      {!extra && stored && <Full of={team.name} note={restOf(match, stored, inn.extras.total)} onPress={onFull} />}
    </Card>
  );
}

/** The best of the innings in play who are not in the middle now. */
export function EarlierCard({ team, batters, bowlers, onFull }: Pick<InningsBest, "team" | "batters" | "bowlers"> & { onFull: () => void }) {
  return (
    <Card style={{ overflow: "hidden" }}>
      <T v="strong" accessibilityRole="header" style={{ paddingHorizontal: 16, paddingVertical: 12 }}>Earlier in this innings</T>
      <Batters rows={batters} />
      <Bowlers rows={bowlers} />
      <Full of={team.name} onPress={onFull} />
    </Card>
  );
}

function Full({ of, note = "", onPress }: { of: string; note?: string; onPress: () => void }) {
  const colors = useColors();
  const { line } = useLines();
  return (
    <Press unstable_pressDelay={SCROLL_DELAY} onPress={onPress} accessibilityLabel={[note, `Full scorecard of ${of}`].filter(Boolean).join(". ")}>
      <View style={{ ...line, gap: 8, paddingVertical: 8 }}>
        <T v="small" c="muted" figures style={{ flex: 1 }}>{note}</T>
        <T v="label" c="link">Full scorecard</T>
        <ChevronRight size={18} color={colors.link} />
      </View>
    </Press>
  );
}
