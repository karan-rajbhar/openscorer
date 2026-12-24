"use client";

import { ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { saveAuctionRules } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { Checkbox, ChoiceGroup, Field, Input } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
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
  MAX_SLABS,
  MAX_TIMER_SECONDS,
  MIN_TIMER_SECONDS,
  type RulesChange,
} from "~/lib/auction/rules";
import { biddersText, stepsText, unsoldText } from "~/lib/auction/summary";
import {
  AuctionError,
  type AmountUnit,
  type AuctionCategory,
  type AuctionOrder,
  type AuctionRules,
} from "~/lib/auction/types";
import { useFieldErrors } from "~/lib/hooks/useFieldErrors";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * The auction's rules, one line each in plain words: a tap opens the few
 * fields of that one alone (`RuleList`, `PartForm`). Figures are typed as text and checked by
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
  order: AuctionOrder;
  /** The categories in the order they come up; they are edited elsewhere. */
  sequence: AuctionCategory[];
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

/** How the next player is chosen: also offered on the Ready card. */
export const ORDERS: ReadonlyArray<{
  value: AuctionOrder;
  label: string;
  description: string;
}> = [
  {
    value: "manual",
    label: "The auctioneer picks",
    description: "You tap each player in the list",
  },
  {
    value: "random",
    label: "Drawn at random",
    description: "From everyone still to come",
  },
  {
    value: "category",
    label: "Category by category",
    description: "One after the other, at random inside each",
  },
];

/** The orders on offer: by category only where there are categories. */
export function ordersFor(
  rules: Pick<AuctionRules, "categories" | "order">,
): typeof ORDERS {
  // The saved one always shows, even with its categories gone.
  return ORDERS.filter(
    (o) =>
      o.value !== "category" ||
      rules.categories.length > 0 ||
      rules.order === "category",
  );
}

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
    order: rules.order,
    sequence: rules.categories,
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
function rulesOf(draft: Draft): Record<string, unknown> {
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
    categories: draft.sequence,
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

/** One line of the rules, and the fields it opens. */
export type RulePart =
  | "money"
  | "squads"
  | "steps"
  | "order"
  | "unsold"
  | "bids";

const PARTS: Record<
  RulePart,
  {
    title: string;
    /** Under the title of its form. */
    about: string;
    /** What it writes: a save leaves the other rules as they stand. */
    fields: ReadonlyArray<keyof AuctionRules>;
    /** The rule as it stands, in the list. */
    says: (rules: AuctionRules) => string;
  }
> = {
  money: {
    title: "Purse and base price",
    about: "What each team may spend, and where bidding starts.",
    fields: ["unit", "currency", "purse", "base_price"],
    says: (rules) =>
      `${formatAmount(rules.purse, rules)} a team, bidding from ${formatAmount(rules.base_price, rules)}`,
  },
  squads: {
    title: "Squad size",
    about: "How many players a team buys.",
    fields: ["min_squad", "max_squad"],
    says: ({ min_squad, max_squad }) =>
      min_squad === max_squad
        ? `${min_squad} players a team`
        : `${min_squad} to ${max_squad} players a team`,
  },
  steps: {
    title: "Bid steps",
    about: "How much each bid adds.",
    fields: ["increments"],
    says: stepsText,
  },
  order: {
    title: "Who comes up next",
    about: "On the auction screen you can still choose another category.",
    fields: ["order", "categories"],
    says: ({ order, categories }) =>
      order === "category" && categories.length > 0
        ? categories.map((c) => c.name).join(", then ")
        : ORDERS.find((o) => o.value === order)!.label,
  },
  unsold: {
    title: "Unsold players",
    about: "Players nobody bid for.",
    fields: ["reoffer_unsold", "reoffer_percent"],
    says: unsoldText,
  },
  bids: {
    title: "Who bids",
    about: "The auctioneer can always enter bids.",
    fields: ["owner_bidding", "timer_seconds", "auto_close"],
    says: biddersText,
  },
};

const PART_ORDER: readonly RulePart[] = [
  "money",
  "squads",
  "steps",
  "order",
  "unsold",
  "bids",
];

/** The rules as they stand with one part of the draft in them. */
function rulesWith(
  rules: AuctionRules,
  part: RulePart,
  draft: Draft,
): Record<string, unknown> {
  const typed = rulesOf(draft);
  const next: Record<string, unknown> = { ...rules };
  for (const field of PARTS[part].fields) next[field] = typed[field];
  return next;
}

/**
 * What a save sends: this part's fields alone, the categories only by the
 * order they come up in. The server lays it over the rules as they are
 * stored, so another organiser's change made meanwhile stays.
 */
function changeOf(part: RulePart, draft: Draft): RulesChange {
  if (part === "order") {
    return {
      order: draft.order,
      category_order: draft.sequence.map((c) => c.id),
    };
  }
  const typed = rulesOf(draft);
  return Object.fromEntries(
    PARTS[part].fields.map((field) => [field, typed[field]]),
  );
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
  const stepField = (i: number) => (
    <Field
      label="Each bid adds"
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
      label="Up to"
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
  // Which bids a level is for: "Bids from ₹1 Cr to ₹3 Cr".
  const rangeOf = (i: number) => {
    const from = amountText(draft, levels[i]!.from);
    if (i === levels.length - 1) return `Bids from ${from}`;
    const to = amountText(draft, levels[i + 1]!.from);
    return i === 0 ? `Bids up to ${to}` : `Bids from ${from} to ${to}`;
  };
  const ladder = ladderText(draft);
  const last = levels.at(-1)!;

  return (
    <div className="space-y-4">
      <ChoiceGroup
        legend={<span className="sr-only">How bids go up ({suffix})</span>}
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
        stepField(0)
      ) : (
        <ol className="space-y-3">
          {levels.map((_, i) => (
            <li key={i}>
              <div
                role="group"
                aria-label={rangeOf(i)}
                className="space-y-2 rounded-lg border border-border p-3"
              >
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <p className="min-w-0 text-sm font-medium tabular-nums text-foreground wrap-anywhere">
                    {rangeOf(i)}
                  </p>
                  {i > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove the level from ${amountText(draft, levels[i]!.from)}`}
                      onClick={() =>
                        change({
                          increments: levels.filter((_, at) => at !== i),
                        })
                      }
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <div className="flex items-start gap-3">
                  {i < levels.length - 1 && boundField(i)}
                  {stepField(i)}
                </div>
              </div>
            </li>
          ))}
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
      {ladder && (
        <p
          className="rounded-lg bg-muted p-3 text-sm text-foreground wrap-anywhere"
          aria-live="polite"
        >
          <span className="text-muted-foreground">
            From the base price, bids go:{" "}
          </span>
          <span className="font-score tabular-nums">{ladder}</span>
        </p>
      )}
    </div>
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
    <div className="space-y-4">
      <Checkbox
        label="Team owners may bid from their own phones"
        description="Owners you name sign in with Google and get a Bid button. You can still enter the bids called out in the hall."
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
              description="To the team holding the bid, or unsold when nobody bid. If bids are also called out, leave this off: the auctioneer decides."
              checked={draft.auto_close}
              onChange={(e) =>
                change({ auto_close: e.target.checked }, "auto_close")
              }
            />
          )}
        </>
      )}
    </div>
  );
}

/**
 * How the next player is chosen and, category by category, which category
 * comes after which: the arrow moves one up a place.
 */
function Order({
  draft,
  change,
  rules,
}: {
  draft: Draft;
  change: Change;
  rules: AuctionRules;
}) {
  const list = useRef<HTMLOListElement>(null);
  const { sequence } = draft;
  // The category just moved: its button took the tap, so it keeps the
  // focus as its row moves, and where it went is said.
  const [moved, setMoved] = useState<string | null>(null);
  useEffect(() => {
    if (moved === null) return;
    const row = list.current?.querySelector(`[data-category="${moved}"]`);
    const next = row?.querySelector("button")
      ? row
      : (row?.nextElementSibling ?? null);
    next?.querySelector("button")?.focus();
  }, [moved, sequence]);
  const moveUp = (at: number) => {
    const next = [...sequence];
    const [category] = next.splice(at, 1);
    next.splice(at - 1, 0, category!);
    setMoved(category!.id);
    change({ sequence: next }, "order");
  };
  const place = sequence.findIndex((c) => c.id === moved);
  return (
    <div className="space-y-4">
      <ChoiceGroup
        legend={<span className="sr-only">Who comes up next</span>}
        name="auction-order"
        layout="cards"
        options={ordersFor(rules)}
        value={draft.order}
        onChange={(order) => change({ order }, "order")}
      />
      {rules.categories.length === 0 && (
        <p className="text-xs text-muted-foreground">
          To go category by category, add categories on the Auction tab first.
        </p>
      )}
      {draft.order === "category" && sequence.length > 1 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">
            Order of categories
          </h3>
          <ol
            ref={list}
            aria-label="Order of categories"
            className="divide-y divide-border rounded-lg border border-border"
          >
            {sequence.map((category, i) => (
              <li
                key={category.id}
                data-category={category.id}
                className="flex min-h-14 items-center gap-3 py-1.5 pl-4 pr-2 text-sm text-foreground"
              >
                <span className="font-score tabular-nums text-muted-foreground">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                  {category.name}
                </span>
                {i > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${category.name} up`}
                    onClick={() => moveUp(i)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ol>
          <p className="sr-only" role="status">
            {place >= 0 &&
              `${sequence[place]!.name} is number ${place + 1} of ${sequence.length}`}
          </p>
        </div>
      )}
    </div>
  );
}

function Unsold({
  draft,
  change,
  errors,
}: {
  draft: Draft;
  change: Change;
  errors: Errors;
}) {
  return (
    <div className="space-y-4">
      <Checkbox
        label="May come up again"
        description="At a lower base price, once the others have come up"
        checked={draft.reoffer_unsold}
        onChange={(e) =>
          change({ reoffer_unsold: e.target.checked }, "reoffer_unsold")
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
                change({ reoffer_percent: e.target.value }, "reoffer_percent")
              }
            />
          )}
        </Field>
      )}
    </div>
  );
}

function Money({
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
  return (
    <>
      <ChoiceGroup
        legend="Show amounts as"
        name="auction-unit"
        options={UNITS}
        value={draft.unit}
        onChange={(unit) => change({ unit }, "unit")}
      />
      {draft.unit === "money" && (
        <Field label="Currency sign">
          {(control) => (
            <Input
              {...control}
              value={draft.currency}
              maxLength={4}
              className="w-24"
              onChange={(e) => change({ currency: e.target.value }, "currency")}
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
      </div>
    </>
  );
}

function Squads({
  draft,
  change,
  errors,
}: {
  draft: Draft;
  change: Change;
  errors: Errors;
}) {
  return (
    <div className="grid grid-cols-2 items-start gap-4">
      <Field label="Smallest squad" error={errors.min_squad}>
        {(control) => (
          <Input
            {...control}
            {...NUMERIC}
            data-field="min_squad"
            value={draft.min_squad}
            onChange={(e) => change({ min_squad: e.target.value }, "min_squad")}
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
            onChange={(e) => change({ max_squad: e.target.value }, "max_squad")}
          />
        )}
      </Field>
    </div>
  );
}

/**
 * What the purse and squad sizes mean for a team, as they are typed: the
 * most it can bid for its first player, keeping the lowest base price for
 * each other player it must still buy.
 */
function Afford({ typed }: { typed: Record<string, unknown> }) {
  let rules: AuctionRules;
  try {
    rules = cleanRules(typed);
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

/**
 * The rules as they stand, a line each. `onPick`: a tap opens that one;
 * without it (a player is on the block, or it is over) they only read.
 */
export function RuleList({
  rules,
  onPick,
  categories,
}: {
  rules: AuctionRules;
  onPick?: (part: RulePart) => void;
  /** The way to the categories, which have their own section. */
  categories?: { href: string } | { onClick: () => void };
}) {
  // A rule is read whole, never cut short.
  const whole = (text: string) => (
    <span className="block whitespace-normal wrap-anywhere">
      {text}
    </span>
  );
  const chevron = (
    <ChevronRight
      className="h-4 w-4 text-muted-foreground"
      aria-hidden="true"
    />
  );
  return (
    <ListCard columns role="list" aria-label="Rules">
      {PART_ORDER.map((part) => (
        <div key={part} role="listitem">
          <ListRow
            title={PARTS[part].title}
            subtitle={whole(PARTS[part].says(rules))}
            onClick={onPick && (() => onPick(part))}
            trailing={onPick && chevron}
          />
        </div>
      ))}
      {categories && (
        <div role="listitem">
          <ListRow
            title="Categories"
            subtitle={whole(
              rules.categories.map((c) => c.name).join(", ") || "None yet",
            )}
            {...categories}
            trailing={"onClick" in categories && chevron}
          />
        </div>
      )}
    </ListCard>
  );
}

/** The fields of one rule, with its own Save. */
function PartForm({
  tournamentId,
  rules,
  part,
  onDone,
}: {
  tournamentId: string;
  rules: AuctionRules;
  part: RulePart;
  onDone: () => void;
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

  /** Says a mistake under its field, or above the buttons when it has none here. */
  const mistake = (field: string | null, message: string) => {
    const here =
      field && form.current?.querySelector(`[data-field="${field}"]`);
    show(form.current, here ? { [field]: message } : { form: message });
  };

  const save = async () => {
    const next = rulesWith(rules, part, draft);
    const level = part === "steps" ? levelMistake(draft.increments) : null;
    if (level) {
      mistake(level.field, level.message);
      return;
    }
    try {
      cleanRules(next);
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
      const result = await saveAuctionRules(
        tournamentId,
        changeOf(part, draft),
      );
      if (result.error !== null) show(form.current, { form: result.error });
      else {
        toast.success("Rules saved");
        onDone();
      }
    } catch {
      show(form.current, { form: NETWORK_ERROR_MESSAGE });
    } finally {
      setBusy(false);
    }
  };

  const fields = { draft, change, errors };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{PARTS[part].title}</DialogTitle>
        <DialogDescription>{PARTS[part].about}</DialogDescription>
      </DialogHeader>
      <form
        ref={form}
        noValidate
        className="space-y-5 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {part === "money" && <Money {...fields} suffix={suffix} />}
        {part === "squads" && <Squads {...fields} />}
        {(part === "money" || part === "squads") && (
          <Afford typed={rulesWith(rules, part, draft)} />
        )}
        {part === "steps" && <Slabs {...fields} suffix={suffix} />}
        {part === "order" && (
          <Order draft={draft} change={change} rules={rules} />
        )}
        {part === "unsold" && <Unsold {...fields} />}
        {part === "bids" && <OwnerBidding {...fields} />}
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
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

/**
 * The rules in a dialog: one of them (`part`), or, on the auctioneer's own
 * screen, the list to choose from, which a save or Cancel comes back to.
 */
export function RulesDialog({
  tournamentId,
  rules,
  part: only,
  categoriesHref,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  rules: AuctionRules;
  part?: RulePart;
  categoriesHref?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [picked, setPicked] = useState<RulePart | null>(null);
  const part = only ?? picked;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {part ? (
          <PartForm
            key={part}
            tournamentId={tournamentId}
            rules={rules}
            part={part}
            onDone={() => (only ? onOpenChange(false) : setPicked(null))}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Auction rules</DialogTitle>
              <DialogDescription>Tap one to change it.</DialogDescription>
            </DialogHeader>
            <RuleList
              rules={rules}
              onPick={setPicked}
              categories={categoriesHref ? { href: categoriesHref } : undefined}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
