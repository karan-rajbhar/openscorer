"use client";

import { useState } from "react";
import { Ban, Flag } from "lucide-react";
import { BlockQuestion } from "~/components/blocks/block-dialog";
import { Button } from "~/components/ds/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useBlocked } from "~/lib/blocks/use-blocks";
import { useReport } from "~/lib/reports/use-report";
import {
  TAP_A_REASON,
  THANK_YOU,
  blockToo,
  reportPath,
  reportTitle,
  type ReportKind,
} from "~/lib/reports/words";
import { cn } from "~/lib/utils";
import { AboutChild, OneLine, Reasons } from "./pieces";

interface Reported {
  kind: ReportKind;
  id: string;
}

function Steps({ kind, id, onClose }: Reported & { onClose: () => void }) {
  const report = useReport(kind, id);
  const blocked = useBlocked();
  const [blocking, setBlocking] = useState(false);
  const { sent } = report;
  const maker = sent?.maker;
  if (blocking && maker) return <BlockQuestion whom={maker} onClose={onClose} />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{reportTitle(kind)}</DialogTitle>
        <DialogDescription
          role="status"
          className={cn(sent && "text-sm font-medium text-foreground")}
        >
          {sent ? THANK_YOU : TAP_A_REASON}
        </DialogDescription>
      </DialogHeader>
      {sent ? (
        <>
          {sent.why === "child" && <AboutChild path={reportPath(kind, id)} />}
          {sent.key && <OneLine {...report} />}
          {maker && !blocked.has(maker.id) && (
            <Button
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-2 wrap-anywhere"
              onClick={() => setBlocking(true)}
            >
              <Ban aria-hidden="true" />
              {blockToo(kind, maker.name)}
            </Button>
          )}
          <Button onClick={onClose}>Done</Button>
        </>
      ) : (
        <Reasons {...report} />
      )}
    </>
  );
}

/** "Report this team": a reason is sent as it is tapped; then the thanks, a line if they like, and blocking who made it. */
export function ReportDialog({
  open,
  onOpenChange,
  ...reported
}: Reported & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <Steps {...reported} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** The same behind a button of its own, for the ⋯ of a page. */
export function ReportButton(reported: Reported) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Flag aria-hidden="true" />
        {reportTitle(reported.kind)}
      </Button>
      <ReportDialog {...reported} open={open} onOpenChange={setOpen} />
    </>
  );
}
