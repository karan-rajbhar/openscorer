"use client";

/**
 * How a stream looks, chosen with pictures: the look, its two colours and
 * where the score bar sits. For the stream page and, in its dark colours, the
 * control room. The app has its own (`mobile/src/streams/look.tsx`); what
 * there is to choose from is one list (`manifest.ts`, `~/lib/overlay/choices`).
 *
 * Each tap changes the picture on air at once, so these are buttons: radios
 * would send one for every arrow key.
 */

import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "~/components/ds/button";
import { Field, Input } from "~/components/ds/field";
import type { Team } from "~/lib/match-types";
import {
  ALIKE,
  alike,
  COLOUR_PAIRS,
  COLOURS_SAY,
  colourOf,
  coloursName,
  OWN_TWO,
  sameColours,
  teamPairs,
  THE_LOOKS,
} from "~/lib/overlay/choices";
import { LAYOUTS } from "~/lib/overlay/desk";
import type { SceneLayout } from "~/lib/overlay-state";
import { cn } from "~/lib/utils";
import { OVERLAY_THEMES, type OwnColours } from "./overlay-themes";
import { LookFrame } from "./packages/gallery";
import { ScaledFrame } from "./scaled-frame";

interface PickerProps<T> {
  value: T;
  /** `name`: what was chosen, in words. */
  onPick: (value: T, name: string) => void;
  /** Who may only look. */
  disabled?: boolean;
}

function Option({
  on,
  onPick,
  disabled,
  className,
  children,
}: {
  on: boolean;
  onPick: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onPick}
      className={cn(
        "border text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
        on
          ? "border-primary bg-primary-soft text-primary-soft-foreground"
          : "border-border bg-card text-foreground hover:bg-accent disabled:hover:bg-card",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** The looks there are, each drawn with the stream's own parts in the colours chosen. */
export function LookPicker({
  value,
  colours,
  onPick,
  disabled,
}: PickerProps<string> & { colours: OwnColours | null }) {
  return (
    <div
      role="group"
      aria-label="The look"
      // As many side by side as there is room for, however many there are.
      className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))]"
    >
      {OVERLAY_THEMES.map(({ id, label, description }) => (
        <Option
          key={id}
          on={value === id}
          disabled={disabled}
          onPick={() => onPick(id, label)}
          className="flex flex-col rounded-xl p-2"
        >
          <ScaledFrame className="border-0">
            <LookFrame look={id} colours={colours} />
          </ScaledFrame>
          <span className="mt-2 flex items-center justify-between gap-2 px-1 font-semibold">
            {label}
            {value === id && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </span>
          <span className="block px-1 pb-1 text-muted-foreground">
            {description}
          </span>
        </Option>
      ))}
    </div>
  );
}

/** Two colours side by side, the first one first. */
export function TwoDots({ primary, accent }: OwnColours) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 -space-x-1">
      {[primary, accent].map((colour, i) => (
        <span
          key={i}
          className="h-5 w-5 rounded-full border border-border"
          style={{ background: colour }}
        />
      ))}
    </span>
  );
}

/** The look's own colours, a team's, a ready pair, or two by their codes. */
export function ColourPicker({
  value,
  teams,
  onPick,
  disabled,
}: PickerProps<OwnColours | null> & {
  teams: readonly (Team | null | undefined)[];
}) {
  const pairs = [...teamPairs(teams), ...COLOUR_PAIRS];
  const pill = "inline-flex min-h-11 max-w-full items-center gap-2 rounded-full px-3 py-1.5 font-medium";
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{COLOURS_SAY}</p>
      <p className="flex items-center gap-2 text-sm">
        In use:
        {value && <TwoDots {...value} />}
        <strong className="min-w-0 font-semibold wrap-anywhere">
          {coloursName(value, pairs)}
        </strong>
      </p>
      <div role="group" aria-label="Colours" className="flex flex-wrap gap-2">
        <Option on={!value} disabled={disabled} onPick={() => onPick(null, THE_LOOKS)} className={pill}>
          {THE_LOOKS}
        </Option>
        {pairs.map(({ id, name, colours }) => (
          <Option
            key={id}
            on={sameColours(value, colours)}
            disabled={disabled}
            onPick={() => onPick(colours, name)}
            className={pill}
          >
            <TwoDots {...colours} />
            <span className="min-w-0 wrap-anywhere">{name}</span>
          </Option>
        ))}
      </div>
      {!disabled && <OwnTwo value={value} onPick={onPick} />}
    </div>
  );
}

const EITHER = [
  { which: "primary", label: "First colour" },
  { which: "accent", label: "Second colour" },
] as const;

/** Two colours of one's own, by their codes or from the browser's field. Nothing is sent until both are there. */
function OwnTwo({ value, onPick }: PickerProps<OwnColours | null>) {
  const start = value ?? COLOUR_PAIRS[0]!.colours;
  // What was typed; until then what is on the stream, whoever changed it.
  const [typed, setTyped] = useState<Partial<OwnColours>>({});
  const now = { ...start, ...typed };
  const primary = colourOf(now.primary);
  const accent = colourOf(now.accent);
  const both = primary && accent ? { primary, accent } : null;
  return (
    <form
      className="space-y-3 rounded-xl border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!both) return;
        onPick(both, OWN_TWO);
        setTyped({});
      }}
    >
      <p className="text-sm font-medium">{OWN_TWO}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {EITHER.map(({ which, label }) => {
          const wrong = colourOf(now[which]) === null;
          return (
            <Field
              key={which}
              label={label}
              error={wrong ? "A code looks like #0f4c81" : undefined}
            >
              {(p) => (
                <div className="flex gap-2">
                  <input
                    type="color"
                    aria-label={`Pick the ${label.toLowerCase()}`}
                    value={colourOf(now[which]) ?? start[which]}
                    onChange={(e) => setTyped((t) => ({ ...t, [which]: e.target.value }))}
                    className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-input bg-card p-1"
                  />
                  <Input
                    {...p}
                    value={now[which]}
                    maxLength={9}
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    onChange={(e) => setTyped((t) => ({ ...t, [which]: e.target.value }))}
                    className="min-w-0 font-mono"
                  />
                </div>
              )}
            </Field>
          );
        })}
      </div>
      {both && alike(both) && (
        <p className="text-sm text-warning">{ALIKE}</p>
      )}
      <Button
        type="submit"
        variant="soft"
        size="sm"
        disabled={!both || sameColours(both, value)}
      >
        Use these two
      </Button>
    </form>
  );
}

/** The bar on the picture, about as large as it is there. */
const BAR: Record<SceneLayout, string> = {
  bottom: "inset-x-[4%] bottom-[5%] h-[16%]",
  top: "inset-x-[4%] top-[5%] h-[16%]",
  compact: "bottom-[5%] left-[4%] h-[28%] w-[36%]",
};

/** Where the score bar sits, each place with a drawing of it. */
export function PlacePicker({ value, onPick, disabled }: PickerProps<SceneLayout>) {
  return (
    <div role="group" aria-label="Where the score bar sits" className="grid max-w-md grid-cols-3 gap-2">
      {LAYOUTS.map(({ id, label }) => (
        <Option
          key={id}
          on={value === id}
          disabled={disabled}
          onPick={() => onPick(id, label)}
          className="rounded-xl p-2 text-center font-medium"
        >
          <span aria-hidden="true" className="relative mb-1.5 block aspect-video rounded-md border border-border bg-muted">
            <span className={cn("absolute rounded-xs bg-foreground", BAR[id])} />
          </span>
          {label}
        </Option>
      ))}
    </div>
  );
}
