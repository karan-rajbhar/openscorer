import { View } from "react-native";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { cardDate, timeOfDay } from "~/lib/dates";
import type { ShownReport } from "~/lib/reports/moderate";
import { actWords, factsOf, noteOf, reasonsOf, titleOf } from "~/lib/reports/shown";
import type { UnderWay } from "~/lib/reports/use-reading";
import { ACT_WORDS, type ReportAct } from "~/lib/reports/words";

/** One report as a moderator sees it. `busy`: one thing is done at a time, about one of them. */
export function ReportCard({ report, busy, onAct }: { report: ShownReport; busy: UnderWay | null; onAct: (what: ReportAct) => void }) {
  const colors = useColors();
  const name = titleOf(report);
  const note = noteOf(report);
  const Face = report.kind === "player" ? Avatar : Crest;
  return (
    <Card style={{ overflow: "hidden" }}>
      <Row
        title={name} titleLines={0} note={factsOf(report)} noteLines={0} lead={<Face name={name} url={report.picture} size={report.picture ? 72 : 40} />}
        onPress={report.nameNow === null ? undefined : () => go(report.path)}
      />
      <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 10 }}>
        {note ? <T v="small" c="muted">{note}</T> : null}
        {reasonsOf(report).map((why) => <T key={why}>{why}</T>)}
        {report.said.map(({ text, at }) => (text ? <View key={at + text} style={{ borderRadius: radius.md, backgroundColor: colors.muted, paddingHorizontal: 12, paddingVertical: 10 }}><T v="small">{text}</T></View> : null))}
        {report.done.map(({ what, at, by }) => <T key={at} v="small" c="muted">{`${ACT_WORDS[what].done} by ${by}, ${cardDate(at)}, ${timeOfDay(at)}`}</T>)}
        {report.can.map((what) => (
          <Button key={what} wide size="sm" look="outline" label={actWords(what, report).label} busy={busy?.id === report.id && busy.what === what} disabled={busy !== null} onPress={() => onAct(what)} />
        ))}
      </View>
    </Card>
  );
}
