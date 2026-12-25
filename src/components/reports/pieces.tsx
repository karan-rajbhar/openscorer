"use client";

/** How reporting looks (`/design#reports`): what is sent, and what a moderator sees of it. */

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { AvatarPhoto } from "~/components/ds/avatar-photo";
import { Button } from "~/components/ds/button";
import { Card } from "~/components/ds/card";
import { Field, Input } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { LocalDate } from "~/components/ds/local-date";
import { WithLinks } from "~/components/legal/with-links";
import type { ShownReport } from "~/lib/reports/moderate";
import {
  NOT_LOADED,
  aboutChild,
  actWords,
  coverWords,
  doneOf,
  factsOf,
  noteOf,
  reasonsOf,
  timesOf,
  titleOf,
  whereItIs,
} from "~/lib/reports/shown";
import type { UnderWay } from "~/lib/reports/use-reading";
import type { useReport } from "~/lib/reports/use-report";
import {
  ADD_A_LINE,
  CHILD_NOW,
  CHILD_POLICE,
  LINE_ADDED,
  REPORT_REASONS,
  REPORT_TEXT_MAX,
  reportNumber,
  type ReportAct,
  type ReportReason,
} from "~/lib/reports/words";
import { cn } from "~/lib/utils";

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

/** Under the thanks, after what may be a crime against a child. `path`: the page it is about. */
export function AboutChild({ path }: { path: string }) {
  return (
    <div className="space-y-1 text-sm">
      <p>{reportNumber(path)}</p>
      <p>
        <WithLinks text={CHILD_NOW} />
      </p>
    </div>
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

/** Since when, until when, and whom else to tell. */
function Pressing({ report }: { report: ShownReport }) {
  return (
    <>
      {timesOf(report).map(({ words, at, after, late }) => (
        <p
          key={words}
          className={cn("text-sm font-medium", late && "text-destructive")}
        >
          {words} <LocalDate value={at} format="cardTime" />
          {after && `. ${after}`}
        </p>
      ))}
      {aboutChild(report) && (
        <div className="space-y-1 text-sm">
          <p>
            <WithLinks text={CHILD_POLICE} />
          </p>
          <p className="text-muted-foreground">{reportNumber(report.path)}</p>
        </div>
      )}
    </>
  );
}

/** Pictures that nobody should come upon: there after a tap, straight from where they are kept. */
function Covered({ report }: { report: ShownReport }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? EyeOff : Eye;
  return (
    <div className="space-y-3">
      <Button
        size="sm"
        variant="soft"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon aria-hidden="true" />
        {coverWords(report, open)}
      </Button>
      {open &&
        report.covered.map(({ link, up }) => (
          <figure key={link} className="space-y-1 text-sm">
            <AvatarPhoto
              src={link}
              alt="The reported picture"
              className="max-h-80 min-h-24 min-w-24 max-w-full rounded-lg bg-muted"
              fallback={<p>{NOT_LOADED}</p>}
            />
            <figcaption className="text-muted-foreground">
              {whereItIs(up)}
            </figcaption>
          </figure>
        ))}
    </div>
  );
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
      <Pressing report={report} />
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
      {report.covered.length > 0 && <Covered report={report} />}
      {report.done.map((done) => (
        <p key={done.at} className="text-sm text-muted-foreground wrap-anywhere">
          {doneOf(done)} by {done.by}, <LocalDate value={done.at} format="cardTime" />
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
