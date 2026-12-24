import { Stack } from "expo-router";
import { Flag } from "lucide-react-native";
import { useState } from "react";
import NotFound from "@/app/+not-found";
import { ReportCard } from "@/reports/report-card";
import { Button } from "@/ui/button";
import { SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { useAuth } from "~/lib/auth";
import type { ShownReport } from "~/lib/reports/moderate";
import { actWords } from "~/lib/reports/shown";
import { useReports } from "~/lib/reports/use-reading";
import type { ReportAct } from "~/lib/reports/words";

/** What people reported, for who reads it. For everybody else there is no such page. */
export default function Reports() {
  const { user, loading } = useAuth();
  const { query, act, busy } = useReports();
  const [asked, setAsked] = useState<{ open: boolean; report: ShownReport; what: ReportAct } | null>(null);
  const state = loadState(query);
  if ((!user && !loading) || state === "missing") return <><Stack.Screen options={{ title: "Not found" }} /><NotFound /></>;

  const words = asked && actWords(asked.what, asked.report);
  const close = () => setAsked((was) => was && { ...was, open: false });
  const cards = (reports: ShownReport[]) =>
    reports.map((report) => <ReportCard key={report.id} report={report} busy={busy} onAct={(what) => setAsked({ open: true, report, what })} />);
  return (
    <Screen refresh={query.refetch}>
      {query.data ? (
        <>
          {query.data.open.length ? <><SectionTitle title="To look at" />{cards(query.data.open)}</> : <Empty icon={Flag} title="Nothing to look at" note="What people report shows here." />}
          {query.data.closed.length ? <><SectionTitle title="Dealt with" />{cards(query.data.closed.map((report) => ({ ...report, can: [] })))}</> : null}
        </>
      ) : state === "failed" ? <CouldNotLoad what="the reports" error={query.error} onRetry={() => void query.refetch()} /> : <><Bone height={150} /><Bone height={150} /></>}
      {asked && words ? (
        <Sheet open={asked.open} onClose={close} title={words.ask}>
          <T c="muted">{words.does}</T>
          <Button testID="yes" wide look={asked.what === "fine" ? "primary" : "danger"} label={words.label} onPress={() => { close(); void act(asked.report.id, asked.what); }} />
          <Button wide look="ghost" label="Not now" onPress={close} />
        </Sheet>
      ) : null}
    </Screen>
  );
}
