"use client";

/**
 * Every team's purse between lots: players bought, what it has spent and
 * has left, and the most it may bid for one more player. Rows shrink with
 * the number of teams so the table stays on the canvas.
 */

import { formatAmount } from "~/lib/auction/format";
import type { AuctionSummary, TeamSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionRules } from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { OV } from "../overlay-kit";
import { BoardShell, TeamCrest } from "./kit";
import {
  clipRows,
  progressLine,
  PURSES,
  pursesLayout,
  rem,
} from "./view-model";

const TH = "px-4 text-right font-medium";
const TD = "whitespace-nowrap px-4 text-right tabular-nums";

/**
 * An amount for a column a sixth of the table wide: whole while it fits
 * on one line there, short ("1.2Cr") once it would not. A figure that
 * wrapped would grow its row past the screen.
 */
function columnAmount(value: number, rules: AuctionRules): string {
  const whole = formatAmount(value, rules);
  return whole.length <= 11
    ? whole
    : formatAmount(value, rules, { compact: true });
}
const COLUMNS = ["Players", "Spent", "Left", "Can bid up to"];

function PurseRow({
  entry: { team, standing },
  rules,
  rowPx,
}: {
  entry: TeamSummary;
  rules: AuctionRules;
  rowPx: number;
}) {
  const crestPx = Math.min(68, rowPx - 12);
  return (
    <tr
      style={{ height: rowPx }}
      className={cn("border-b last:border-0", OV.cardLine)}
    >
      <th scope="row" className="px-4 text-left font-medium">
        <span className="flex items-center gap-4">
          <TeamCrest
            team={team}
            style={{ height: crestPx, width: crestPx }}
            textClassName="text-[0.6em]"
          />
          <span className="min-w-0 truncate">{team.name}</span>
        </span>
      </th>
      <td className={TD}>
        {standing.count}/{rules.max_squad}
      </td>
      <td className={TD}>{columnAmount(standing.spent, rules)}</td>
      <td className={cn(TD, "font-bold")}>
        {columnAmount(standing.left, rules)}
      </td>
      <td className={TD}>{columnAmount(standing.max_bid, rules)}</td>
    </tr>
  );
}

export function PurseTable({
  auction,
  summary,
}: {
  auction: Pick<AuctionDoc, "name" | "rules">;
  summary: AuctionSummary;
}) {
  const fit = pursesLayout(summary.teams.length);
  const { shown, more } = clipRows(summary.teams, fit.capacity);
  return (
    <BoardShell
      headerPx={PURSES.headerPx}
      eyebrow={`${auction.name} · Player auction`}
      title="Purses"
      aside={progressLine(summary)}
      bodyStyle={{ padding: `${PURSES.padPx}px 16px` }}
    >
      <table
        className="w-full table-fixed border-collapse"
        style={{ fontSize: rem(fit.fontPx) }}
      >
        <colgroup>
          <col />
          <col className="w-[13%]" />
          <col className="w-[17%]" />
          <col className="w-[17%]" />
          <col className="w-[17%]" />
        </colgroup>
        <thead>
          <tr
            style={{ height: PURSES.headPx }}
            className={cn(
              "border-b text-[1.625rem]",
              OV.cardLine,
              OV.cardMuted,
            )}
          >
            <th scope="col" className="px-4 text-left font-medium">
              Team
            </th>
            {COLUMNS.map((label) => (
              <th key={label} scope="col" className={TH}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((entry) => (
            <PurseRow
              key={entry.team.id}
              entry={entry}
              rules={auction.rules}
              rowPx={fit.rowPx}
            />
          ))}
          {more > 0 && (
            <tr style={{ height: fit.rowPx }}>
              <td colSpan={5} className={cn("px-4", OV.cardMuted)}>
                +{more} more teams
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </BoardShell>
  );
}
