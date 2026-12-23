import { View } from "react-native";
import { useTeamRecord } from "@/data/team";
import { Crest } from "@/ui/avatar";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { loadState } from "@/ui/load-state";
import { Press, SCROLL_DELAY } from "@/ui/press";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { alpha, radius, useColors, type Colors } from "@/ui/theme";
import type { Match } from "~/lib/match-types";
import { teamRecordOf } from "~/lib/team-record";
import { formOf, type FormMark } from "./team";

/** Played, won and lost, and how the last five went: each of those leads to its match. */
export function TeamRecord({ id, matches, all }: { id: string; matches: readonly Match[]; all: boolean }) {
  const colors = useColors();
  const counted = useTeamRecord(id, !all);
  const read = teamRecordOf(matches, id);
  if (!read.played) return null;
  const whole = all ? read : counted.data;
  if (!whole && loadState(counted) === "loading") return <Bone height={176} round={radius.lg} />;
  const { played, won, lost, winRate, noWinner } = whole ?? read;
  const LOOK: Partial<Record<FormMark, { bg: string; fg: keyof Colors }>> = { W: { bg: alpha(colors.success, 0.14), fg: "success" }, L: { bg: alpha(colors.danger, 0.12), fg: "danger" } };
  const figures = [["Played", played], ["Won", won], ["Lost", lost], ["Win rate", winRate === null ? "–" : `${winRate}%`]] as const;
  const form = formOf(matches, id);
  return (
    <Card style={{ padding: 16, gap: 14 }}>
      {/* The older ones could not be counted: these are the last, and say so. */}
      {whole ? null : <T v="label" c="muted">{`Last ${read.played} matches`}</T>}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {figures.map(([label, n]) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${n}`} style={{ flex: 1 }}>
            <T v="heading" figures numberOfLines={1} adjustsFontSizeToFit>{n}</T>
            <T v="tiny" c="muted" numberOfLines={1} adjustsFontSizeToFit>{label}</T>
          </View>
        ))}
      </View>
      {noWinner > 0 ? <T v="small" c="muted">{`${noWinner} tied or without a result`}</T> : null}
      <View style={{ gap: 4 }}>
        <T v="small" c="muted">{form.length > 1 ? `Last ${form.length}, the latest on the right` : "Last match"}</T>
        <View style={{ flexDirection: "row" }}>
          {form.map(({ id: match, mark, against, said }) => (
            <Press key={match} unstable_pressDelay={SCROLL_DELAY} onPress={() => go(`/matches/${match}`)} accessibilityLabel={said} style={{ width: "20%", borderRadius: radius.sm }}>
              <View style={{ alignItems: "center", gap: 6, paddingVertical: 6 }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: LOOK[mark]?.bg ?? colors.muted }}>
                  <T v="label" c={LOOK[mark]?.fg ?? "muted"} maxFontSizeMultiplier={1.1}>{mark}</T>
                </View>
                <Crest name={against?.name ?? "?"} short={against?.short_name} url={against?.logo_url} size={22} />
              </View>
            </Press>
          ))}
        </View>
      </View>
    </Card>
  );
}
