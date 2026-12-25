import { Image } from "expo-image";
import { Eye, EyeOff } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { WithLinks } from "@/legal/with-links";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { go } from "@/ui/go";
import { Row } from "@/ui/list";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { cardDate, timeOfDay } from "~/lib/dates";
import type { ShownReport } from "~/lib/reports/moderate";
import { aboutChild, actWords, coverWords, doneOf, factsOf, NOT_LOADED, noteOf, reasonsOf, timesOf, titleOf, whereItIs } from "~/lib/reports/shown";
import type { UnderWay } from "~/lib/reports/use-reading";
import { CHILD_POLICE, reportNumber, type ReportAct } from "~/lib/reports/words";

const when = (at: string) => `${cardDate(at)}, ${timeOfDay(at)}`;

/** One of them, straight from where it is kept: our picture service and the phone would keep a copy. */
function Kept({ link, up }: ShownReport["covered"][number]) {
  const colors = useColors();
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      {failed ? <T v="small">{NOT_LOADED}</T> : <Image source={{ uri: link }} cachePolicy="none" contentFit="contain" transition={120} onError={() => setFailed(true)} accessible accessibilityLabel="The reported picture" style={{ height: 280, borderRadius: radius.md, backgroundColor: colors.soft }} />}
      <T v="small" c="muted" center>{whereItIs(up)}</T>
    </View>
  );
}

/** Pictures that nobody should come upon: there after a tap. */
function Covered({ report }: { report: ShownReport }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button wide size="sm" look="soft" icon={open ? EyeOff : Eye} label={coverWords(report, open)} onPress={() => setOpen(!open)} />
      {open ? report.covered.map((picture) => <Kept key={picture.link} {...picture} />) : null}
    </>
  );
}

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
        {timesOf(report).map(({ words, at, after, late }) => <T key={words} v="label" c={late ? "danger" : "foreground"}>{`${words} ${when(at)}${after ? `. ${after}` : ""}`}</T>)}
        {aboutChild(report) ? <><WithLinks v="small" text={CHILD_POLICE} /><T v="small" c="muted">{reportNumber(report.path)}</T></> : null}
        {report.said.map(({ text, at }) => (text ? <View key={at + text} style={{ borderRadius: radius.md, backgroundColor: colors.muted, paddingHorizontal: 12, paddingVertical: 10 }}><T v="small">{text}</T></View> : null))}
        {report.covered.length ? <Covered report={report} /> : null}
        {report.done.map((done) => <T key={done.at} v="small" c="muted">{`${doneOf(done)} by ${done.by}, ${when(done.at)}`}</T>)}
        {report.can.map((what) => (
          <Button key={what} wide size="sm" look="outline" label={actWords(what, report).label} busy={busy?.id === report.id && busy.what === what} disabled={busy !== null} onPress={() => onAct(what)} />
        ))}
      </View>
    </Card>
  );
}
