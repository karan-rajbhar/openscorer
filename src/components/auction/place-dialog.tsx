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
import { holdRefusal } from "~/lib/auction/rules";
import type { AuctionSummary } from "~/lib/auction/summary";
import type { AuctionRules, PoolPlayer } from "~/lib/auction/types";

/**
 * Puts a player in a team at a price without bidding: a captain or a
 * retained player before the auction, an unsold player picked up after.
 * The same limits apply as to a bid, and the reason is shown before the
 * tap, in the rules' own words.
 */
export function PlaceDialog({
  open,
  onOpenChange,
  player,
  players,
  summary,
  rules,
  onPlace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The player to place; null lets the organiser choose from `players`. */
  player: PoolPlayer | null;
  players: PoolPlayer[];
  summary: AuctionSummary;
  rules: AuctionRules;
  /** Resolves true when the placement was saved. */
  onPlace: (
    playerId: string,
    teamId: string,
    price: number,
  ) => Promise<boolean>;
}) {
  const [playerId, setPlayerId] = useState<string>(player?.id ?? "");
  const [teamId, setTeamId] = useState("");
  const [price, setPrice] = useState("0");
  const [busy, setBusy] = useState(false);

  const chosen = player ?? players.find((p) => p.id === playerId) ?? null;
  const team = summary.teams.find((t) => t.team.id === teamId) ?? null;
  const amount = typedAmount(price);
  const refusal =
    chosen && team && amount !== null
      ? holdRefusal(
          rules,
          {
            id: team.team.id,
            spent: team.standing.spent,
            count: team.standing.count,
            cats: team.players.reduce<Record<string, number>>((cats, p) => {
              if (p.category_id) {
                cats[p.category_id] = (cats[p.category_id] ?? 0) + 1;
              }
              return cats;
            }, {}),
          },
          chosen.category_id,
          amount,
        )
      : null;
  const ready = !!chosen && !!team && amount !== null && !refusal;

  const submit = async () => {
    if (!chosen || !team || amount === null) return;
    setBusy(true);
    const done = await onPlace(chosen.id, team.team.id, amount);
    setBusy(false);
    if (done) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-balance wrap-break-word">
            {player
              ? `Place ${player.name} in a team`
              : "Place a player in a team"}
          </DialogTitle>
          <DialogDescription>
            Without bidding: a captain, a retained player or someone picked up
            afterwards. The price comes off the team&apos;s purse; 0 is allowed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {!player && (
            <Field label="Player">
              {(control) => (
                <Select value={playerId} onValueChange={setPlayerId}>
                  <SelectTrigger {...control}>
                    <SelectValue placeholder="Choose a player" />
                  </SelectTrigger>
                  <SelectContent>
                    {players.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field label="Team">
            {(control) => (
              <Select value={teamId} onValueChange={setTeamId}>
                <SelectTrigger {...control}>
                  <SelectValue placeholder="Choose a team" />
                </SelectTrigger>
                <SelectContent>
                  {summary.teams.map(({ team: t, standing }) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({formatAmount(standing.left, rules)} left)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field
            label={`Price (${unitSuffix(rules)})`}
            hint={amountHint(price, rules)}
            error={
              amount === null
                ? auctionMessage("bad_amount")
                : refusal
                  ? auctionMessage(refusal)
                  : undefined
            }
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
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
            disabled={!ready}
            loading={busy}
          >
            {/* While it cannot be pressed it says what is still missing. */}
            {!chosen
              ? "Choose a player"
              : !team
                ? "Choose a team"
                : amount === null
                  ? "Enter a price"
                  : "Place player"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
