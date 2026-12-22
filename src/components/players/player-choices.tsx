"use client";

import type { ReactNode } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { foundPlayerHint, type FoundPlayer } from "~/lib/player-search";
import { cn } from "~/lib/utils";

/*
 * What an "add a player" box offers for a typed name, in the order a scorer
 * should read it: who is in the squad, who is on CricScore already, then a
 * new player. Someone who exists and someone new never look alike (one has
 * a face or initials and "Add", the other a dashed outline and says "new
 * player"): alike, new scorers tapped whichever came first, and a regular
 * ended up on CricScore twice.
 */

const rowClass =
  "flex min-h-12 w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed";

/** One kind of people, under a heading that says which. */
export function PeopleGroup({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="space-y-1">
      <PeopleHeading note={note}>{label}</PeopleHeading>
      {children}
    </div>
  );
}

export function PeopleHeading({
  note,
  children,
}: {
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="px-1 pt-1">
      <p className="text-xs font-semibold text-foreground">{children}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Someone who exists already: one tap adds them. */
export function ExistingPlayerRow({
  player,
  hint = foundPlayerHint(player),
  blocked = null,
  teamName,
  adding = false,
  disabled = false,
  onPick,
}: {
  player: FoundPlayer;
  /** Who they are, in a few words. */
  hint?: string;
  /** Why they cannot be added here; said instead of the hint. */
  blocked?: string | null;
  teamName: string;
  /** Being added now. */
  adding?: boolean;
  disabled?: boolean;
  onPick: (player: FoundPlayer) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled || adding || blocked !== null}
      aria-label={
        blocked
          ? `${player.name}: ${blocked}`
          : `Add ${player.name} to ${teamName}, ${hint}`
      }
      onClick={() => onPick(player)}
      className={cn(
        rowClass,
        "border-border/70 bg-background hover:bg-muted",
        blocked && "bg-muted/30 hover:bg-muted/30",
      )}
    >
      <Avatar name={player.name} src={player.photo} size="sm" />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate font-medium",
            blocked && "text-muted-foreground",
          )}
        >
          {player.name}
        </span>
        {/* Two lines if need be: it is what tells two of one name apart. */}
        <span className="line-clamp-2 text-xs tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
          {blocked ?? hint}
        </span>
      </span>
      {adding ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
      ) : (
        !blocked && (
          <span
            aria-hidden
            className="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary-soft-foreground"
          >
            Add
          </span>
        )
      )}
    </button>
  );
}

/** Someone who is on nobody's list: always last, and says it creates. */
export function NewPlayerRow({
  name,
  teamName,
  adding = false,
  disabled = false,
  onAdd,
}: {
  /** The name as typed. */
  name: string;
  teamName: string;
  adding?: boolean;
  disabled?: boolean;
  onAdd: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled || adding}
      aria-label={`Add “${name}” as a new player to ${teamName}`}
      onClick={onAdd}
      className={cn(
        rowClass,
        "border-dashed border-primary/50 bg-card hover:bg-primary-soft/50 disabled:opacity-50",
      )}
    >
      <span
        aria-hidden
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-dashed border-primary/60 text-primary"
      >
        {adding ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
      </span>
      {/* Wraps, never cut: "as a new player" is the part that matters. */}
      <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
        Add “{name}” as a new player
      </span>
    </button>
  );
}

/**
 * Asked before a second person of a name someone has, or of one that sounds
 * like it: a question with an answer to tap either way, not a warning over
 * the same button.
 */
export function SamePlayerQuestion({
  twin,
  name,
  exact,
  teamName,
  inSquad = false,
  blocked = null,
  adding = null,
  onPick,
  onDismiss,
  onAddNew,
}: {
  /** Who it may be. */
  twin: FoundPlayer;
  /** The name as typed. */
  name: string;
  /** The names are the same, not only alike. */
  exact: boolean;
  teamName: string;
  /** They are in this squad already. */
  inSquad?: boolean;
  /** Why they cannot be picked here, if they cannot. */
  blocked?: string | null;
  adding?: string | null;
  /** Picks them instead; left out where there is nothing to pick. */
  onPick?: () => void;
  /** It is them, and there is nothing to add: the typed name goes. */
  onDismiss: () => void;
  onAddNew: () => void;
}) {
  const pick = blocked ? undefined : onPick;
  const where = inSquad
    ? blocked
      ? `${twin.name} is in this squad (${blocked.toLowerCase()}). If the names were mixed up, use Fix a mistake on the ball where it started.`
      : `${twin.name} is already in ${teamName}.`
    : blocked
      ? `${twin.name} cannot be added here: ${blocked.toLowerCase()}.`
      : `${twin.name} is already on CricScore (${foundPlayerHint(twin)}).`;
  return (
    <div
      // The question takes over from the button that raised it: focus comes
      // here, which also closes a phone's keyboard over the answers.
      ref={focusOnce}
      tabIndex={-1}
      role="group"
      aria-label={`Is this ${twin.name}?`}
      className="space-y-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm focus:outline-none"
    >
      <p className="font-semibold [overflow-wrap:anywhere]">
        Is this {twin.name}?
      </p>
      <p className="text-xs text-foreground [overflow-wrap:anywhere]">
        {where} Adding the same person twice splits their runs and wickets
        between two players.
      </p>
      <Button
        type="button"
        className="h-auto min-h-11 w-full whitespace-normal py-2"
        disabled={adding !== null}
        loading={adding === twin.id}
        onClick={pick ?? onDismiss}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {pick ? `Yes, pick ${twin.name}` : "Yes, it is them: add nobody"}
        </span>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 w-full whitespace-normal py-2"
        disabled={adding !== null}
        loading={adding === "new"}
        onClick={onAddNew}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {exact
            ? `No, add a second “${name}”`
            : `No, add “${name}” as a different person`}
        </span>
      </Button>
    </div>
  );
}

const focusOnce = (el: HTMLDivElement | null) => el?.focus();

/** Says a player went in, where the scorer is looking. */
export function PlayerAddedNote({
  name,
  teamName,
}: {
  name: string | null;
  teamName: string;
}) {
  return (
    <p
      role="status"
      className="flex items-start gap-1.5 px-1 text-xs font-medium text-success empty:hidden"
    >
      {name && (
        <>
          <Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {name} added to {teamName}
          </span>
        </>
      )}
    </p>
  );
}
