"use client";

import { Flag } from "lucide-react";
import { ListCard, ListRow } from "~/components/ds/list";
import { waitingLine } from "~/lib/reports/shown";
import { useReportsWaiting } from "~/lib/reports/use-reading";

/** On More: the way to the reports for who reads them, with how many wait. Nothing for everybody else. */
export function ReportsRow() {
  const { waiting } = useReportsWaiting();
  if (waiting === null) return null;
  return (
    <ListCard>
      <ListRow
        href="/reports"
        leading={
          <Flag
            className="h-4.5 w-4.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        }
        title="Reports"
        subtitle={waitingLine(waiting)}
      />
    </ListCard>
  );
}
