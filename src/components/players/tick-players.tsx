"use client";

import { Check } from "lucide-react";
import { Button } from "~/components/ds/button";
import { ListCard, ListRow } from "~/components/ds/list";
import { myPlayerHint, type MyPlayer } from "~/lib/my-players";
import { cn } from "~/lib/utils";

/**
 * The user's own players as a list to tick, and one button that adds
 * everyone ticked together: a side made for the day is picked from the
 * people who play every week, and a name typed and a wait for each was
 * the slow part of setting a match up. `players`: who can still join
 * (narrowed by what is typed); `picked` may hold people the narrowing
 * hides, and the button counts them all.
 */
export function TickPlayers({
  players,
  picked,
  teamName,
  saving = false,
  disabled = false,
  onToggle,
  onAdd,
}: {
  players: readonly MyPlayer[];
  picked: ReadonlySet<string>;
  teamName: string;
  /** The ticked players are being added now. */
  saving?: boolean;
  disabled?: boolean;
  onToggle: (id: string) => void;
  onAdd: () => void;
}) {
  if (players.length === 0 && picked.size === 0) return null;
  return (
    <div className="space-y-2">
      {players.length > 0 && (
        <div role="group" aria-label="Your players" className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Your players</span>
            {" · "}
            Tick everyone playing for {teamName}, then add them together.
          </p>
          <ListCard className="max-h-72 overflow-y-auto overscroll-contain">
            {players.map((p) => {
              const on = picked.has(p.id);
              return (
                <ListRow
                  key={p.id}
                  onClick={() => onToggle(p.id)}
                  disabled={disabled || saving}
                  selected={on}
                  pressed={on}
                  className="min-h-12 py-1.5"
                  leading={
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        on
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background",
                      )}
                    >
                      {on && <Check className="h-3.5 w-3.5" />}
                    </span>
                  }
                  title={p.name}
                  subtitle={myPlayerHint(p)}
                />
              );
            })}
          </ListCard>
        </div>
      )}
      {picked.size > 0 && (
        <Button
          type="button"
          className="w-full"
          loading={saving}
          disabled={disabled || saving}
          onClick={onAdd}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">
            Add {picked.size} {picked.size === 1 ? "player" : "players"} to{" "}
            {teamName}
          </span>
        </Button>
      )}
    </div>
  );
}
