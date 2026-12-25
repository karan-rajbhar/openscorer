import { ChevronRight } from "lucide-react-native";
import { View } from "react-native";
import { go } from "@/ui/go";
import { loadState } from "@/ui/load-state";
import { Press } from "@/ui/press";
import { Bone, useWhy } from "@/ui/states";
import { T } from "@/ui/text";
import { TOUCH, useColors } from "@/ui/theme";
import { useMatchBallLogQuery } from "~/lib/hooks/useMatchQueries";
import type { BallEvent, Innings, Match } from "~/lib/match-types";
import type { BowlerRow } from "./innings-card";
import { useLines } from "./innings-table";
import { ballsSaid } from "./scorecard-rows";

/** Below a bowler who was tapped: what their balls brought, and the way to their page. The balls are read only now. */
export function BowlerLine({ match, inn, bowler }: { match: Match; inn: Innings; bowler: BowlerRow }) {
  const colors = useColors();
  const { line } = useLines();
  const log = useMatchBallLogQuery(match.id);
  const why = useWhy(log.error);
  const said = ballsSaid(match, inn, log.data as BallEvent[] | undefined, bowler);
  const state = loadState(log);
  return (
    <View style={{ ...line, borderTopWidth: 0, gap: 12 }}>
      <View style={{ flex: 1 }}>
        {said ? <T v="small" c="muted" figures>{said}</T> : state === "loading" ? <Bone height={16} /> : state === "failed" ? <T v="small" c="muted">{why}</T> : null}
      </View>
      <Press onPress={() => go(`/players/${bowler.userId}`)} accessibilityLabel={`${bowler.name}, profile`} style={{ minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 2 }}>
        <T v="label" c="link">Profile</T>
        <ChevronRight size={18} color={colors.link} />
      </Press>
    </View>
  );
}
