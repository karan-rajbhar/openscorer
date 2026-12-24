"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { recordAuctionTrade } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import {
  Checkbox,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ds/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { dealKey, dealOf, type Deal } from "~/lib/auction/deal";
import { auctionMessage } from "~/lib/auction/errors";
import {
  amountHint,
  formatAmount,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import { isAmount } from "~/lib/auction/rules";
import {
  shortSquads,
  type AuctionSummary,
  type TeamSummary,
} from "~/lib/auction/summary";
import type {
  AuctionDoc,
  AuctionRules,
  PoolDoc,
  ResultsDoc,
} from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { TeamList } from "./parts";
import { newRequestId } from "./send-command";

/**
 * A trade between two teams after the bidding: players change sides and
 * their prices go with them; one team may also pay the other.
 */

function Side({
  label,
  teams,
  other,
  teamId,
  onTeam,
  picked,
  onPicked,
  rules,
}: {
  label: string;
  teams: TeamSummary[];
  /** The team chosen on the other side: it cannot be chosen here. */
  other: string;
  teamId: string;
  onTeam: (id: string) => void;
  picked: Set<string>;
  onPicked: (next: Set<string>) => void;
  rules: AuctionRules;
}) {
  const team = teams.find((t) => t.team.id === teamId) ?? null;
  return (
    <fieldset className="space-y-3 rounded-lg border border-border p-3">
      <legend className="px-1 text-sm font-medium text-foreground">
        {label}
      </legend>
      <Field label="Team">
        {(control) => (
          <Select
            value={teamId}
            onValueChange={(id) => {
              onTeam(id);
              onPicked(new Set());
            }}
          >
            <SelectTrigger {...control}>
              <SelectValue placeholder="Choose a team" />
            </SelectTrigger>
            <SelectContent>
              {teams
                .filter((t) => t.team.id !== other)
                .map((t) => (
                  <SelectItem key={t.team.id} value={t.team.id}>
                    {t.team.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {team &&
        (team.players.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {team.team.name} has no players to give.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Players who leave {team.team.name}
            </p>
            {team.players.map((player) => (
              <Checkbox
                key={player.id}
                // A row to tap, not a 16 px box.
                className="min-h-11 items-center"
                label={player.name}
                description={formatAmount(player.price, rules)}
                checked={picked.has(player.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(player.id);
                  else next.delete(player.id);
                  onPicked(next);
                }}
              />
            ))}
          </div>
        ))}
    </fieldset>
  );
}

export function TradeDialog({
  tournamentId,
  auction,
  pool,
  results,
  summary,
  onOpenChange,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  results: ResultsDoc | null;
  summary: AuctionSummary;
  onOpenChange: (open: boolean) => void;
}) {
  const { rules } = auction;
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [fromA, setFromA] = useState<Set<string>>(new Set());
  const [fromB, setFromB] = useState<Set<string>>(new Set());
  const [payer, setPayer] = useState<"none" | "a" | "b">("none");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const teamOf = (id: string) => summary.teams.find((t) => t.team.id === id);
  const nameOf = (id: string) => teamOf(id)?.team.name ?? "Team";
  const deal =
    teamOf(a) && teamOf(b)
      ? dealOf(
          { auction, pool, results, sum: summary },
          {
            a,
            b,
            out: { [a]: [...fromA], [b]: [...fromB] },
            payer: payer === "none" ? "" : payer === "a" ? a : b,
            typed: amount,
            note,
          },
        )
      : null;

  // What was read back is this very trade: with anything changed, here or by
  // another organiser, it is read back again before it can be recorded. On
  // its way it stands there as it was sent: by then the players have moved.
  const key = deal && dealKey(tournamentId, deal.input);
  const [readBack, setReadBack] = useState<{
    key: string;
    id: string;
    deal: Deal;
  } | null>(null);
  const same = readBack?.key === key ? deal : null;
  const shown = busy && readBack ? readBack.deal : same;
  const wrong = deal?.no.length ? deal.no : shown && error ? [error] : [];
  const short =
    auction.status === "finished" && shown?.after
      ? shortSquads(shown.after.teams, rules)
      : null;

  // Its answer got lost, and the auction has the trade all the same.
  const there =
    !busy && !!results?.trades.some((trade) => trade.id === readBack?.id);
  const recorded = useEffectEvent(() => {
    toast.success("Trade recorded");
    onOpenChange(false);
  });
  useEffect(() => {
    if (there) recorded();
  }, [there]);

  const save = async () => {
    if (!deal || !readBack) return;
    setBusy(true);
    setError(null);
    try {
      const result = await recordAuctionTrade(
        tournamentId,
        deal.input,
        readBack.id,
      );
      if (result.error !== null) setError(result.error);
      else {
        toast.success("Trade recorded");
        onOpenChange(false);
      }
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record a trade</DialogTitle>
          <DialogDescription>
            Players move with their prices: each team&apos;s spending follows
            who it holds. The purse, squad size and category limits still apply.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <Side
              label="First team"
              teams={summary.teams}
              other={b}
              teamId={a}
              onTeam={setA}
              picked={fromA}
              onPicked={setFromA}
              rules={rules}
            />
            <Side
              label="Second team"
              teams={summary.teams}
              other={a}
              teamId={b}
              onTeam={setB}
              picked={fromB}
              onPicked={setFromB}
              rules={rules}
            />
          </div>
          {a && b && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Payment between them">
                {(control) => (
                  <Select
                    value={payer}
                    onValueChange={(value) =>
                      setPayer(value as "none" | "a" | "b")
                    }
                  >
                    <SelectTrigger {...control}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="a">
                        {nameOf(a)} pays {nameOf(b)}
                      </SelectItem>
                      <SelectItem value="b">
                        {nameOf(b)} pays {nameOf(a)}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </Field>
              {payer !== "none" && (
                <Field
                  label={`Amount (${unitSuffix(rules)})`}
                  hint={amountHint(amount, rules)}
                  error={
                    amount.trim() && !isAmount(typedAmount(amount))
                      ? auctionMessage("bad_amount")
                      : undefined
                  }
                >
                  {(control) => (
                    <Input
                      {...control}
                      inputMode="numeric"
                      className="font-score tabular-nums"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  )}
                </Field>
              )}
            </div>
          )}
          <Field label="Note" optional>
            {(control) => (
              <Input
                {...control}
                value={note}
                maxLength={140}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          {shown && (
            <>
              <div
                role="status"
                className="space-y-1 rounded-lg bg-muted p-3 text-sm text-foreground wrap-anywhere"
              >
                <p className="font-medium">Record this trade?</p>
                {shown.lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p className="text-muted-foreground">
                  {short} A trade cannot be undone, only traded back.
                </p>
              </div>
              {shown.after && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    After it
                  </p>
                  <TeamList summary={shown.after} rules={rules} narrow />
                </div>
              )}
            </>
          )}
          {wrong.length > 0 && (
            <div
              role="alert"
              className="space-y-1 text-sm font-medium text-destructive wrap-anywhere"
            >
              {wrong.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {shown ? (
            <Button
              onClick={() => void save()}
              disabled={shown.no.length > 0}
              loading={busy}
            >
              Yes, record it
            </Button>
          ) : (
            <Button
              onClick={() => {
                if (!deal || !key) return;
                setError(null);
                setReadBack({ key, id: newRequestId(), deal });
              }}
              disabled={!deal || !!deal.missing || deal.no.length > 0}
            >
              {/* While it cannot be pressed it says what is still missing. */}
              {deal ? (deal.missing ?? "Record the trade") : "Choose both teams"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
