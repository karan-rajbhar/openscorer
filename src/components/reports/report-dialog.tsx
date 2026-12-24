"use client";

import { useState } from "react";
import { Ban, Flag, Loader2 } from "lucide-react";
import { BlockQuestion } from "~/components/blocks/block-dialog";
import { Button } from "~/components/ds/button";
import { Field, Input } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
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
  ADD_A_LINE,
  LINE_ADDED,
  REPORT_REASONS,
  REPORT_TEXT_MAX,
  TAP_A_REASON,
  THANK_YOU,
  blockToo,
  reportTitle,
  type ReportKind,
  type ReportReason,
} from "~/lib/reports/words";
import { cn } from "~/lib/utils";

interface Reported {
  kind: ReportKind;
  id: string;
}

type Sending = ReturnType<typeof useReport>;

/** One tap sends it. */
function Reasons({ sending, error, send }: Sending) {
  return (
    <>
      <ListCard>
        {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(
          ([why, words]) => (
            <ListRow
              key={why}
              onClick={() => void send(why)}
              disabled={sending !== null}
              title={<span className="whitespace-normal">{words}</span>}
              trailing={
                sending === why && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )
              }
            />
          ),
        )}
      </ListCard>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

function OneLine({ added, sending, error, addLine }: Sending) {
  const [line, setLine] = useState("");
  if (added) return <p className="text-sm">{LINE_ADDED}</p>;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void addLine(line);
      }}
    >
      <Field label={ADD_A_LINE} optional error={error}>
        {(control) => (
          <Input
            {...control}
            value={line}
            maxLength={REPORT_TEXT_MAX}
            onChange={(e) => setLine(e.target.value)}
          />
        )}
      </Field>
      <Button
        type="submit"
        variant="soft"
        className="w-full"
        loading={sending === "line"}
        disabled={!line.trim()}
      >
        Send
      </Button>
    </form>
  );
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
