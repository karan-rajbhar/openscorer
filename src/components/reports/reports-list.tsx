"use client";

import { Flag } from "lucide-react";
import { EmptyState } from "~/components/ds/empty-state";
import { SectionHeader } from "~/components/ds/list";
import { useConfirm } from "~/components/ui/confirm-dialog";
import type { ShownReport } from "~/lib/reports/moderate";
import { actWords } from "~/lib/reports/shown";
import { useReports, type Reports } from "~/lib/reports/use-reading";
import type { ReportAct } from "~/lib/reports/words";
import { ReportCard } from "./pieces";

/** The open reports, each with what can be done about it, and what was dealt with last. */
export function ReportsList({ given }: { given: Reports }) {
  const { query, act, busy } = useReports(given);
  const { open, closed } = query.data ?? given;
  const [ask, question] = useConfirm();

  const onAct = async (report: ShownReport, what: ReportAct) => {
    const { ask: title, does, label } = actWords(what, report);
    const yes = await ask({
      title,
      description: does,
      confirmLabel: label,
      destructive: what !== "fine",
    });
    if (yes) await act(report.id, what);
  };

  const cards = (reports: ShownReport[]) => (
    <ul className="space-y-3">
      {reports.map((report) => (
        <li key={report.id}>
          <ReportCard
            report={report}
            busy={busy}
            onAct={(what) => void onAct(report, what)}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {question}
      {open.length > 0 ? (
        <section className="space-y-3">
          <SectionHeader
            title="To look at"
            count={open.filter((r) => r.open).length}
          />
          {cards(open)}
        </section>
      ) : (
        <EmptyState
          icon={Flag}
          title="Nothing to look at"
          description="What people report shows here."
        />
      )}
      {closed.length > 0 && (
        <section className="space-y-3">
          <SectionHeader title="Dealt with" />
          {cards(closed.map((report) => ({ ...report, can: [] })))}
        </section>
      )}
    </>
  );
}
