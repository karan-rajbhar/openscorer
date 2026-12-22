import * as React from "react";
import { Shield } from "lucide-react";
import { BrandMark, BrandWordmark } from "~/components/brand";
import { TeamCrest } from "~/components/ds/avatar";
import { Chip } from "~/components/ds/chip";
import { LocalDate } from "~/components/ds/local-date";
import { StatTile } from "~/components/ds/stat-tile";
import { formatAmount, type AmountStyle } from "~/lib/auction/format";
import {
  planSheets,
  type AuctionReport,
  type ReportRow,
  type ReportTeam,
  type ReportTrade,
  type ReportUnsold,
  type SheetLimits,
} from "~/lib/auction/report";
import { cn } from "~/lib/utils";
import { sheetsOfRows } from "./club-stats-report-view";
import { ReportFooter } from "./report-sections";
import { ReportToolbar } from "./report-toolbar";

/** A4 sheets with a 10 mm margin; backgrounds (tiles, the footer) print too. */
const PRINT_CSS = `@page { size: A4 portrait; margin: 10mm; }
@media print { html, body { background: #fff !important; } }`;

/*
 * Sheets. The PDF draws each `.report-page` as one picture and cuts it into
 * A4 sheets between blocks (`data-keep-whole`: a squad is never cut), so
 * the blocks after the summary (each squad, the unsold list, the trades,
 * the link) are planned onto sheets by their estimated heights, and a page
 * is given a few sheets at most: a phone cannot draw a very tall picture.
 * Measured on a rendered report at the PDF's width (820 px): a row is 29
 * px (49 when a name wraps), a block's title and column heads 62, the
 * link's footer 136, and a sheet holds 1,115 px under its running header.
 * The PDF cuts by what it measures, not by this plan: where an estimate is
 * off, a block moves to the next sheet whole.
 */
export const ROW_PX = 29;
export const TITLE_PX = 62;
const NOTE_PX = 24;
const FOOTER_PX = 140;
/** What a sheet holds, and the sheets one page may run to. */
export const SHEETS: SheetLimits = { sheet: 1100, gap: 24, perPage: 3 };
/** Players in one block of a squad: a longer squad continues in the next. */
export const SQUAD_ROWS = 32;
/** The unsold list is two columns of this many. */
const UNSOLD_ROWS = 2 * SQUAD_ROWS;
/** Rows in one block of trades. */
const TRADE_ROWS = 30;

/*
 * Columns have fixed widths, so every squad's table lines up with the next
 * and the price sits right beside the name (a phone that pinches the PDF
 * shows half a sheet). The widest table (name, price, role, category,
 * joined: 712 px) fits a printed A4 sheet's 718 px.
 */
/** A head cell; the first (the name) is left-aligned. */
const HEAD =
  "border-b border-border pb-1 pt-1.5 pl-3 text-right text-[0.6875rem] font-semibold text-muted-foreground first:pl-0 first:text-left";
/** A figure cell. */
const FIG =
  "whitespace-nowrap py-1 pl-3 text-right font-score text-[0.8125rem] text-foreground";
/** A cell of words (a role, a team). */
const WORDS = "py-1 pl-3 text-left text-[0.8125rem] text-muted-foreground";
/** The name cell: it never collapses, and a long name wraps. */
const NAME = "min-w-[9rem] py-1 pr-2 text-left font-medium text-foreground";
const ROW = "border-b border-border";
/** Two halves side by side from `md` up and on paper. */
const HALVES = "grid gap-x-6 gap-y-4 md:grid-cols-2 print:grid-cols-2";

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * A block's title over a firm rule, with its totals on the right, or under
 * the title where the two do not fit one line (a phone's screen).
 */
function BlockHead({
  title,
  aside,
  crest,
}: {
  title: string;
  aside?: React.ReactNode;
  crest?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t-[1.5px] border-foreground pt-1.5">
      <span className="flex min-w-0 items-center gap-2">
        {crest}
        <h3 className="min-w-0 break-words text-sm font-semibold text-foreground">
          {title}
        </h3>
      </span>
      {aside && (
        <span className="font-score text-xs tabular-nums text-muted-foreground">
          {aside}
        </span>
      )}
    </header>
  );
}

/**
 * The name that starts a row, numbered in a squad. It wraps (the PDF cannot
 * clip text), a numbered one under its own first line, not the number.
 */
function NameCell({
  n,
  name,
  className = "w-56",
}: {
  n?: number;
  name: string;
  /** Its width. */
  className?: string;
}) {
  return (
    <th scope="row" className={cn(NAME, n !== undefined && "pl-8", className)}>
      {n !== undefined && (
        <span className="-ml-8 mr-2 inline-block w-6 font-score text-xs font-semibold text-muted-foreground">
          {n}
        </span>
      )}
      <span className="min-w-0 break-words">{name}</span>
    </th>
  );
}

/** A column head; one over `words` is left-aligned. */
type Head = readonly [text: string, words?: boolean];

function Table({
  label,
  head,
  children,
}: {
  label: string;
  head: readonly Head[];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table
        aria-label={label}
        className="border-collapse text-sm tabular-nums"
      >
        <thead>
          <tr>
            {head.map(([text, words]) => (
              <th
                key={text}
                scope="col"
                className={cn(HEAD, words && "text-left")}
              >
                {text}
              </th>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

/** What the report's blocks need to know of the auction. */
type Look = Pick<AuctionReport, "style" | "has_roles" | "has_categories">;

/** A block of the report after the summary: it is never cut. */
type Content =
  | {
      kind: "squad";
      team: ReportTeam;
      rows: readonly ReportRow[];
      /** The number of its first row. */
      from: number;
      continued: boolean;
      /** The squad's last block says what trades did to the spending. */
      last: boolean;
    }
  | {
      kind: "unsold";
      rows: readonly ReportUnsold[];
      total: number;
      continued: boolean;
    }
  | {
      kind: "trades";
      trades: readonly (ReportTrade & { n: number })[];
      total: number;
      continued: boolean;
    };

/**
 * What the sheets are planned in: a block, the last one with the link to
 * the board under it, or (`content` null) the link on its own.
 */
interface Block {
  content: Content | null;
  link: boolean;
}

const whole = <T,>(rows: readonly T[], size: number) =>
  sheetsOfRows(rows, { first: size, max: size, last: size, only: size });

function squadBlocks(team: ReportTeam): Content[] {
  const chunks = whole(team.rows, SQUAD_ROWS);
  let from = 1;
  return chunks.map((rows, i) => {
    const block: Content = {
      kind: "squad",
      team,
      rows,
      from,
      continued: i > 0,
      last: i === chunks.length - 1,
    };
    from += rows.length;
    return block;
  });
}

function unsoldBlocks(unsold: readonly ReportUnsold[]): Content[] {
  if (unsold.length === 0) return [];
  return whole(unsold, UNSOLD_ROWS).map((rows, i) => ({
    kind: "unsold",
    rows,
    total: unsold.length,
    continued: i > 0,
  }));
}

function tradeBlocks(trades: readonly ReportTrade[]): Content[] {
  const blocks: (ReportTrade & { n: number })[][] = [];
  let rows = 0;
  trades.forEach((trade, i) => {
    const size = 1 + trade.lines.length;
    if (blocks.length === 0 || rows + size > TRADE_ROWS) {
      blocks.push([]);
      rows = 0;
    }
    blocks.at(-1)!.push({ ...trade, n: i + 1 });
    rows += size;
  });
  return blocks.map((chunk, i) => ({
    kind: "trades",
    trades: chunk,
    total: trades.length,
    continued: i > 0,
  }));
}

/** A block's height on the sheet, estimated (CSS px). */
function contentHeight(content: Content): number {
  switch (content.kind) {
    case "squad": {
      const note = content.last && content.team.paid_in_trades !== 0;
      return (
        TITLE_PX +
        Math.max(1, content.rows.length) * ROW_PX +
        (note ? NOTE_PX : 0)
      );
    }
    case "unsold":
      return TITLE_PX + Math.ceil(content.rows.length / 2) * ROW_PX;
    case "trades":
      return (
        TITLE_PX +
        content.trades.reduce((n, t) => n + 1 + t.lines.length, 0) * ROW_PX
      );
  }
}

function heightOf({ content, link }: Block): number {
  if (!content) return FOOTER_PX;
  return contentHeight(content) + (link ? SHEETS.gap + FOOTER_PX : 0);
}

/**
 * Everything after the summary, in reading order. The link to the board
 * closes the report on the last block's sheet (the two are kept together,
 * so no sheet holds the link alone) unless that block fills a sheet itself.
 */
function blocksOf(report: AuctionReport): Block[] {
  const blocks: Block[] = [
    ...report.teams.flatMap(squadBlocks),
    ...unsoldBlocks(report.unsold),
    ...tradeBlocks(report.trades),
  ].map((content) => ({ content, link: false }));
  const last = blocks.at(-1);
  if (last && heightOf({ ...last, link: true }) <= SHEETS.sheet) {
    last.link = true;
  } else {
    blocks.push({ content: null, link: true });
  }
  return blocks;
}

function squadColumns(look: Look): Head[] {
  const head: Head[] = [["Player"], ["Price"]];
  if (look.has_roles) head.push(["Role", true]);
  if (look.has_categories) head.push(["Category", true]);
  head.push(["Joined", true]);
  return head;
}

/** What trades did to a team's spending, in a sentence; nothing if nothing. */
function TradeNote({ team, style }: { team: ReportTeam; style: AmountStyle }) {
  const paid = team.paid_in_trades;
  if (paid === 0) return null;
  const amount = (
    <span className="font-score tabular-nums">
      {formatAmount(Math.abs(paid), style)}
    </span>
  );
  return (
    <p className="pt-1 text-xs text-muted-foreground">
      {paid > 0 ? (
        <>Spent includes {amount} paid to other teams in trades.</>
      ) : (
        <>Spent is less the {amount} received from other teams in trades.</>
      )}
    </p>
  );
}

/** One team's squad: who, for how much, and how each player joined. */
function SquadBlock({
  block,
  look,
}: {
  block: Extract<Content, { kind: "squad" }>;
  look: Look;
}) {
  const { team, rows } = block;
  const name = team.team.name;
  return (
    <section
      data-sheet-label={name}
      data-keep-whole=""
      className="break-inside-avoid"
    >
      <BlockHead
        title={block.continued ? `${name} (continued)` : name}
        crest={
          <TeamCrest
            name={name}
            shortName={team.team.short_name}
            logoUrl={team.team.logo_url}
            size="xs"
          />
        }
        aside={
          block.continued ? undefined : (
            <>
              {plural(team.count, "player", "players")} · Spent{" "}
              {formatAmount(team.spent, look.style)} · Left{" "}
              {formatAmount(team.left, look.style)}
            </>
          )
        }
      />
      {rows.length === 0 ? (
        <p className="py-1 text-sm text-muted-foreground">No players yet.</p>
      ) : (
        <Table label={`${name}: squad`} head={squadColumns(look)}>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={ROW}>
                <NameCell n={block.from + i} name={r.name} />
                <td className={cn(FIG, "w-[6.5rem] text-sm font-semibold")}>
                  {formatAmount(r.price, look.style)}
                </td>
                {look.has_roles && (
                  <td className={cn(WORDS, "w-[6.25rem] whitespace-nowrap")}>
                    {r.role ?? "—"}
                  </td>
                )}
                {look.has_categories && (
                  <td className={cn(WORDS, "w-[7.5rem] break-words")}>
                    {r.category ?? "—"}
                  </td>
                )}
                <td className={cn(WORDS, "w-[10.25rem] whitespace-nowrap")}>
                  {r.joined}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {block.last && <TradeNote team={team} style={look.style} />}
    </section>
  );
}

function UnsoldTable({ rows }: { rows: readonly ReportUnsold[] }) {
  return (
    <Table label="Unsold players" head={[["Player"], ["Times brought up"]]}>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={ROW}>
            <NameCell name={r.name} className="w-52" />
            <td className={cn(FIG, "w-28")}>{r.rounds}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/** Who went unsold, in two columns: a name and a figure fit half a sheet. */
function UnsoldBlock({
  block,
}: {
  block: Extract<Content, { kind: "unsold" }>;
}) {
  const half = Math.ceil(block.rows.length / 2);
  const columns = [block.rows.slice(0, half), block.rows.slice(half)];
  return (
    <section
      data-sheet-label="Unsold players"
      data-keep-whole=""
      className="break-inside-avoid"
    >
      <BlockHead
        title={
          block.continued ? "Unsold players (continued)" : "Unsold players"
        }
        aside={
          block.continued ? undefined : plural(block.total, "player", "players")
        }
      />
      <div className={HALVES}>
        {columns.map(
          (rows, i) => rows.length > 0 && <UnsoldTable key={i} rows={rows} />,
        )}
      </div>
    </section>
  );
}

/** Players who changed teams after the bidding, and what was paid. */
function TradesBlock({
  block,
  style,
}: {
  block: Extract<Content, { kind: "trades" }>;
  style: AmountStyle;
}) {
  return (
    <section
      data-sheet-label="Trades"
      data-keep-whole=""
      className="break-inside-avoid"
    >
      <BlockHead
        title={block.continued ? "Trades (continued)" : "Trades"}
        aside={
          block.continued ? undefined : plural(block.total, "trade", "trades")
        }
      />
      <Table
        label="Trades"
        head={[["Moved"], ["From", true], ["To", true], ["Payment"]]}
      >
        {block.trades.map((trade) => (
          <tbody key={trade.id}>
            <tr className={ROW}>
              <th
                colSpan={4}
                scope="rowgroup"
                className="py-1 text-left text-xs font-semibold text-muted-foreground"
              >
                {/* No wider than the columns: a long note wraps. */}
                <span className="block max-w-[38rem] break-words">
                  Trade {trade.n} ·{" "}
                  <LocalDate value={trade.at} format="short" />
                  {trade.note && (
                    <span className="font-normal"> · {trade.note}</span>
                  )}
                </span>
              </th>
            </tr>
            {trade.lines.map((line, i) => (
              <tr key={i} className={ROW}>
                <NameCell
                  name={line.kind === "player" ? line.name : "Payment"}
                />
                <td className={cn(WORDS, "w-40 break-words")}>{line.from}</td>
                <td className={cn(WORDS, "w-40 break-words")}>{line.to}</td>
                <td className={cn(FIG, "w-[6.5rem]")}>
                  {line.kind === "payment"
                    ? formatAmount(line.amount, style)
                    : ""}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </Table>
    </section>
  );
}

/** Every team in one table: its players, and its purse spent and left. */
function TeamsTable({ report }: { report: AuctionReport }) {
  return (
    <section data-keep-whole="" className="break-inside-avoid">
      <BlockHead
        title="Teams"
        aside={`Purse ${formatAmount(report.purse, report.style)} each`}
      />
      <Table label="Teams" head={[["Team"], ["Players"], ["Spent"], ["Left"]]}>
        <tbody>
          {report.teams.map((t) => (
            <tr key={t.team.id} className={ROW}>
              <NameCell name={t.team.name} />
              <td className={cn(FIG, "w-20")}>{t.count}</td>
              <td className={cn(FIG, "w-32 text-sm font-semibold")}>
                {formatAmount(t.spent, report.style)}
              </td>
              <td className={cn(FIG, "w-32")}>
                {formatAmount(t.left, report.style)}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}

function BiggestBuys({ report }: { report: AuctionReport }) {
  if (report.top_buys.length === 0) return null;
  return (
    <section data-keep-whole="" className="break-inside-avoid">
      <BlockHead title="Biggest buys" />
      <Table
        label="Biggest buys"
        head={[["Player"], ["Price"], ["Team", true]]}
      >
        <tbody>
          {report.top_buys.map((buy, i) => (
            <tr key={buy.id} className={ROW}>
              <NameCell n={i + 1} name={buy.name} />
              <td className={cn(FIG, "w-[6.5rem] text-sm font-semibold")}>
                {formatAmount(buy.price, report.style)}
              </td>
              <td className={cn(WORDS, "w-52 break-words")}>{buy.team}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}

/** The report's first sheet: the totals, every team and the biggest buys. */
function Summary({
  report,
  club,
  generated,
}: {
  report: AuctionReport;
  club: string | null;
  generated: React.ReactNode;
}) {
  const total = formatAmount(report.total_spent, report.style);
  const short = formatAmount(report.total_spent, report.style, {
    compact: true,
  });
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <BrandMark />
          <BrandWordmark />
          <span className="text-sm text-muted-foreground">Auction results</span>
        </span>
        {club && (
          // A club's name is free text: the chip gives way, the name is cut.
          <Chip tone="outline" className="min-w-0 max-w-full shrink">
            <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{club}</span>
          </Chip>
        )}
      </header>
      <div>
        <p className="text-sm text-muted-foreground">
          {report.status === "finished"
            ? "Player auction"
            : "Player auction, still open: the results so far"}
        </p>
        <h1 className="text-balance text-2xl font-semibold text-foreground">
          {report.name}
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {plural(report.teams.length, "team", "teams")} ·{" "}
          {plural(report.sold, "player", "players")} sold · {generated}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
        <StatTile label="Teams" value={report.teams.length} />
        <StatTile label="Players sold" value={report.sold} />
        <StatTile label="Unsold" value={report.unsold.length} />
        {/* The short figure fits the tile; the full one is under it. */}
        <StatTile
          label="Total spent"
          value={short}
          hint={
            short === total ? undefined : (
              <span className="font-score tabular-nums">{total}</span>
            )
          }
        />
      </div>
      <TeamsTable report={report} />
      <BiggestBuys report={report} />
    </>
  );
}

/** One planned block: with the link under it when it closes the report. */
function PlannedBlock({
  block,
  look,
  link,
}: {
  block: Block;
  look: Look;
  link: React.ReactNode;
}) {
  const { content } = block;
  if (!content) return <>{link}</>;
  const shown =
    content.kind === "squad" ? (
      <SquadBlock block={content} look={look} />
    ) : content.kind === "unsold" ? (
      <UnsoldBlock block={content} />
    ) : (
      <TradesBlock block={content} style={look.style} />
    );
  if (!block.link) return shown;
  return (
    // Kept together: the link is never on a sheet by itself.
    <div data-keep-whole="" className="break-inside-avoid space-y-6">
      {shown}
      {link}
    </div>
  );
}

/** One page of the PDF: a few sheets, starting a new one in print too. */
function ReportPage({
  first = false,
  children,
}: {
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <article
      // Every sheet after the summary starts with the running header (the
      // tournament, the report, its day, the team and "Page N of M").
      data-running-header={first ? undefined : ""}
      className={cn(
        "report-page space-y-6 pb-8 pt-6",
        !first && "break-before-page",
      )}
    >
      {children}
    </article>
  );
}

/**
 * The auction's report: the totals, every team and the biggest buys on the
 * first sheet, then each team's squad, the players who went unsold and the
 * trades, flat for paper like the club statistics report, and the link to
 * the auction board at the end. It shares or prints as an A4 PDF.
 */
export function AuctionReportView({
  report,
  club = null,
  boardUrl,
  generated,
  fileName,
  qrDataUrl,
}: {
  report: AuctionReport;
  /** The club the tournament belongs to, when it has one. */
  club?: string | null;
  /** The auction board: the link shared, the QR code, where Close goes. */
  boardUrl: string;
  /** The day it was made (a `LocalDate` on the page). */
  generated: React.ReactNode;
  fileName: string;
  qrDataUrl: string;
}) {
  const blocks = blocksOf(report);
  const pages = planSheets(blocks.map(heightOf), SHEETS);
  const link = (
    <ReportFooter
      matchUrl={boardUrl}
      qrDataUrl={qrDataUrl}
      title="CricScore auction results"
      hint="Scan the code for the auction board: every squad and purse."
      alt="QR code linking to this auction"
    />
  );

  return (
    <div
      data-report=""
      className="relative isolate min-h-screen bg-background text-foreground [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
    >
      <style>{PRINT_CSS}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 bg-wash [mask-image:linear-gradient(to_bottom,#000_35%,transparent)] print:hidden"
      />
      <ReportToolbar
        fileName={fileName}
        matchUrl={boardUrl}
        title="Auction report"
        closeLabel="Back to the auction"
      />
      {/* What the running header says, read by the PDF builder. */}
      <p hidden data-report-heading="">
        {report.name} · Auction results · {generated}
      </p>
      <main className="mx-auto max-w-[52rem] px-4 sm:px-6 print:max-w-none print:px-0">
        <ReportPage first>
          <Summary report={report} club={club} generated={generated} />
        </ReportPage>
        {pages.map((sheets, p) => (
          <ReportPage key={p}>
            {sheets.flat().map((i) => (
              <PlannedBlock
                key={i}
                block={blocks[i]!}
                look={report}
                link={link}
              />
            ))}
          </ReportPage>
        ))}
      </main>
    </div>
  );
}
