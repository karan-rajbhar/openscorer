"use client";

import { useState } from "react";
import { Button } from "~/components/ds/button";
import {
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
import { auctionMessage } from "~/lib/auction/errors";
import {
  amountHint,
  formatAmount,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import {
  bidRefusal,
  nextBidOf,
  quickBids,
  standingAfter,
} from "~/lib/auction/rules";
import type {
  AuctionRules,
  AuctionTeam,
  LiveLot,
  LiveTeam,
} from "~/lib/auction/types";

/**
 * A bid above the next step (a jump), for one of `teams`: the auctioneer
 * picks the team that called it, an owner's own team is the only choice.
 */
export function CustomBidDialog({
  open,
  onOpenChange,
  lot,
  rules,
  teams,
  totals,
  onBid,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lot: LiveLot;
  rules: AuctionRules;
  /** The teams this person may bid for. */
  teams: AuctionTeam[];
  totals: LiveTeam[];
  onBid: (teamId: string, amount: number) => Promise<boolean>;
}) {
  const least = nextBidOf(rules, lot);
  const [teamId, setTeamId] = useState(teams.length === 1 ? teams[0]!.id : "");
  const [text, setText] = useState(String(least));
  const [busy, setBusy] = useState(false);

  const amount = typedAmount(text);
  const team = totals.find((t) => t.id === teamId) ?? null;
  const refusal =
    amount === null
      ? "bad_amount"
      : team
        ? bidRefusal(rules, lot, team, amount)
        : null;

  // What the team would have left: said under the amount as it is typed.
  const after =
    team && amount !== null && !refusal
      ? standingAfter(rules, team, amount)
      : null;
  const teamName = teams.find((t) => t.id === teamId)?.name ?? "The team";
  // A jump in one tap, each within what the team may bid.
  const quick = quickBids(rules, lot).filter(
    (value) => !team || bidRefusal(rules, lot, team, value) === null,
  );

  const submit = async () => {
    if (!team || amount === null) return;
    setBusy(true);
    const done = await onBid(team.id, amount);
    setBusy(false);
    if (done) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bid another amount</DialogTitle>
          <DialogDescription>
            For {lot.name}. The next bid is at least{" "}
            {formatAmount(least, rules)}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {teams.length > 1 && (
            <Field label="Team">
              {(control) => (
                <Select value={teamId} onValueChange={setTeamId}>
                  <SelectTrigger {...control}>
                    <SelectValue placeholder="Choose a team" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          {quick.length > 1 && (
            <div
              role="group"
              aria-label="Quick amounts"
              className="flex flex-wrap gap-2"
            >
              {quick.map((value) => (
                <Button
                  key={value}
                  type="button"
                  variant={amount === value ? "primary" : "soft"}
                  size="sm"
                  aria-pressed={amount === value}
                  className="font-score tabular-nums"
                  onClick={() => setText(String(value))}
                >
                  {formatAmount(value, rules, { compact: true })}
                </Button>
              ))}
            </div>
          )}
          <Field
            label={`Bid (${unitSuffix(rules)})`}
            error={refusal ? auctionMessage(refusal) : undefined}
            hint={
              [
                amountHint(text, rules),
                after
                  ? `If ${teamName} wins at this price: ${formatAmount(after.left, rules)} left, ${
                      after.slots === 0
                        ? "and a full squad"
                        : `and up to ${formatAmount(after.max_bid, rules)} for the next player`
                    }.`
                  : null,
              ]
                .filter(Boolean)
                .join(". ") || undefined
            }
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="font-score tabular-nums"
              />
            )}
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={!team || !!refusal}
            loading={busy}
          >
            {/* While it cannot be pressed it says what is still missing. */}
            {!team
              ? "Choose a team"
              : amount === null
                ? "Enter an amount"
                : refusal
                  ? "Bid"
                  : `Bid ${formatAmount(amount, rules)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
