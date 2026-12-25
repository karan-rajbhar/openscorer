import { Ban } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { BlockView } from "@/blocks/block-view";
import { WithLinks } from "@/legal/with-links";
import { Button } from "@/ui/button";
import { Field } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { useBlocked } from "~/lib/blocks/use-blocks";
import { blockTitle, type Whom } from "~/lib/blocks/words";
import { useReport } from "~/lib/reports/use-report";
import { ADD_A_LINE, blockToo, CHILD_NOW, LINE_ADDED, REPORT_REASONS, REPORT_TEXT_MAX, reportNumber, reportPath, reportTitle, TAP_A_REASON, THANK_YOU, type ReportKind, type ReportReason } from "~/lib/reports/words";

type Sending = ReturnType<typeof useReport>;

/** One tap sends it. */
function Reasons({ sending, error, send }: Sending) {
  return (
    <>
      <T c="muted">{TAP_A_REASON}</T>
      <List>
        {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([why, words]) => (
          <Row key={why} testID={`report-${why}`} title={words} titleLines={0} end={sending === why ? <ActivityIndicator /> : <View />} disabled={sending !== null} onPress={() => void send(why)} />
        ))}
      </List>
      {error ? <T c="danger" accessibilityLiveRegion="polite">{error}</T> : null}
    </>
  );
}

/** After it: a line of their own, if they like. */
function OneLine({ added, sending, error, addLine }: Sending) {
  const [line, setLine] = useState("");
  if (added) return <T accessibilityLiveRegion="polite">{LINE_ADDED}</T>;
  const send = () => { if (line.trim()) void addLine(line); };
  return (
    <>
      <Field testID="report-line" label={ADD_A_LINE} value={line} onChangeText={setLine} maxLength={REPORT_TEXT_MAX} error={error} returnKeyType="send" onSubmitEditing={send} />
      <Button wide look="soft" label="Send" busy={sending === "line"} disabled={!line.trim()} onPress={send} />
    </>
  );
}

interface Reported {
  kind: ReportKind;
  id: string;
  /** They want whoever made it out of their sight too. */
  onBlock: (whom: Whom) => void;
  onClose: () => void;
}

/** "Report this team": a reason goes as it is tapped; then the thanks, a line if they like, and whoever made it. */
export function ReportView({ kind, id, onBlock, onClose }: Reported) {
  const report = useReport(kind, id);
  const blocked = useBlocked();
  const { sent } = report;
  if (!sent) return <Reasons {...report} />;
  const { key, maker, why } = sent;
  return (
    <>
      <T v="strong" accessibilityLiveRegion="polite">{THANK_YOU}</T>
      {why === "child" ? <><T>{reportNumber(reportPath(kind, id))}</T><WithLinks text={CHILD_NOW} /></> : null}
      {key ? <OneLine {...report} /> : null}
      {maker && !blocked.has(maker.id) ? <List><Row icon={Ban} title={blockToo(kind, maker.name)} titleLines={0} onPress={() => onBlock(maker)} /></List> : null}
      <Button wide label="Done" onPress={onClose} />
    </>
  );
}

/** What a page's sheet shows behind "Report this team" in its "⋯", and after that. */
export type ReportStep = { at: "report" } | { at: "block"; whom: Whom };

export const reportShown = (step: ReportStep, { onView, ...of }: Pick<Reported, "kind" | "id" | "onClose"> & { onView: (step: ReportStep) => void }) =>
  step.at === "block"
    ? { title: blockTitle(step.whom), body: <BlockView whom={step.whom} onClose={of.onClose} /> }
    : { title: reportTitle(of.kind), body: <ReportView {...of} onBlock={(whom) => onView({ at: "block", whom })} /> };
