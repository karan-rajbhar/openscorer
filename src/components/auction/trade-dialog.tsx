"use client";

import { useState } from "react";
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
import {
  amountHint,
  formatAmount,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import type { AuctionSummary, TeamSummary } from "~/lib/auction/summary";
import type { AuctionRules } from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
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
  summary,
  rules,
  onOpenChange,
}: {
  tournamentId: string;
  summary: AuctionSummary;
  rules: AuctionRules;
  onOpenChange: (open: boolean) => void;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [fromA, setFromA] = useState<Set<string>>(new Set());
  const [fromB, setFromB] = useState<Set<string>>(new Set());
  const [payer, setPayer] = useState<"none" | "a" | "b">("none");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameOf = (id: string) =>
    summary.teams.find((t) => t.team.id === id)?.team.name ?? "Team";
  const paid = payer === "none" ? 0 : typedAmount(amount);
  const ready =
    a !== "" &&
    b !== "" &&
    paid !== null &&
    (fromA.size + fromB.size > 0 || paid > 0);

  // What was read back is this very trade: change anything and it is
  // read back again before it can be recorded.
  const tradeKey = JSON.stringify([
    a,
    b,
    [...fromA],
    [...fromB],
    payer,
    amount,
  ]);
  const [readBack, setReadBack] = useState({ trade: "", id: "" });
  const confirming = readBack.trade === tradeKey;
  const namesOf = (team: string, ids: Set<string>) =>
    summary.teams
      .find((t) => t.team.id === team)
      ?.players.filter((p) => ids.has(p.id))
      .map((p) => p.name)
      .join(", ") || "nobody";
  /** The trade in words, to read back before it is recorded. */
  const lines = [
    `${nameOf(a)} gives ${namesOf(a, fromA)}`,
    `${nameOf(b)} gives ${namesOf(b, fromB)}`,
    ...(payer !== "none" && paid
      ? [
          `${nameOf(payer === "a" ? a : b)} pays ${nameOf(payer === "a" ? b : a)} ${formatAmount(paid, rules)}`,
        ]
      : []),
  ];

  const save = async () => {
    if (paid === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await recordAuctionTrade(
        tournamentId,
        {
          a: { team_id: a, player_ids: [...fromA] },
          b: { team_id: b, player_ids: [...fromB] },
          a_pays_b: payer === "a" ? paid : payer === "b" ? -paid : 0,
          note: note.trim() || null,
        },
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
                  error={paid === null ? "Enter a whole amount" : undefined}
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
          {confirming && (
            <div
              role="status"
              className="space-y-1 rounded-lg bg-muted p-3 text-sm text-foreground"
            >
              <p className="font-medium">Record this trade?</p>
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p className="text-muted-foreground">
                A trade cannot be undone, only traded back.
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {confirming ? (
            <Button
              onClick={() => void save()}
              disabled={!ready}
              loading={busy}
            >
              Yes, record it
            </Button>
          ) : (
            <Button
              onClick={() =>
                setReadBack({ trade: tradeKey, id: newRequestId() })
              }
              disabled={!ready}
            >
              {/* While it cannot be pressed it says what is still missing. */}
              {a === "" || b === ""
                ? "Choose both teams"
                : paid === null
                  ? "Enter the amount"
                  : ready
                    ? "Record the trade"
                    : "Choose players or a payment"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
