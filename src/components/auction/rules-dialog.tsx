"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { Disclosure } from "~/components/ds/disclosure";
import { Checkbox, ChoiceGroup, Field, Input } from "~/components/ds/field";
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
  type AmountStyle,
} from "~/lib/auction/format";
import {
  bidLadder,
  cleanRules,
  floorPrice,
  standingOf,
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
import { useFieldErrors } from "~/lib/hooks/useFieldErrors";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * The auction's rules as a form. Figures are typed as text and checked by
 * the same `cleanRules` the server runs, so a mistake is said under its
 * field, with focus on it, before anything is sent (`/design`, a form sent
 * with mistakes). What the server refuses is a callout above the buttons.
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

/**
 * A typed figure as a number, in digits or words ("20 L", "1.5 cr"); NaN
 * when it is not one: the check says so.
 */
function figure(text: string): number {
  return typedAmount(text) ?? Number.NaN;
}

/** A percent an unsold player may come back at (10 to 100). */
function isPercent(text: string): boolean {
  const n = figure(text);
  return Number.isInteger(n) && n >= 10 && n <= 100;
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
    // Off, a percent left half typed is not the organiser's to fix: the
    // usual one is kept instead.
    reoffer_percent:
      draft.reoffer_unsold || isPercent(draft.reoffer_percent)
        ? figure(draft.reoffer_percent)
        : null,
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

/** A mistake per field, keyed as `cleanRules` names them. */
type Errors = Partial<Record<string, string>>;

/**
 * Changes the draft. `field`: the one being corrected, whose mistake goes;
 * none (a row added or removed, the rows move): every mistake goes.
 */
type Change = (patch: Partial<Draft>, field?: string) => void;

/** How bids go up: one step throughout, or bigger steps at higher prices. */
type StepMode = "same" | "levels";

const STEP_MODES: ReadonlyArray<{
  value: StepMode;
  label: string;
  description: string;
}> = [
  {
    value: "same",
    label: "Same step every time",
    description: "Every bid adds the same amount, whatever the price",
  },
  {
    value: "levels",
    label: "Bigger steps at higher prices",
    description: "As in the IPL: small steps while the price is low",
  },
];

/** A whole figure typed in a field, or null while it is not one. */
function whole(text: string): number | null {
  const n = figure(text);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * Three levels from one step, the way IPL steps grow: the step, twice it
 * from five base prices, five times it from fifteen.
 */
function levelsFrom(draft: Draft): Draft["increments"] {
  const step = whole(draft.increments[0]?.step ?? "") || 100;
  const base = whole(draft.base_price) || step * 2;
  return [
    { from: "0", step: String(step) },
    { from: String(base * 5), step: String(step * 2) },
    { from: String(base * 15), step: String(step * 5) },
  ];
}

/**
 * A mistake in the order of the levels, which `cleanRules` would quietly
 * sort: each must start above the one before it. Keyed as its field.
 */
export function levelMistake(
  increments: Draft["increments"],
): { field: string; message: string } | null {
  for (let i = 1; i < increments.length; i++) {
    const from = whole(increments[i]!.from);
    // A level before with no start yet is its own mistake (cleanRules').
    const before = i === 1 ? 0 : whole(increments[i - 1]!.from);
    if (from !== null && before !== null && from <= before) {
      return {
        field: `increments.${i}.from`,
        message:
          i === 1
            ? "Must be more than 0"
            : `Must be more than ${before.toLocaleString("en-IN")}, where the level before starts`,
      };
    }
  }
  return null;
}

/** How the draft's amounts read: points, or money with its sign. */
function styleOf(draft: Draft): AmountStyle {
  return draft.unit === "money"
    ? { unit: "money", currency: draft.currency.trim() || "₹" }
    : { unit: "points", currency: "₹" };
}

/** A typed amount as the auction shows it ("₹1,00,000", "1,000"); "…" until it is one. */
function amountText(draft: Draft, text: string): string {
  const n = whole(text);
  if (n === null) return "…";
  return draft.unit === "money"
    ? formatAmount(n, {
        unit: "money",
        currency: draft.currency.trim() || "₹",
      })
    : n.toLocaleString("en-IN");
}

/** "200 → 300 → 400 → … → 1,000 → 1,200 → …" in the rules' own amounts. */
function ladderText(draft: Draft): string | null {
  const raw = rulesOf(draft);
  const base = whole(draft.base_price);
  const increments = raw.increments as Array<{ from: number; step: number }>;
  const valid =
    base !== null &&
    base > 0 &&
    increments.every(
      (slab) =>
        Number.isInteger(slab.from) &&
        Number.isInteger(slab.step) &&
        slab.step > 0,
    ) &&
    levelMistake(draft.increments) === null;
  if (!valid) return null;
  return bidLadder({ increments }, base)
    .map((n) => (n === null ? "…" : amountText(draft, String(n))))
    .join(" → ");
}

function Slabs({
  draft,
  change,
  errors,
  suffix,
}: {
  draft: Draft;
  change: Change;
  errors: Errors;
  suffix: string;
}) {
  const mode: StepMode = draft.increments.length > 1 ? "levels" : "same";
  const levels = draft.increments;
  const set = (i: number, key: "from" | "step", value: string) =>
    change(
      {
        increments: levels.map((slab, at) =>
          at === i ? { ...slab, [key]: value } : slab,
        ),
      },
      `increments.${i}.${key}`,
    );
  const stepField = (i: number, label: string) => (
    <Field
      label={label}
      className="min-w-0 flex-1"
      error={errors[`increments.${i}.step`]}
      hint={amountHint(levels[i]!.step, styleOf(draft))}
    >
      {(control) => (
        <Input
          {...control}
          {...NUMERIC}
          data-field={`increments.${i}.step`}
          value={levels[i]!.step}
          onChange={(e) => set(i, "step", e.target.value)}
        />
      )}
    </Field>
  );
  // A level's upper bound is where the next one starts.
  const boundField = (i: number) => (
    <Field
      label={
        i === 0 ? "Below" : `From ${amountText(draft, levels[i]!.from)}, below`
      }
      className="min-w-0 flex-1"
      error={errors[`increments.${i + 1}.from`]}
      hint={amountHint(levels[i + 1]!.from, styleOf(draft))}
    >
      {(control) => (
        <Input
          {...control}
          {...NUMERIC}
          data-field={`increments.${i + 1}.from`}
          value={levels[i + 1]!.from}
          onChange={(e) => set(i + 1, "from", e.target.value)}
        />
      )}
    </Field>
  );
  const ladder = ladderText(draft);
  const last = levels.at(-1)!;

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-foreground">
        How bids go up ({suffix})
      </legend>
      <ChoiceGroup
        legend={<span className="sr-only">Steps</span>}
        name="auction-step-mode"
        layout="cards"
        options={STEP_MODES}
        value={mode}
        onChange={(next) =>
          change({
            increments:
              next === "same" ? levels.slice(0, 1) : levelsFrom(draft),
          })
        }
      />
      {mode === "same" ? (
        stepField(0, "Each bid adds")
      ) : (
        <ol className="space-y-2">
          {levels.map((_, i) => {
            const open = i === levels.length - 1;
            return (
              <li
                key={i}
                className="flex items-start gap-2 rounded-lg border border-border p-3"
              >
                {open ? (
                  <p className="min-w-0 flex-1 pt-8 text-sm text-foreground">
                    From{" "}
                    <span className="font-score tabular-nums">
                      {amountText(draft, last.from)}
                    </span>{" "}
                    and above
                  </p>
                ) : (
                  boundField(i)
                )}
                {stepField(i, "Each bid adds")}
                {i > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="mt-6"
                    aria-label={`Remove the level from ${levels[i]!.from}`}
                    onClick={() =>
                      change({ increments: levels.filter((_, at) => at !== i) })
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {mode === "levels" && levels.length < MAX_SLABS && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const from = whole(last.from) ?? 0;
            const step = whole(last.step) || 100;
            change({
              increments: [
                ...levels,
                {
                  from: String(
                    from === 0
                      ? (whole(draft.base_price) || step) * 5
                      : from * 2,
                  ),
                  step: String(step * 2),
                },
              ],
            });
          }}
        >
          <Plus aria-hidden="true" />
          Add a price level
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        {mode === "same"
          ? "The next bid is always the standing bid plus this step."
          : "The step goes by the standing bid: once it reaches a level, every bid after it adds that level's step."}
      </p>
      {ladder && (
        <p
          className="rounded-lg bg-muted p-3 text-sm text-foreground [overflow-wrap:anywhere]"
          aria-live="polite"
        >
          <span className="text-muted-foreground">
            From the base price, bids go:{" "}
          </span>
          <span className="font-score tabular-nums">{ladder}</span>
        </p>
      )}
    </fieldset>
  );
}

function Categories({
  draft,
  change,
  errors,
  suffix,
}: {
  draft: Draft;
  change: Change;
  errors: Errors;
  suffix: string;
}) {
  const set = (
    i: number,
    key: "name" | "base_price" | "max_per_team",
    value: string,
  ) =>
    change(
      {
        categories: draft.categories.map((c, at) =>
          at === i ? { ...c, [key]: value } : c,
        ),
      },
      `categories.${i}.${key}`,
    );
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
          className="grid grid-cols-[1fr_auto] items-start gap-2 rounded-lg border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
        >
          <Field label="Name" error={errors[`categories.${i}.name`]}>
            {(control) => (
              <Input
                {...control}
                data-field={`categories.${i}.name`}
                value={category.name}
                maxLength={30}
                onChange={(e) => set(i, "name", e.target.value)}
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
          <Field
            label={`Base price (${suffix})`}
            error={errors[`categories.${i}.base_price`]}
            hint={amountHint(category.base_price, styleOf(draft))}
          >
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                data-field={`categories.${i}.base_price`}
                value={category.base_price}
                onChange={(e) => set(i, "base_price", e.target.value)}
              />
            )}
          </Field>
          <Field
            label="Most per team"
            optional
            error={errors[`categories.${i}.max_per_team`]}
          >
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                data-field={`categories.${i}.max_per_team`}
                value={category.max_per_team}
                onChange={(e) => set(i, "max_per_team", e.target.value)}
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
  errors,
}: {
  draft: Draft;
  change: Change;
  errors: Errors;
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
        onChange={(e) =>
          change({ owner_bidding: e.target.checked }, "owner_bidding")
        }
      />
      {draft.owner_bidding && (
        <>
          <Field
            label="Clock for each bid (seconds)"
            optional
            hint={`${MIN_TIMER_SECONDS} to ${MAX_TIMER_SECONDS}. It starts again with every bid. Leave empty for no clock.`}
            error={errors.timer_seconds}
          >
            {(control) => (
              <Input
                {...control}
                {...NUMERIC}
                data-field="timer_seconds"
                value={draft.timer_seconds}
                onChange={(e) =>
                  change({ timer_seconds: e.target.value }, "timer_seconds")
                }
              />
            )}
          </Field>
          {draft.timer_seconds.trim() !== "" && (
            <Checkbox
              label="Sell by itself when the clock runs out"
              description="To the team holding the bid, or unsold when nobody bid. Otherwise the auctioneer decides."
              checked={draft.auto_close}
              onChange={(e) =>
                change({ auto_close: e.target.checked }, "auto_close")
              }
            />
          )}
        </>
      )}
    </fieldset>
  );
}

/**
 * What the purse and squad sizes mean for a team, as they are typed: the
 * most it can bid for its first player, keeping the lowest base price for
 * each other player it must still buy.
 */
function Afford({ draft }: { draft: Draft }) {
  let rules: AuctionRules;
  try {
    rules = cleanRules(rulesOf(draft));
  } catch {
    return null;
  }
  const opening = standingOf(rules, { spent: 0, count: 0 });
  const others = rules.min_squad - 1;
  const amount = (n: number) => formatAmount(n, rules);
  return (
    <p
      className="rounded-lg bg-muted p-3 text-sm text-foreground"
      aria-live="polite"
    >
      Each team has {amount(rules.purse)} for {rules.min_squad} to{" "}
      {rules.max_squad} players.{" "}
      {others > 0
        ? `The most it can bid for its first player is ${amount(opening.max_bid)}: it keeps ${amount(floorPrice(rules))} for each of the ${others === 1 ? "1 other" : `${others} others`} it still needs.`
        : `It can spend all of it on one player.`}
    </p>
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
  const { errors, show, clear } = useFieldErrors<string>();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const change: Change = (patch, field) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (field) {
      clear(field);
      clear("form");
    } else show(null, {});
  };
  const suffix = unitSuffix({
    unit: draft.unit,
    currency: draft.currency.trim() || "₹",
  });

  /** Says a mistake under its field (opening a fold it is in), else above the buttons. */
  const mistake = (field: string | null, message: string) => {
    const input =
      field &&
      form.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    const fold = input ? input.closest("details") : null;
    if (fold) fold.open = true;
    show(form.current, input ? { [field]: message } : { form: message });
  };

  const save = async () => {
    const raw = rulesOf(draft);
    const order = levelMistake(draft.increments);
    if (order) {
      mistake(order.field, order.message);
      return;
    }
    try {
      cleanRules(raw);
    } catch (err) {
      mistake(
        err instanceof AuctionError ? err.field : null,
        err instanceof AuctionError ? err.message : "Check the rules",
      );
      return;
    }
    show(form.current, {});
    setBusy(true);
    try {
      const result = await saveAuctionRules(tournamentId, raw);
      if (result.error !== null) show(form.current, { form: result.error });
      else {
        toast.success("Rules saved");
        onOpenChange(false);
      }
    } catch {
      show(form.current, { form: NETWORK_ERROR_MESSAGE });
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
          ref={form}
          noValidate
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
            onChange={(unit) => change({ unit }, "unit")}
          />
          {draft.unit === "money" && (
            <Field label="Currency sign" hint="Shown before every amount">
              {(control) => (
                <Input
                  {...control}
                  value={draft.currency}
                  maxLength={4}
                  className="w-24"
                  onChange={(e) =>
                    change({ currency: e.target.value }, "currency")
                  }
                />
              )}
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={`Purse per team (${suffix})`}
              error={errors.purse}
              hint={amountHint(draft.purse, styleOf(draft))}
            >
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  data-field="purse"
                  value={draft.purse}
                  onChange={(e) => change({ purse: e.target.value }, "purse")}
                />
              )}
            </Field>
            <Field
              label={`Base price (${suffix})`}
              hint={
                amountHint(draft.base_price, styleOf(draft)) ??
                "Where a player's bidding starts"
              }
              error={errors.base_price}
            >
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  data-field="base_price"
                  value={draft.base_price}
                  onChange={(e) =>
                    change({ base_price: e.target.value }, "base_price")
                  }
                />
              )}
            </Field>
            <Field
              label="Smallest squad"
              hint="A team keeps enough to reach it"
              error={errors.min_squad}
            >
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  data-field="min_squad"
                  value={draft.min_squad}
                  onChange={(e) =>
                    change({ min_squad: e.target.value }, "min_squad")
                  }
                />
              )}
            </Field>
            <Field label="Largest squad" error={errors.max_squad}>
              {(control) => (
                <Input
                  {...control}
                  {...NUMERIC}
                  data-field="max_squad"
                  value={draft.max_squad}
                  onChange={(e) =>
                    change({ max_squad: e.target.value }, "max_squad")
                  }
                />
              )}
            </Field>
          </div>
          <Afford draft={draft} />
          <Slabs
            draft={draft}
            change={change}
            errors={errors}
            suffix={suffix}
          />
          <OwnerBidding draft={draft} change={change} errors={errors} />
          {/* What most auctions leave as it is: folded on phones. */}
          <Disclosure
            title="More options"
            below={
              <span className="text-xs text-muted-foreground">
                Categories, the order of players, unsold players
              </span>
            }
          >
            <div className="space-y-6 px-4 pb-4">
              <Categories
                draft={draft}
                change={change}
                errors={errors}
                suffix={suffix}
              />
              <ChoiceGroup
                legend="Order of players"
                name="auction-order"
                layout="cards"
                options={ORDERS}
                value={draft.order}
                onChange={(order) => change({ order }, "order")}
              />
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-foreground">
                  Unsold players
                </legend>
                <Checkbox
                  label="May come up again"
                  description="At a lower base price, once the others have come up"
                  checked={draft.reoffer_unsold}
                  onChange={(e) =>
                    change(
                      { reoffer_unsold: e.target.checked },
                      "reoffer_unsold",
                    )
                  }
                />
                {draft.reoffer_unsold && (
                  <Field
                    label="Base price when they come back (percent)"
                    error={errors.reoffer_percent}
                  >
                    {(control) => (
                      <Input
                        {...control}
                        {...NUMERIC}
                        data-field="reoffer_percent"
                        value={draft.reoffer_percent}
                        onChange={(e) =>
                          change(
                            { reoffer_percent: e.target.value },
                            "reoffer_percent",
                          )
                        }
                      />
                    )}
                  </Field>
                )}
              </fieldset>
            </div>
          </Disclosure>
          {errors.form && (
            <div
              role="alert"
              tabIndex={-1}
              className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
            >
              {errors.form}
            </div>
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
