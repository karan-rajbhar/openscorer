"use client";

import { GitMerge } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { mergeAuctionPlayer } from "~/app/tournaments/auction-actions";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { SearchField } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { PlayerSearchNote } from "~/components/players/player-search-note";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { PoolPlayer } from "~/lib/auction/types";
import { usePlayerSearch } from "~/lib/hooks/usePlayerSearch";
import { lookUpPlayers } from "~/lib/player-lookup";
import {
  foundPlayerHint,
  typedHandle,
  type FoundPlayer,
} from "~/lib/player-search";
import { attempt } from "./attempt";
import { wrapLabel } from "./classes";

/**
 * A player the auction added as new turns out to be on CricScore already:
 * find who they are, see what happens, and merge. One player is left in
 * the auction, the one picked; the profile made for the new name goes.
 * Two steps in one dialog (find, then confirm), never a dialog over it.
 */
export function MergeDialog({
  tournamentId,
  clubId,
  player,
  onOpenChange,
}: {
  tournamentId: string;
  clubId: string | null;
  /** The player added as new: merged away. */
  player: Pick<PoolPlayer, "id" | "name">;
  onOpenChange: (open: boolean) => void;
}) {
  // Starts on their own name: the real player usually shares it.
  const [query, setQuery] = useState(player.name);
  const [chosen, setChosen] = useState<FoundPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = query.trim();
  const searchable = (typedHandle(trimmed) ?? trimmed).length >= 2;
  const find = useCallback(
    (q: string) => lookUpPlayers(q, clubId ? { clubId } : undefined),
    [clubId],
  );
  const search = usePlayerSearch(searchable ? trimmed : "", find);
  const found = search.players.filter((p) => p.id !== player.id);

  const merge = async () => {
    if (!chosen) return;
    setBusy(true);
    const done = await attempt(() =>
      mergeAuctionPlayer(tournamentId, player.id, chosen.id),
    );
    setBusy(false);
    if (done) {
      toast.success(`${player.name} is ${done.name} from now on`);
      onOpenChange(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-balance [overflow-wrap:anywhere]">
            {chosen
              ? `Merge into ${chosen.name}?`
              : `Who is ${player.name} on CricScore?`}
          </DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {chosen
              ? `${chosen.name} takes ${player.name}'s place in the auction, with their category, price and anything the auction did with them. The profile made for ${player.name} is removed. This cannot be undone.`
              : `${player.name} was added as a new player. If they are already on CricScore, find them here and the auction keeps one player.`}
          </DialogDescription>
        </DialogHeader>
        {chosen ? (
          <ListCard className="my-2">
            <ListRow
              leading={<Avatar name={chosen.name} size="sm" />}
              title={chosen.name}
              subtitle={foundPlayerHint(chosen)}
            />
          </ListCard>
        ) : (
          <div className="space-y-2 py-2">
            <SearchField
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              placeholder="Name or @username"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search players"
            />
            {searchable && found.length > 0 && (
              <ListCard
                role="group"
                aria-label="Players found"
                className="sm:max-h-[280px] sm:overflow-y-auto"
              >
                {found.map((p) => (
                  <ListRow
                    key={p.id}
                    onClick={() => setChosen(p)}
                    label={`${p.name}: merge ${player.name} into them`}
                    leading={<Avatar name={p.name} size="sm" />}
                    title={p.name}
                    subtitle={foundPlayerHint(p)}
                    trailing={
                      <GitMerge
                        className="h-4 w-4 text-primary"
                        aria-hidden="true"
                      />
                    }
                  />
                ))}
              </ListCard>
            )}
            {searchable && (
              <PlayerSearchNote
                search={search}
                query={trimmed}
                listed={found.length}
              />
            )}
          </div>
        )}
        <DialogFooter>
          {chosen ? (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setChosen(null)}
              >
                Back
              </Button>
              <Button
                variant="destructive"
                className={wrapLabel.md}
                loading={busy}
                onClick={() => void merge()}
              >
                Merge into {chosen.name}
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
