"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { Checkbox, ChoiceGroup, Field, Input } from "~/components/ds/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { unitSuffix } from "~/lib/auction/format";
import {
  cleanRules,
  MAX_CATEGORIES,
  MAX_SLABS,
  MAX_TIMER_SECONDS,
  MIN_TIMER_SECONDS,
} from "~/lib/auction/rules";
import {
  AuctionError,
  type AmountUnit,
  type AuctionOrder,
  type AuctionRules,
} from "~/lib/auction/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * The auction's rules as a form. Figures are typed as text and checked by
 * the same `cleanRules` the server runs, so what is wrong is said beside
 * Save before anything is sent.
 */

interface Draft {
  unit: AmountUnit;
  currency: string;
  purse: string;
  base_price: string;
  increments: Array<{ from: string; step: string }>;
  min_squad: string;
  max_squad: string;
  categories: Array<{
    id: string;
    name: string;
    base_price: string;
    max_per_team: string;
  }>;
  order: AuctionOrder;
  reoffer_unsold: boolean;
  reoffer_percent: string;
  owner_bidding: boolean;
  timer_seconds: string;
  auto_close: boolean;
}

const UNITS: ReadonlyArray<{ value: AmountUnit; label: string }> = [
  { value: "points", label: "Points" },
  { value: "money", label: "Money" },
];

const ORDERS: ReadonlyArray<{
  value: AuctionOrder;
  label: string;
  description: string;
}> = [
  {
    value: "manual",
    label: "The auctioneer picks",
    description: "Each player is chosen from the list",
  },
  {
    value: "random",
    label: "Drawn at random",
    description: "From everyone still to come",
  },
  {
    value: "category",
    label: "Category by category",
    description: "In the order below, at random inside each",
  },
];

function draftOf(rules: AuctionRules): Draft {
  return {
    unit: rules.unit,
    currency: rules.currency,
    purse: String(rules.purse),
    base_price: String(rules.base_price),
    increments: rules.increments.map((slab) => ({
      from: String(slab.from),
      step: String(slab.step),
    })),
    min_squad: String(rules.min_squad),
    max_squad: String(rules.max_squad),
    categories: rules.categories.map((c) => ({
      id: c.id,
      name: c.name,
      base_price: String(c.base_price),
      max_per_team: c.max_per_team === null ? "" : String(c.max_per_team),
    })),
    order: rules.order,
    reoffer_unsold: rules.reoffer_unsold,
    reoffer_percent: String(rules.reoffer_percent),
    owner_bidding: rules.owner_bidding,
    timer_seconds:
      rules.timer_seconds === null ? "" : String(rules.timer_seconds),
    auto_close: rules.auto_close,
  };
}

/** A typed figure as a number (NaN when it is not one: the check says so). */
function figure(text: string): number {
  const clean = text.replace(/[,\s]/g, "");
  return clean === "" ? Number.NaN : Number(clean);
}

/** The draft as the rules the server takes (`cleanRules` checks them). */
export function rulesOf(draft: Draft): Record<string, unknown> {
  return {
    unit: draft.unit,
    currency: draft.currency,
    purse: figure(draft.purse),
    base_price: figure(draft.base_price),
    increments: draft.increments.map((slab) => ({
      from: figure(slab.from),
      step: figure(slab.step),
    })),
    min_squad: figure(draft.min_squad),
    max_squad: figure(draft.max_squad),
    categories: draft.categories.map((c) => ({
      id: c.id,
      name: c.name,
      base_price: figure(c.base_price),
      max_per_team:
        c.max_per_team.trim() === "" ? null : figure(c.max_per_team),
    })),
    order: draft.order,
    reoffer_unsold: draft.reoffer_unsold,
    reoffer_percent: figure(draft.reoffer_percent),
    owner_bidding: draft.owner_bidding,
    timer_seconds:
      draft.timer_seconds.trim() === "" ? null : figure(draft.timer_seconds),
    auto_close: draft.auto_close,
  };
}

const NUMERIC = {
  inputMode: "numeric" as const,
  className: "font-score tabular-nums",
};

function Slabs({
  draft,
  change,
  suffix,
}: {
  draft: Draft;
  change: (patch: Partial<Draft>) => void;
  suffix: string;
}) {
  const set = (i: number, patch: Partial<Draft["increments"][number]>) =>
    change({
      increments: draft.increments.map((slab, at) =>
        at === i ? { ...slab, ...patch } : slab,
      ),
    });
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">
        Bid steps ({suffix})
      </legend>
      <p className="text-xs text-muted-foreground">
        How much a bid must rise by. A later row takes over from its amount
        upwards.
      </p>
      {draft.increments.map((slab, i) => (
        <div key={i} className="flex items-end gap-2">
          <Field label="From" className="flex-1">
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                value={slab.from}
                disabled={i === 0}
                onChange={(e) => set(i, { from: e.target.value })}
              />
            )}
          </Field>
          <Field label="Rise by" className="flex-1">
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                value={slab.step}
                onChange={(e) => set(i, { step: e.target.value })}
              />
            )}
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={i === 0}
            aria-label={`Remove the step from ${slab.from}`}
            onClick={() =>
              change({
                increments: draft.increments.filter((_, at) => at !== i),
              })
            }
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      ))}
      {draft.increments.length < MAX_SLABS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            change({
              increments: [...draft.increments, { from: "", step: "" }],
            })
          }
        >
          <Plus aria-hidden="true" />
          Add a step
        </Button>
      )}
    </fieldset>
  );
}

function Categories({
  draft,
  change,
  suffix,
}: {
  draft: Draft;
  change: (patch: Partial<Draft>) => void;
  suffix: string;
}) {
  const set = (i: number, patch: Partial<Draft["categories"][number]>) =>
    change({
      categories: draft.categories.map((c, at) =>
        at === i ? { ...c, ...patch } : c,
      ),
    });
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">
        Categories
      </legend>
      <p className="text-xs text-muted-foreground">
        Optional groups of players, such as Marquee or Under 19, each with its
        own base price and, if you like, a limit per team.
      </p>
      {draft.categories.map((category, i) => (
        <div
          key={i}
          className="grid grid-cols-[1fr_auto] items-end gap-2 rounded-lg border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
        >
          <Field label="Name">
            {(control) => (
              <Input
                {...control}
                value={category.name}
                maxLength={30}
                onChange={(e) => set(i, { name: e.target.value })}
              />
            )}
          </Field>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="sm:order-last"
            aria-label={`Remove ${category.name || "this category"}`}
            onClick={() =>
              change({
                categories: draft.categories.filter((_, at) => at !== i),
              })
            }
          >
            <Trash2 aria-hidden="true" />
          </Button>
          <Field label={`Base price (${suffix})`}>
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                value={category.base_price}
                onChange={(e) => set(i, { base_price: e.target.value })}
              />
            )}
          </Field>
          <Field label="Most per team" optional>
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                value={category.max_per_team}
                onChange={(e) => set(i, { max_per_team: e.target.value })}
              />
            )}
          </Field>
        </div>
      ))}
      {draft.categories.length < MAX_CATEGORIES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            change({
              categories: [
                ...draft.categories,
                {
                  id: "",
                  name: "",
                  base_price: draft.base_price,
                  max_per_team: "",
                },
              ],
            })
          }
        >
          <Plus aria-hidden="true" />
          Add a category
        </Button>
      )}
    </fieldset>
  );
}

function OwnerBidding({
  draft,
  change,
}: {
  draft: Draft;
  change: (patch: Partial<Draft>) => void;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-foreground">
        Who places the bids
      </legend>
      <Checkbox
        label="Team owners may bid from their own phones"
        description="Owners you name sign in with Google and get a Bid button. The auctioneer can always enter bids too."
        checked={draft.owner_bidding}
        onChange={(e) => change({ owner_bidding: e.target.checked })}
      />
      {draft.owner_bidding && (
        <>
          <Field
            label="Clock for each bid (seconds)"
            optional
            hint={`${MIN_TIMER_SECONDS} to ${MAX_TIMER_SECONDS}. It starts again with every bid. Leave empty for no clock.`}
          >
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                value={draft.timer_seconds}
                onChange={(e) => change({ timer_seconds: e.target.value })}
              />
            )}
          </Field>
          {draft.timer_seconds.trim() !== "" && (
            <Checkbox
              label="Sell by itself when the clock runs out"
              description="To the team holding the bid, or unsold when nobody bid. Otherwise the auctioneer decides."
              checked={draft.auto_close}
              onChange={(e) => change({ auto_close: e.target.checked })}
            />
          )}
        </>
      )}
    </fieldset>
  );
}

export function RulesDialog({
  tournamentId,
  rules,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  rules: AuctionRules;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(rules));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(null);
  };
  const suffix = unitSuffix({
    unit: draft.unit,
    currency: draft.currency.trim() || "₹",
  });

  const save = async () => {
    const raw = rulesOf(draft);
    try {
      cleanRules(raw);
    } catch (err) {
      setError(err instanceof AuctionError ? err.message : "Check the rules");
      return;
    }
    setBusy(true);
    try {
      const result = await saveAuctionRules(tournamentId, raw);
      if (result.error !== null) setError(result.error);
      else {
        toast.success("Rules saved");
        onOpenChange(false);
      }
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Auction rules</DialogTitle>
          <DialogDescription>
            What each team may spend and how the bidding runs. Nothing is
            charged: the amounts only decide who gets whom.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-6 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <ChoiceGroup
            legend="Show amounts as"
            name="auction-unit"
            options={UNITS}
            value={draft.unit}
            onChange={(unit) => change({ unit })}
          />
          {draft.unit === "money" && (
            <Field label="Currency sign" hint="Shown before every amount">
              {(control) => (
                <Input
                  {...control}
                  value={draft.currency}
                  maxLength={4}
                  className="w-24"
                  onChange={(e) => change({ currency: e.target.value })}
                />
              )}
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Purse per team (${suffix})`}>
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  value={draft.purse}
                  onChange={(e) => change({ purse: e.target.value })}
                />
              )}
            </Field>
            <Field
              label={`Base price (${suffix})`}
              hint="Where a player's bidding starts"
            >
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  value={draft.base_price}
                  onChange={(e) => change({ base_price: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="Smallest squad"
              hint="A team keeps enough to reach it"
            >
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  value={draft.min_squad}
                  onChange={(e) => change({ min_squad: e.target.value })}
                />
              )}
            </Field>
            <Field label="Largest squad">
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  value={draft.max_squad}
                  onChange={(e) => change({ max_squad: e.target.value })}
                />
              )}
            </Field>
          </div>
          <Slabs draft={draft} change={change} suffix={suffix} />
          <Categories draft={draft} change={change} suffix={suffix} />
          <ChoiceGroup
            legend="Order of players"
            name="auction-order"
            layout="cards"
            options={ORDERS}
            value={draft.order}
            onChange={(order) => change({ order })}
          />
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-foreground">
              Unsold players
            </legend>
            <Checkbox
              label="May come up again"
              description="At a lower base price, once the others have come up"
              checked={draft.reoffer_unsold}
              onChange={(e) => change({ reoffer_unsold: e.target.checked })}
            />
            {draft.reoffer_unsold && (
              <Field label="Base price when they come back (percent)">
                {(control) => (
                  <Input
                    {...control}
                    {...NUMERIC}
                    value={draft.reoffer_percent}
                    onChange={(e) =>
                      change({ reoffer_percent: e.target.value })
                    }
                  />
                )}
              </Field>
            )}
          </fieldset>
          <OwnerBidding draft={draft} change={change} />
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save rules
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
