"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { addNewAuctionPlayers } from "~/app/tournaments/auction-actions";
import { Button } from "~/components/ds/button";
import { Field, Textarea } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { MAX_PASTED_NAMES, namesFrom } from "~/lib/auction/names";
import { attempt } from "./attempt";

/** Names sent in one request: each is looked up, so a request stays short. */
const BATCH = 25;

interface Held {
  name: string;
  reason: string;
  /**
   * In the pool before the list was sent (why it was held): listed until
   * the organiser has seen it. Any other held name leaves the list by
   * itself once someone of that name is added.
   */
  wasInPool: boolean;
}

/**
 * Adds people who are not on OpenScorer from a pasted list of names. Only
 * names nobody could be mistaken for are added; the rest are listed with
 * why, and a tap on one looks it up in the box above, where it is decided
 * like any single name.
 */
export function PasteNames({
  tournamentId,
  searching,
  disabled,
  poolNames,
  onLookUp,
  onBusy,
}: {
  tournamentId: string;
  /** A name is being looked up above: only what was held stays in view. */
  searching: boolean;
  disabled: boolean;
  /** Names in the pool, lower case: a held name added since is dropped. */
  poolNames: ReadonlySet<string>;
  onLookUp: (name: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [held, setHeld] = useState<Held[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const names = namesFrom(text);
  const tooMany = names.length > MAX_PASTED_NAMES;
  const waiting = held.filter(
    (h) => h.wasInPool || !poolNames.has(h.name.toLowerCase()),
  );

  const add = async () => {
    onBusy(true);
    // The pool as it stood before anything was sent.
    const before = poolNames;
    let added = 0;
    const kept: Held[] = [];
    let left = names;
    while (left.length > 0) {
      setProgress(
        `Checking ${names.length - left.length + 1} of ${names.length}`,
      );
      const batch = left.slice(0, BATCH);
      const result = await attempt(() =>
        addNewAuctionPlayers(tournamentId, batch),
      );
      // Refused or unanswered: what was not sent stays in the box.
      if (!result) break;
      added += result.added.length;
      kept.push(
        ...result.held.map((h) => ({
          ...h,
          wasInPool: before.has(h.name.toLowerCase()),
        })),
      );
      left = left.slice(BATCH);
    }
    if (added > 0) {
      toast.success(
        `${added} new ${added === 1 ? "player" : "players"} added to the pool`,
      );
    }
    setHeld(kept);
    setText(left.join("\n"));
    if (left.length === 0) setOpen(false);
    setProgress(null);
    onBusy(false);
  };

  return (
    <div className="space-y-2">
      {waiting.length > 0 && (
        <div className="space-y-1.5" role="group" aria-label="Names not added">
          <p className="text-sm font-medium text-foreground">
            {waiting.length === 1
              ? "1 name not added. Tap it to look it up"
              : `${waiting.length} names not added. Tap one to look it up`}
          </p>
          <ListCard role="list">
            {waiting.map((h) => (
              <div key={h.name} role="listitem" className="flex items-stretch">
                <ListRow
                  className="min-w-0 flex-1"
                  disabled={disabled}
                  onClick={() => onLookUp(h.name)}
                  title={h.name}
                  // Why it was held is the point of the row: it wraps.
                  subtitle={
                    <span className="block whitespace-normal wrap-break-word">
                      {h.reason}
                    </span>
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="my-auto mr-1 shrink-0"
                  aria-label={`Leave ${h.name} out`}
                  onClick={() =>
                    setHeld((all) => all.filter((x) => x.name !== h.name))
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            ))}
          </ListCard>
        </div>
      )}
      {!searching && !open && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          Paste a list of names
        </Button>
      )}
      {!searching && open && (
        <div className="space-y-2">
          <Field
            label="New players, one name on each line"
            hint="For people who are not on OpenScorer. A name that is, or sounds like, someone already there is not added: you decide those one at a time."
            error={
              tooMany
                ? `Paste up to ${MAX_PASTED_NAMES} names at a time`
                : undefined
            }
          >
            {(control) => (
              <Textarea
                {...control}
                rows={5}
                autoCorrect="off"
                autoCapitalize="words"
                spellCheck={false}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={disabled || names.length === 0 || tooMany}
              loading={progress !== null}
              onClick={() => void add()}
            >
              {names.length === 0
                ? "Add new players"
                : names.length === 1
                  ? "Add 1 new player"
                  : `Add ${names.length} new players`}
            </Button>
            {progress && (
              <span className="text-xs text-muted-foreground" role="status">
                {progress}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
