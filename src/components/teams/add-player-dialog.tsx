"use client";

import { useCallback, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Search, UserPlus, Loader2 } from "lucide-react";
import {
  addExistingPlayersQuick,
  addPlayerToTeam,
  createPlayerQuick,
} from "~/app/teams/actions";
import { TickPlayers } from "~/components/players/tick-players";
import { useAuth } from "~/lib/auth";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { matchMyPlayers, noteMyPlayers } from "~/lib/my-players";
import {
  PlayerSearchNote,
  SameNameNote,
} from "~/components/players/player-search-note";
import { RecentPlayers } from "~/components/players/recent-players";
import { toast } from "sonner";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import {
  foundPlayerHint,
  typedHandle,
  whyNotAddable,
  type FoundPlayer,
} from "~/lib/player-search";
import { Avatar } from "~/components/ds/avatar";
import { rememberPlayer } from "~/lib/recent-players";

interface AddPlayerDialogProps {
  teamId: string;
  /** "Already in <team>" for someone found who is in the squad. */
  teamName?: string;
  /** Who is in the squad now: found, they are listed but cannot be added. */
  squadIds?: readonly string[];
  /** The team's club: its members come first in a search. */
  clubId?: string | null;
  onSuccess?: () => void;
}

/**
 * Adds players to a team: the user's own regulars ticked off a list and
 * added together, a registered player found as a name is typed, or a new
 * player made from a name when they are not on the platform yet. It stays
 * open from one player to the next (a squad is eleven or more of them) and
 * closes when the user is done.
 */
export function AddPlayerDialog({
  teamId,
  teamName = "the squad",
  squadIds = [],
  clubId,
  onSuccess,
}: AddPlayerDialogProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Added since the box opened: no longer offered, and listed so the user
  // sees the squad filling.
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const { user: me } = useAuth();
  // The people the user's own teams are made of, once the box is open.
  const regulars = useMyPlayers(open ? me?.id : null);

  const trimmed = query.trim();
  const handle = typedHandle(trimmed);
  const searchable = (handle ?? trimmed).length >= 2;
  const find = useCallback(
    (q: string) => lookUpPlayers(q, clubId ? { clubId } : undefined),
    [clubId],
  );
  const search = usePlayerSearch(searchable ? trimmed : "", find);
  // Each found person says who they are, or why they cannot be added
  // (P1, /design#spec-add-player): someone in this squad stays listed.
  const inSquad = new Set([...squadIds, ...added.map((a) => a.id)]);
  const tickable = matchMyPlayers(
    regulars.filter((p) => !inSquad.has(p.id)),
    trimmed,
  );
  const tickableIds = new Set(tickable.map((p) => p.id));
  // Those ticked who can still join (one added by name meanwhile no
  // longer counts).
  const ticked = new Set([...picked].filter((id) => !inSquad.has(id)));
  const results = search.players
    .filter((p) => !tickableIds.has(p.id))
    .map((p) =>
      inSquad.has(p.id)
        ? { ...p, teams: [...new Set([...(p.teams ?? []), teamName])] }
        : p,
    );
  const sameName = useSameNameCheck(trimmed, [
    ...(trimmed
      ? tickable.map(({ id, name, username }) => ({ id, name, username }))
      : []),
    ...results,
  ]);

  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setPicked(new Set());
      setAdded([]);
    }
  };
  // Stays open for the next player: the name box is ready again.
  const finish = (message: string, players: { id: string; name: string }[]) => {
    toast.success(message);
    noteMyPlayers(players, teamName);
    setAdded((prev) => [...prev, ...players]);
    setQuery("");
    inputRef.current?.focus();
    onSuccess?.();
  };

  const tick = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    if (trimmed) {
      setQuery("");
      inputRef.current?.focus();
    }
  };
  // Everyone ticked, in one request.
  const addPicked = async () => {
    const ids = [...ticked];
    if (ids.length === 0 || busy) return;
    setBusy("picked");
    try {
      const res = await addExistingPlayersQuick(teamId, ids);
      if (res.error || !res.data) {
        toast.error(res.error ?? "The players could not be added");
        return;
      }
      const joined = res.data.added.map((p) => ({
        id: p.user_id,
        name: p.full_name,
      }));
      setPicked(new Set());
      const refused = res.data.refused;
      if (refused.length > 0) {
        const nameOf = (id: string) =>
          regulars.find((p) => p.id === id)?.name ?? "A player";
        toast.error(
          `${refused.map((r) => nameOf(r.user_id)).join(", ")} could not be added: ${refused[0]!.reason}`,
        );
      }
      if (joined.length > 0) {
        finish(
          joined.length === 1
            ? `${joined[0]!.name} added to the squad`
            : `${joined.length} players added to the squad`,
          joined,
        );
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(null);
    }
  };

  const addExisting = async (user: FoundPlayer) => {
    setBusy(user.id);
    try {
      const result = await addPlayerToTeam(teamId, user.id);
      if (result.error) toast.error(result.error);
      else {
        rememberPlayer(user);
        finish(`${user.name} added to the squad`, [
          { id: user.id, name: user.name },
        ]);
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(null);
    }
  };

  const createNew = async () => {
    if (!trimmed || !sameName.allow()) return;
    setBusy("new");
    try {
      const result = await createPlayerQuick(teamId, trimmed);
      if (result.error) toast.error(result.error);
      else {
        if (result.data) {
          rememberPlayer({ id: result.data.user_id, name: trimmed });
        }
        finish(
          `${trimmed} added to the squad`,
          result.data ? [{ id: result.data.user_id, name: trimmed }] : [],
        );
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="mr-2 h-4 w-4" />
          Add player
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Add players to squad</DialogTitle>
          <DialogDescription>
            Tick your own players, or type a name or @username to find
            someone. Anyone not on CricScore yet can be added as a new player.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              placeholder="Name or @username"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search players"
              autoFocus
              ref={inputRef}
              className="pl-9"
            />
          </div>

          <TickPlayers
            players={tickable}
            picked={ticked}
            teamName={teamName}
            saving={busy === "picked"}
            disabled={busy !== null}
            onToggle={tick}
            onAdd={() => void addPicked()}
          />

          {!trimmed && tickable.length === 0 && (
            <RecentPlayers
              teamName="the squad"
              exclude={inSquad}
              disabled={busy !== null}
              onPick={(p) => void addExisting(p)}
            />
          )}

          {sameName.asking && sameName.twin && (
            <SameNameNote twin={sameName.twin} />
          )}

          {searchable && (
            <div
              className="space-y-2 sm:max-h-[300px] sm:overflow-y-auto"
              aria-label="Registered players"
              role="group"
            >
              {results.map((user) => {
                const blocked = whyNotAddable(user, teamName);
                return (
                  <Button
                    key={user.id}
                    type="button"
                    variant="outline"
                    disabled={busy !== null || blocked !== null}
                    onClick={() => void addExisting(user)}
                    className="h-auto min-h-14 w-full justify-start gap-3 py-2 text-left"
                  >
                    <Avatar name={user.name} size="sm" />
                    {/* The name keeps its line; the hint says who they are
                        or why they cannot be added. */}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs font-normal text-muted-foreground">
                        {blocked ?? foundPlayerHint(user)}
                      </span>
                    </span>
                    {busy === user.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      !blocked && (
                        <UserPlus
                          className="h-4 w-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )
                    )}
                  </Button>
                );
              })}

              <PlayerSearchNote
                search={search}
                query={trimmed}
                listed={results.length}
              />
            </div>
          )}

          {/* Last, and the quiet button: creating is a separate choice from
              picking, made once the search has answered (P1). */}
          {searchable && handle === null && (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full justify-start gap-2"
              onClick={() => void createNew()}
              disabled={busy !== null || search.status === "searching"}
            >
              {busy === "new" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="truncate">
                {sameName.asking
                  ? `Yes, add a second “${trimmed}”`
                  : `Add “${trimmed}” as a new player`}
              </span>
            </Button>
          )}
          <div className="flex items-center gap-3">
            <p
              className="min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
              aria-live="polite"
            >
              {added.length > 0 &&
                `Added: ${added.map((a) => a.name).join(", ")}.`}
            </p>
            <Button
              type="button"
              variant={added.length > 0 ? "default" : "outline"}
              className="h-11 shrink-0"
              onClick={() => openChange(false)}
            >
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
