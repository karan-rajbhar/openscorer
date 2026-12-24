"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { BatIcon } from "~/components/ds/bat-icon";
import { PlayerLink } from "~/components/ds/player-link";
import type { DismissalDetail } from "~/lib/dismissal-detail";
import { useMediaQuery } from "~/lib/hooks/useMediaQuery";
import { useWidth } from "~/lib/hooks/useWidth";
import { cn } from "~/lib/utils";

import { figCell, figHead, figTable } from "./fig-table";

// Re-exported for client code; server components import ./fig-table directly.
export { figCell, figHead, figTable };

/**
 * Card with a title row ("Mumbai Strikers innings  182/4 (20)"). `quietTitle`
 * leaves the row to screen readers on phones, for a table whose first column
 * already says what it is.
 */
export function TableCard({
  title,
  aside,
  quietTitle = false,
  className,
  children,
}: {
  title: React.ReactNode;
  aside?: React.ReactNode;
  quietTitle?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl bg-card shadow-soft ring-1 ring-border/40 dark:ring-border",
        className,
      )}
    >
      <header
        className={cn(
          "flex items-center justify-between gap-3 border-b border-border px-4 py-3",
          quietTitle && "max-md:sr-only",
        )}
      >
        <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
          {title}
        </h3>
        {aside && (
          <div className="shrink-0 font-score text-sm tabular-nums text-muted-foreground">
            {aside}
          </div>
        )}
      </header>
      {/* relative: the headings' visually hidden labels (absolute) stay
          in this scroll box, not in the page's width (M15). */}
      <div className="@container/table relative overflow-x-auto">
        {children}
      </div>
    </section>
  );
}

/**
 * A column heading: its short form, what it stands for, and classes for
 * its heading (a column dropped on narrow phones).
 */
export type Column = readonly [short: string, full?: string, className?: string];

/** `dense` tables' tighter rows, on phones only. */
const denseHead = "max-md:[&>th]:py-1";
const denseCell = "max-md:py-1";

/**
 * Below 360px the strike rate goes (Stats has it), so names keep their
 * room, and the sixes column closes the row (M7).
 */
const NARROW = "(max-width: 359px)";
const NARROW_DROP = "max-[359px]:hidden";
const NARROW_LAST = "max-[359px]:pr-4";

const BATTING_COLUMNS: readonly Column[] = [
  ["Batter"],
  ["R", "Runs"],
  ["B", "Balls"],
  ["4s", "Fours"],
  ["6s", "Sixes", NARROW_LAST],
  ["SR", "Strike rate", NARROW_DROP],
];
const BOWLING_COLUMNS: readonly Column[] = [
  ["Bowler"],
  ["O", "Overs"],
  ["M", "Maidens"],
  ["R", "Runs"],
  ["W", "Wickets"],
  ["Econ", "Economy"],
];
const BOWLING_DETAIL_COLUMNS: readonly Column[] = [
  ["0s", "Dot balls"],
  ["4s", "Fours"],
  ["6s", "Sixes"],
  ["Wd", "Wides"],
  ["Nb", "No-balls"],
];

/**
 * A short heading ("SR") that screen readers read in full ("Strike rate")
 * and a pointer shows on hover.
 */
export function Abbr({ short, full }: { short: string; full?: string }) {
  if (!full) return <>{short}</>;
  return (
    <>
      <abbr title={full} aria-hidden="true" className="no-underline">
        {short}
      </abbr>
      <span className="sr-only">{full}</span>
    </>
  );
}

/**
 * A figure that reached a milestone (50 / 100 runs, 3 / 5 wickets) on a
 * soft chip, the bigger one solid; anything else plain. `bare`: in the
 * chip's colour without it, where the names need the room.
 */
export function Milestone({
  value,
  soft,
  solid,
  bare = false,
}: {
  value: number;
  soft: number;
  solid: number;
  bare?: boolean;
}) {
  if (value < soft) return <>{value}</>;
  if (bare) return <span className="text-link">{value}</span>;
  return (
    <span
      className={cn(
        "inline-flex min-w-7 justify-center rounded-full px-1.5 py-0.5",
        value >= solid
          ? "bg-primary text-primary-foreground"
          : "bg-primary-soft text-primary-soft-foreground",
      )}
    >
      {value}
    </span>
  );
}

function HeadRow({
  columns,
  className,
}: {
  columns: readonly Column[];
  className?: string;
}) {
  return (
    <tr className={className}>
      {columns.map(([short, full, cls], i) => (
        <th key={`${short}-${i}`} scope="col" className={cn(figHead, cls)}>
          <Abbr short={short} full={full} />
        </th>
      ))}
    </tr>
  );
}

export type BatterFigures = {
  name: string;
  /** The player's profile: the name opens it. */
  href?: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
};

export type BowlerFigures = {
  name: string;
  /** The player's profile: the name opens it. */
  href?: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
  /** The detailed card's extra columns (null: not known, shown "–"). */
  dots?: number | null;
  fours?: number | null;
  sixes?: number | null;
  wides?: number;
  noBalls?: number;
};

/** Two tables side by side need this much: a name and its figures each. */
const CREASE_SPLIT = 720;

/**
 * The batters' rows over the bowlers', figure under figure, or, given the
 * width, beside each other, so a name is next to its figures and not a
 * screen away from them. `footer` goes under the bowlers there, else under
 * both.
 */
function BatAndBall({
  batting,
  bowling,
  dense = false,
  footer,
  className,
}: {
  batting: React.ReactNode;
  bowling: React.ReactNode;
  dense?: boolean;
  footer?: React.ReactNode;
  className?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const split =
    Boolean(bowling) && Boolean(batting) && (width ?? 0) >= CREASE_SPLIT;
  // Below 360px each has a table of its own: in one, the economy's column
  // would keep the room that the strike rate leaves to the batters' names.
  const narrow = useMediaQuery(NARROW);
  const head = dense ? denseHead : undefined;
  const bat = batting && (
    <>
      <thead>
        <HeadRow columns={BATTING_COLUMNS} className={head} />
      </thead>
      <tbody>{batting}</tbody>
    </>
  );
  const ball = bowling && (
    <tbody>
      <HeadRow
        columns={BOWLING_COLUMNS}
        className={cn(head, batting && !split && "border-t border-border")}
      />
      {bowling}
    </tbody>
  );
  const table = (body: React.ReactNode) =>
    body && <table className={figTable}>{body}</table>;
  return (
    <div ref={ref} className={className}>
      {split ? (
        <div className="grid grid-cols-2 divide-x divide-border">
          <div className="@container/table relative min-w-0">
            {table(bat)}
          </div>
          <div className="relative flex min-w-0 flex-col">
            {table(ball)}
            {footer && (
              <div className="flex flex-1 items-center border-t border-border px-4 py-1 *:min-w-0 *:flex-1">
                {footer}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="@container/table relative overflow-x-auto">
            {narrow ? (
              <>
                {table(bat)}
                {table(ball)}
              </>
            ) : (
              table(
                <>
                  {bat}
                  {ball}
                </>,
              )
            )}
          </div>
          {footer && (
            <div className="border-t border-border px-4 py-3">{footer}</div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Who is in: the two batters (the striker's bat in colour) and the bowler.
 * `footer`: this over.
 */
export function CreaseTable({
  batters,
  strikerName,
  bowler,
  footer,
  className,
}: {
  batters: readonly BatterFigures[];
  strikerName?: string;
  bowler?: BowlerFigures;
  footer?: React.ReactNode;
  className?: string;
}) {
  const batting = batters.map((b) => (
    <tr key={b.name} className="border-t border-border">
      <th
        scope="row"
        className={cn(
          figCell,
          "relative max-w-0 font-sans font-medium text-foreground",
        )}
      >
        <span className="flex items-center gap-1.5">
          {/* The narrowest phones keep the room for the name. */}
          <BatIcon
            facing={b.name === strikerName}
            className="max-[359px]:hidden"
          />
          <span className="truncate">
            <PlayerLink name={b.name} href={b.href} stretch />
            {b.name === strikerName && (
              <>
                <span aria-hidden="true" className="min-[360px]:hidden">
                  {" "}
                  *
                </span>
                <span className="sr-only"> (on strike)</span>
              </>
            )}
          </span>
        </span>
      </th>
      <td className={cn(figCell, "font-semibold text-foreground")}>
        {b.runs}
      </td>
      <td className={figCell}>{b.balls}</td>
      <td className={figCell}>{b.fours}</td>
      <td className={cn(figCell, NARROW_LAST)}>{b.sixes}</td>
      <td className={cn(figCell, NARROW_DROP, "text-muted-foreground")}>
        {b.strikeRate}
      </td>
    </tr>
  ));
  return (
    <BatAndBall
      batting={batting.length > 0 && batting}
      bowling={bowler && <BowlerRow {...bowler} />}
      footer={footer}
      className={className}
    />
  );
}

/**
 * Who did most in an innings: the batters with how they got out, then the
 * bowlers who bowled at them, in the columns of the full cards. Fifties and
 * hauls are in the link colour.
 */
export function BestFigures({
  batters,
  bowlers,
  className,
}: {
  batters: readonly BatterRow[];
  bowlers: readonly BowlerFigures[];
  className?: string;
}) {
  return (
    <BatAndBall
      dense
      batting={
        batters.length > 0 && (
          <BatterRows rows={batters} milestones expandable={false} dense best />
        )
      }
      bowling={
        bowlers.length > 0 &&
        bowlers.map((b) => (
          <BowlerRow key={b.name} {...b} dense best />
        ))
      }
      className={className}
    />
  );
}

/**
 * A name among figures: cut on one line, or, among the few of
 * {@link BestFigures}, on two if it needs them.
 */
const nameLine = (best: boolean) =>
  best ? "line-clamp-2 wrap-break-word leading-snug" : "block truncate";

function BowlerRow({
  detailed = false,
  dense = false,
  best = false,
  ...b
}: BowlerFigures & {
  detailed?: boolean;
  dense?: boolean;
  /** One of {@link BestFigures}. */
  best?: boolean;
}) {
  const known = (v: number | null | undefined) => (v == null ? "–" : v);
  const cell = cn(figCell, dense && denseCell);
  return (
    <tr className="border-t border-border">
      <th
        scope="row"
        className={cn(cell, "relative max-w-0 font-sans font-medium text-foreground")}
      >
        <span className={nameLine(best)}>
          <PlayerLink name={b.name} href={b.href} stretch />
        </span>
      </th>
      <td className={cell}>{b.overs}</td>
      <td className={cell}>{b.maidens}</td>
      <td className={cell}>{b.runs}</td>
      <td className={cn(cell, "font-semibold text-foreground")}>
        {detailed || best ? (
          <Milestone value={b.wickets} soft={3} solid={5} bare={best} />
        ) : (
          b.wickets
        )}
      </td>
      <td className={cn(cell, "text-muted-foreground")}>{b.economy}</td>
      {detailed && (
        <>
          <td className={cell}>{known(b.dots)}</td>
          <td className={cell}>{known(b.fours)}</td>
          <td className={cell}>{known(b.sixes)}</td>
          <td className={cell}>{b.wides ?? 0}</td>
          <td className={cell}>{b.noBalls ?? 0}</td>
        </>
      )}
    </tr>
  );
}

function BattingTotals({
  extras,
  total,
  dense,
}: {
  extras: { total: number; detail: string };
  total: { label: string; runRate: string };
  dense: boolean;
}) {
  const cell = cn(figCell, dense && denseCell);
  return (
    <tfoot>
      <tr className="border-t border-border">
        <th
          scope="row"
          className={cn(cell, "font-sans font-normal text-muted-foreground")}
        >
          Extras{" "}
          {/* Each "nb 2" kept whole, the lines balanced (M12). */}
          <span className="text-balance text-xs">
            {extras.detail.replace(/([a-z]+) (\d+)/g, "$1\u00a0$2")}
          </span>
        </th>
        <td className={cn(cell, "font-semibold text-foreground")}>
          {extras.total}
        </td>
        <td colSpan={4} />
      </tr>
      <tr className="border-t border-border bg-muted/50">
        <th
          scope="row"
          className={cn(cell, "font-sans font-semibold text-foreground")}
        >
          Total
        </th>
        <td colSpan={5} className={cn(cell, "text-foreground")}>
          <span className="whitespace-nowrap font-semibold">{total.label}</span>{" "}
          {/* Wraps whole under the total: never widens the table. */}
          <span className="ml-1 inline-block whitespace-nowrap text-xs text-muted-foreground">
            Run rate {total.runRate}
          </span>
        </td>
      </tr>
    </tfoot>
  );
}

export type BatterRow = BatterFigures & {
  dismissal: string;
  notOut?: boolean;
  /** How the wicket fell: opens under the row when the card is expandable. */
  detail?: DismissalDetail | null;
};

function DismissalPanel({ detail }: { detail: DismissalDetail }) {
  return (
    <div className="space-y-0.5 rounded-lg bg-muted/60 px-3 py-2 text-left font-sans">
      <p className="text-sm text-foreground">
        <span className="mr-2 font-score text-xs tabular-nums text-muted-foreground">
          {detail.over}
        </span>
        {detail.headline}
      </p>
      <p className="text-sm font-medium text-wicket">{detail.outcome}</p>
      <p className="font-score text-xs tabular-nums text-muted-foreground">
        {detail.score}
      </p>
    </div>
  );
}

/** The dismissal under a name: a button when it has a detail to open. */
function DismissalLine({
  row: r,
  panelId,
  isOpen,
  onToggle,
  dense,
}: {
  row: BatterRow;
  panelId: string;
  isOpen: boolean;
  onToggle: (() => void) | null;
  dense: boolean;
}) {
  if (!onToggle) {
    return (
      <span
        className={cn(
          "block text-xs",
          r.notOut ? "font-medium text-success" : "text-muted-foreground",
        )}
      >
        {r.dismissal}
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls={panelId}
      onClick={onToggle}
      className={cn(
        "-ml-1.5 mt-0.5 flex min-h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        // 24px: the smallest target that still suits a thumb (WCAG 2.5.8).
        dense && "max-md:mt-0 max-md:min-h-6",
      )}
    >
      <ChevronDown
        className={cn(
          "h-3.5 w-3.5 shrink-0 transition-transform motion-reduce:transition-none",
          isOpen && "rotate-180",
        )}
        aria-hidden="true"
      />
      {/* The whole dismissal, on two lines if it needs them. */}
      <span className="min-w-0 text-pretty">{r.dismissal}</span>
    </button>
  );
}

/** A batter's name, dismissal (unless it has a row of its own) and figures. */
function BatterFiguresRow({
  row: r,
  cell,
  milestones,
  dismissal,
  best,
  onToggle,
}: {
  row: BatterRow;
  cell: string;
  milestones: boolean;
  dismissal: React.ReactNode;
  /** One of {@link BestFigures}: the link takes the taps of its cell. */
  best: boolean;
  /** Opens the dismissal's detail: a tap anywhere on the row does (M9). */
  onToggle?: (() => void) | null;
}) {
  return (
    <tr
      className={cn("border-t border-border", onToggle && "cursor-pointer")}
      // The button under the name stays the control for keyboards and
      // screen readers; the row is a bigger target for a thumb. Links and
      // buttons in it keep their own taps.
      onClick={
        onToggle
          ? (e) => {
              if ((e.target as HTMLElement).closest("a, button")) return;
              onToggle();
            }
          : undefined
      }
    >
      <th
        scope="row"
        className={cn(
          cell,
          "max-w-0 text-left font-sans font-normal",
          best && "relative",
        )}
      >
        {/* Given the width, how they were out goes beside the name: one line
            a batter, and no empty stretch before the figures. */}
        <div className="@xl/table:flex @xl/table:items-center @xl/table:gap-4">
          <span
            className={cn(
              nameLine(best),
              "font-medium text-foreground @xl/table:w-2/5 @xl/table:shrink-0",
            )}
          >
            <PlayerLink name={r.name} href={r.href} stretch={best} />
          </span>
          {dismissal && (
            <div className="@xl/table:min-w-0 @xl/table:flex-1">
              {dismissal}
            </div>
          )}
        </div>
      </th>
      <td className={cn(cell, "font-semibold text-foreground")}>
        {milestones ? (
          <Milestone value={r.runs} soft={50} solid={100} bare={best} />
        ) : (
          r.runs
        )}
      </td>
      <td className={cell}>{r.balls}</td>
      <td className={cell}>{r.fours}</td>
      <td className={cn(cell, NARROW_LAST)}>{r.sixes}</td>
      <td className={cn(cell, NARROW_DROP, "text-muted-foreground")}>
        {r.strikeRate}
      </td>
    </tr>
  );
}

/**
 * The batters in order. A dismissal with a `detail` is a button that opens
 * how it happened in a row under the batter; several can be open at once.
 */
function BatterRows({
  rows,
  milestones,
  expandable,
  dense,
  best = false,
}: {
  rows: readonly BatterRow[];
  milestones: boolean;
  expandable: boolean;
  dense: boolean;
  best?: boolean;
}) {
  const [open, setOpen] = React.useState<ReadonlySet<string>>(new Set());
  const base = React.useId();
  // Below 360px the dismissal takes a row of its own under the figures,
  // so names keep their room and it never wraps a word to a line (M7).
  const narrow = useMediaQuery(NARROW);
  const cell = cn(figCell, dense && denseCell, narrow && "pb-0.5");
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <>
      {rows.map((r, i) => {
        const panelId = `${base}-${i}`;
        const detail = expandable ? r.detail : null;
        const isOpen = open.has(r.name);
        const dismissal = (
          <DismissalLine
            row={r}
            panelId={panelId}
            isOpen={isOpen}
            onToggle={detail ? () => toggle(r.name) : null}
            dense={dense}
          />
        );
        return (
          <React.Fragment key={r.name}>
            <BatterFiguresRow
              row={r}
              cell={cell}
              milestones={milestones}
              dismissal={narrow ? null : dismissal}
              best={best}
              onToggle={detail ? () => toggle(r.name) : null}
            />
            {narrow && (
              <tr
                className={cn(detail && "cursor-pointer")}
                onClick={
                  detail
                    ? (e) => {
                        if ((e.target as HTMLElement).closest("a, button")) return;
                        toggle(r.name);
                      }
                    : undefined
                }
              >
                <td
                  colSpan={BATTING_COLUMNS.length}
                  className={cn("px-4 pb-2.5 text-left", dense && "pb-1")}
                >
                  {dismissal}
                </td>
              </tr>
            )}
            {detail && (
              <tr id={panelId} hidden={!isOpen}>
                <td colSpan={BATTING_COLUMNS.length} className="px-4 pb-3 pt-0">
                  <DismissalPanel detail={detail} />
                </td>
              </tr>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

/**
 * A side's batting: dismissal under each name, extras, total, yet to bat.
 * `milestones` puts fifties and hundreds on a chip; `note` is a line under
 * the total ("12 fours and 3 sixes: 66 runs"). `dense` fits more of the card
 * on a phone: tighter rows, no title row (the first column names the table).
 */
export function BattingCard({
  title,
  score,
  rows,
  extras,
  total,
  didNotBat,
  didNotBatLabel = "Yet to bat",
  milestones = false,
  expandable = false,
  dense = false,
  note,
  className,
}: {
  title: React.ReactNode;
  score?: React.ReactNode;
  rows: readonly BatterRow[];
  extras: { total: number; detail: string };
  total: { label: string; runRate: string };
  didNotBat?: readonly string[];
  didNotBatLabel?: string;
  milestones?: boolean;
  /** Each dismissal with a `detail` opens under its row (not in print). */
  expandable?: boolean;
  dense?: boolean;
  note?: React.ReactNode;
  className?: string;
}) {
  return (
    <TableCard
      title={title}
      aside={score}
      quietTitle={dense}
      className={className}
    >
      <table className={figTable}>
        <thead>
          <HeadRow
            columns={BATTING_COLUMNS}
            className={dense ? denseHead : undefined}
          />
        </thead>
        <tbody>
          <BatterRows
            rows={rows}
            milestones={milestones}
            expandable={expandable}
            dense={dense}
          />
        </tbody>
        <BattingTotals extras={extras} total={total} dense={dense} />
      </table>
      {note && (
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          {note}
        </p>
      )}
      {didNotBat && didNotBat.length > 0 && (
        <p
          className={cn(
            "border-t border-border px-4 py-3 text-xs text-muted-foreground",
            dense && "max-md:py-2",
          )}
        >
          <span className="font-medium text-foreground">
            {didNotBatLabel}:{" "}
          </span>
          {didNotBat.join(", ")}
        </p>
      )}
    </TableCard>
  );
}

/**
 * A side's bowling figures; `detailed` adds dot balls, fours, sixes, wides
 * and no-balls, and puts 3- and 5-wicket hauls on a chip. `dense`: as on
 * {@link BattingCard}.
 */
export function BowlingCard({
  title,
  rows,
  detailed = false,
  dense = false,
  className,
}: {
  title: React.ReactNode;
  rows: readonly BowlerFigures[];
  detailed?: boolean;
  dense?: boolean;
  className?: string;
}) {
  return (
    <TableCard title={title} quietTitle={dense} className={className}>
      <table className={figTable}>
        <thead>
          <HeadRow
            columns={
              detailed
                ? [...BOWLING_COLUMNS, ...BOWLING_DETAIL_COLUMNS]
                : BOWLING_COLUMNS
            }
            className={dense ? denseHead : undefined}
          />
        </thead>
        <tbody>
          {rows.map((r) => (
            <BowlerRow key={r.name} {...r} detailed={detailed} dense={dense} />
          ))}
        </tbody>
      </table>
    </TableCard>
  );
}

/**
 * Fall of wickets as a wrapping list: "3-61 Kohli, 7.4 ov". `dense` runs it
 * on as a sentence on phones, as a printed scorecard does.
 */
export function FallOfWickets({
  wickets,
  dense = false,
  className,
}: {
  wickets: readonly { score: string; name: string; over: string }[];
  dense?: boolean;
  className?: string;
}) {
  return (
    <ol
      className={cn(
        dense ? "leading-5 md:flex md:flex-wrap md:gap-2" : "flex flex-wrap gap-2",
        className,
      )}
    >
      {wickets.map((w) => (
        <li
          key={w.score}
          className={cn(
            "text-xs",
            dense
              ? "inline after:content-[',_'] last:after:content-none md:inline-flex md:items-baseline md:gap-1.5 md:rounded-full md:bg-muted md:px-3 md:py-1.5 md:after:content-none"
              : "inline-flex items-baseline gap-1.5 rounded-full bg-muted px-3 py-1.5",
          )}
        >
          <span className="whitespace-nowrap font-score font-semibold tabular-nums text-foreground">
            {w.score}
          </span>{" "}
          <span className="text-foreground">{w.name}</span>{" "}
          <span className="whitespace-nowrap font-score tabular-nums text-muted-foreground">
            {w.over} ov
          </span>
        </li>
      ))}
    </ol>
  );
}
