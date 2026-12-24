"use client";

/** How reporting looks (`/design#reports`): what is sent, and what a moderator sees of it. */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Loader2 } from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { Field, Input } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { LocalDate } from "~/components/ds/local-date";
import type { ShownReport } from "~/lib/reports/moderate";
import {
  actWords,
  factsOf,
  noteOf,
  reasonsOf,
  titleOf,
} from "~/lib/reports/shown";
import type { useReport } from "~/lib/reports/use-report";
import {
  ACT_WORDS,
  ADD_A_LINE,
  LINE_ADDED,
  REPORT_REASONS,
  REPORT_TEXT_MAX,
  type ReportAct,
  type ReportReason,
} from "~/lib/reports/words";

type Sending = ReturnType<typeof useReport>;

/** One tap sends it. */
export function Reasons({
  sending,
  error,
  send,
}: Pick<Sending, "sending" | "error" | "send">) {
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

/** After it: a line of their own, if they like. */
export function OneLine({
  added,
  sending,
  error,
  addLine,
}: Pick<Sending, "added" | "sending" | "error" | "addLine">) {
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

const TOP = "flex min-h-11 items-center gap-3";

/** What was reported, with a tap to it while it is there. */
function Thing({ report }: { report: ShownReport }) {
  const name = titleOf(report);
  const body: ReactNode = (
    <>
      <Avatar
        name={name}
        src={report.picture}
        size={report.picture ? "xl" : "md"}
      />
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="block font-semibold text-foreground">{name}</span>
        <span className="block text-sm text-muted-foreground">
          {factsOf(report)}
        </span>
      </span>
    </>
  );
  if (report.nameNow === null) return <div className={TOP}>{body}</div>;
  return (
    <Link href={report.path} className={TOP}>
      {body}
      <ChevronRight
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    </Link>
  );
}

/** What is being done, and about which report. */
export interface UnderWay {
  id: string;
  what: ReportAct;
}

/** One report as a moderator sees it. `busy`: one thing is done at a time, about one of them. */
export function ReportCard({
  report,
  busy,
  onAct,
}: {
  report: ShownReport;
  busy: UnderWay | null;
  onAct: (what: ReportAct) => void;
}) {
  const note = noteOf(report);
  return (
    <Card className="space-y-3 p-4">
      <Thing report={report} />
      {note && <p className="text-sm text-muted-foreground wrap-anywhere">{note}</p>}
      <ul className="space-y-1 text-sm">
        {reasonsOf(report).map((why) => (
          <li key={why}>{why}</li>
        ))}
      </ul>
      {report.said.map(
        ({ text, at }) =>
          text && (
            <blockquote
              key={at + text}
              className="rounded-lg bg-muted px-3 py-2 text-sm wrap-anywhere"
            >
              {text}
            </blockquote>
          ),
      )}
      {report.done.map(({ what, at, by }) => (
        <p key={at} className="text-sm text-muted-foreground wrap-anywhere">
          {ACT_WORDS[what].done} by {by}, <LocalDate value={at} format="cardTime" />
        </p>
      ))}
      {report.can.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {report.can.map((what) => (
            <Button
              key={what}
              size="sm"
              variant="outline"
              disabled={busy !== null}
              loading={busy?.id === report.id && busy.what === what}
              onClick={() => onAct(what)}
            >
              {actWords(what, report).label}
            </Button>
          ))}
        </div>
      )}
    </Card>
  );
}
