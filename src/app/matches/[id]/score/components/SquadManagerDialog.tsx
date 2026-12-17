"use client";

import { useContext, useMemo, useState } from "react";
import { Loader2, Search, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  PlayerSearchNote,
  SameNameNote,
} from "~/components/players/player-search-note";
import {
  useYourPlayers,
  YourPlayers,
} from "~/components/players/your-players";
import { canDeriveSquadPlayerId } from "~/lib/squad-player-id";
import { removePlayerFromTeam } from "~/app/teams/actions";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import type { TeamPlayer } from "~/lib/match-types";
import {
  foundPlayerHint,
  playerMatches,
  SUGGESTIONS_SHOWN,
  typedHandle,
  whyNotAddable,
  type FoundPlayer,
} from "~/lib/player-search";
import { noteMyPlayers } from "~/lib/my-players";
import { rememberPlayer } from "~/lib/recent-players";
import { roleLabel } from "./player-rows";
import { ConfirmDialog } from "~/components/ui/confirm-dialog";
import { PlayerSearchContext } from "./PlayerPicker";
import { byName } from "~/lib/player-order";

export interface SquadTeam {
  id: string;
  name: string;
  players: TeamPlayer[];
}

export interface SquadManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  batting: SquadTeam | null;
  bowling: SquadTeam | null;
  /** Ids of players currently at the crease / bowling. */
  activeIds: Set<string>;
  /**
   * By team id: the players who have played for that team in this match
   * (`playedForTeams`). Someone in both squads who played for the other
   * side has not played for this one, so they can come off its squad.
   */
  usedIds: ReadonlyMap<string, ReadonlySet<string>>;
  dismissedIds: Set<string>;
  /**
   * Adds a player to the side: a brand-new record named `name`, or with
   * `existingId` that registered player (the scorer's route, so the match's
   * co-scorers may add players too).
   */
  onCreatePlayer: (
    side: "batting" | "bowling",
    name: string,
    existingId?: string,
  ) => Promise<unknown>;
  /** Called after any roster change so the page can reload squads. */
  onChanged: () => Promise<void> | void;
  isProcessing: boolean;
  /**
   * Without signal a player can still be added (the addition is queued
   * with the scoring, on a phone that can work the new id out); taking
   * one out, and finding registered players, need the server.
   */
  isOffline?: boolean;
}

const NOBODY: ReadonlySet<string> = new Set();

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function SquadPanel({
  side,
  team,
  activeIds,
  usedIds,
  dismissedIds,
  onCreatePlayer,
  onChanged,
  isProcessing,
  isOffline,
}: {
  side: "batting" | "bowling";
  team: SquadTeam;
  activeIds: Set<string>;
  usedIds: ReadonlySet<string>;
  dismissedIds: Set<string>;
  onCreatePlayer: SquadManagerDialogProps["onCreatePlayer"];
  onChanged: SquadManagerDialogProps["onChanged"];
  isProcessing: boolean;
  isOffline: boolean;
}) {
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The player the scorer asked to remove (removal waits for a confirm). */
  const [removing, setRemoving] = useState<{
    userId: string;
    name: string;
  } | null>(null);

  const rosterIds = useMemo(
    () => new Set(team.players.map((p) => p.user_id)),
    [team.players],
  );

  // Search registered players as the scorer types: the same search as the
  // pickers', so it says who is in which squad of this match.
  const findPlayers = useContext(PlayerSearchContext) ?? undefined;
  const activeQuery = query.trim();
  const handle = typedHandle(activeQuery);
  const searchable = (handle ?? activeQuery).length >= 2 && !isOffline;
  const search = usePlayerSearch(searchable ? activeQuery : "", findPlayers);
  const foundIds = new Set(search.players.map((p) => p.id));
  // Whether a player can be added now: always with signal; without, where
  // the phone can work a new player's id out (the addition is queued).
  const canAdd = !isOffline || canDeriveSquadPlayerId();
  // The scorer's own players (kept on the phone), with no request.
  const yours = useYourPlayers(canAdd ? activeQuery : "", team.name, rosterIds);
  const yourIds = new Set(yours.map((y) => y.player.id));
  const elsewhere = search.players.filter(
    (u) => !rosterIds.has(u.id) && !yourIds.has(u.id),
  );
  const visibleResults = elsewhere.slice(0, SUGGESTIONS_SHOWN);
  const more = search.more || elsewhere.length > SUGGESTIONS_SHOWN;

  const q = normalize(query);
  const sameName = useSameNameCheck(q, [
    ...(q ? yours.map((y) => y.player) : []),
    ...elsewhere,
  ]);
  // A to Z (a player added from here joins the list in place).
  const filtered = byName(
    q
      ? team.players.filter(
          (p) =>
            foundIds.has(p.user_id) ||
            playerMatches(q, {
              name: p.user?.full_name ?? "",
              username: p.user?.username,
            }),
        )
      : team.players,
    (p) => p.user?.full_name,
  );
  // A new player waits for the search, and "@name" never names one.
  const canAddNew =
    handle === null && canAdd && search.status !== "searching";
  const hasPlayed = (id: string) => activeIds.has(id) || usedIds.has(id);
  const played = filtered.filter((p) => hasPlayed(p.user_id));
  const yetToPlay = filtered.filter((p) => !hasPlayed(p.user_id));
  const duplicate = q
    ? team.players.find((p) => normalize(p.user?.full_name ?? "") === q)
    : undefined;

  const addExisting = async (u: FoundPlayer) => {
    if (!canAdd) return;
    setBusyId(u.id);
    try {
      await onCreatePlayer(side, u.name, u.id);
      rememberPlayer(u);
      noteMyPlayers([u], team.name);
      setQuery("");
    } finally {
      setBusyId(null);
    }
  };

  // Squads are the teams' rosters: removing a player takes them off the
  // team itself, for its other matches too.
  const remove = async (userId: string, name: string) => {
    setBusyId(userId);
    try {
      const res = await removePlayerFromTeam(team.id, userId);
      if (res.error) toast.error(res.error);
      else {
        toast.success(`${name} removed from ${team.name}`);
        await onChanged();
      }
    } catch {
      toast.error(`No connection: ${name} is still in ${team.name}.`);
    } finally {
      setBusyId(null);
    }
  };

  const createNew = async () => {
    const name = query.trim().replace(/\s+/g, " ");
    if (!name || !canAdd || !sameName.allow()) return;
    setBusyId("new");
    try {
      const res = (await onCreatePlayer(side, name)) as
        | { data?: { user_id?: string } | null }
        | undefined;
      if (res?.data?.user_id) {
        rememberPlayer({ id: res.data.user_id, name });
        noteMyPlayers([{ id: res.data.user_id, name }], team.name);
      }
      setQuery("");
    } finally {
      setBusyId(null);
    }
  };

  const renderRow = (p: TeamPlayer) => {
    const name = p.user?.full_name ?? "Player";
    const active = activeIds.has(p.user_id);
    const out = dismissedIds.has(p.user_id);
    const role = roleLabel(p.role_in_team);
    // Players who have taken part cannot be removed, so no button for them.
    const removable = !hasPlayed(p.user_id);
    return (
      <li
        key={p.user_id}
        className="flex min-h-11 items-center gap-2 rounded-lg border border-border/60 py-1 pl-3 pr-1 text-sm [contain-intrinsic-size:auto_44px] [content-visibility:auto]"
      >
        <span className="min-w-0 flex-1 truncate font-medium">
          {name}
          {role && (
            <span className="ml-1 font-normal text-muted-foreground">
              {role}
            </span>
          )}
        </span>
        {active && (
          <span className="shrink-0 text-xs text-primary">
            {side === "batting" ? "Batting" : "Bowling"}
          </span>
        )}
        {out && (
          <span className="shrink-0 pr-2 text-xs text-destructive">Out</span>
        )}
        {removable && (
          // The word, not a bare bin: what it takes them out of (the
          // team, not only this match) is said in the confirm (S10).
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0 px-3 text-muted-foreground hover:text-destructive"
            aria-label={`Remove ${name} from ${team.name}`}
            disabled={busyId === p.user_id || isProcessing || isOffline}
            onClick={() => setRemoving({ userId: p.user_id, name })}
          >
            {busyId === p.user_id ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Remove"
            )}
          </Button>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.name ?? "this player"} from ${team.name}?`}
        description={`They leave the team, not just this match: they will not be in ${team.name}'s squad for its other matches either. A team admin can add them back.`}
        confirmLabel="Remove from team"
        cancelLabel="Keep"
        destructive
        busy={busyId !== null}
        onConfirm={() => {
          const who = removing;
          setRemoving(null);
          if (who) void remove(who.userId, who.name);
        }}
      />
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          id={`find-player-${side}`}
          type="search"
          name="playerSearch"
          autoComplete="off"
          aria-label={`Find or add a player for ${team.name}`}
          placeholder="Search name or @username"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              q &&
              filtered.length === 0 &&
              visibleResults.length === 0 &&
              yours.length === 0 &&
              canAddNew &&
              search.status !== "failed"
            ) {
              e.preventDefault();
              void createNew();
            }
          }}
          className="h-11 pl-9"
        />
      </div>

      {isOffline && (
        <p className="text-xs text-muted-foreground">
          {canAdd
            ? "No signal: a player you add is kept on this phone and sent when it is back. Taking one out needs a connection."
            : "Changing squads needs a connection."}
        </p>
      )}

      {canAdd && (
        <YourPlayers
          rows={yours}
          label={q ? "From your teams" : "Your players"}
          teamName={team.name}
          disabled={isProcessing || busyId !== null}
          adding={busyId}
          onPick={(p) => void addExisting(p)}
        />
      )}

      {/* Existing players before "new player": most names being typed
          belong to someone who is already here. */}
      {visibleResults.length > 0 && (
        <section aria-label="Registered players" className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            On CricScore
          </p>
          <ul className="space-y-1 sm:max-h-40 sm:overflow-y-auto">
            {visibleResults.map((u) => {
              const blocked = whyNotAddable(u, team.name);
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    disabled={
                      busyId === u.id || isProcessing || blocked !== null
                    }
                    onClick={() => void addExisting(u)}
                    aria-label={
                      blocked
                        ? `${u.name}: ${blocked}`
                        : `Add ${u.name} to ${team.name}`
                    }
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {u.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {blocked ?? foundPlayerHint(u)}
                      </span>
                    </span>
                    {busyId === u.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      !blocked && <UserPlus className="h-4 w-4 text-primary" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {searchable && (
        <PlayerSearchNote
          search={{ ...search, more }}
          query={activeQuery}
          listed={visibleResults.length + filtered.length}
        />
      )}

      {q && handle === null && (
        <div className="space-y-1">
          {duplicate && (
            <p className="text-xs text-warning">
              {duplicate.user?.full_name} is already in {team.name}. Add another
              player only if this is a different person.
            </p>
          )}
          {sameName.asking && sameName.twin && (
            <SameNameNote twin={sameName.twin} />
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full justify-start gap-2"
            disabled={isProcessing || !canAddNew || busyId === "new"}
            onClick={() => void createNew()}
          >
            {busyId === "new" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden />
            )}
            <span className="truncate">
              {sameName.asking
                ? `Yes, add a second “${query.trim()}”`
                : `${duplicate ? "Add another" : "Add"} “${query.trim()}” as a new player`}
            </span>
          </Button>
        </div>
      )}

      {team.players.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          No players in {team.name} yet. Type a name above to add one.
        </p>
      ) : (
        <div className="space-y-3 sm:max-h-[42dvh] sm:overflow-y-auto sm:overscroll-contain">
          {yetToPlay.length > 0 && (
            <section aria-label="Yet to play" className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Yet to play ({yetToPlay.length})
                </p>
                {!q && team.players.length < 11 && (
                  <span className="text-xs text-warning">
                    {11 - team.players.length} short of XI
                  </span>
                )}
              </div>
              <ul className="space-y-1">{yetToPlay.map(renderRow)}</ul>
            </section>
          )}
          {played.length > 0 && (
            <section aria-label="Played in this match" className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Played in this match ({played.length}), cannot be removed
              </p>
              <ul className="space-y-1">{played.map(renderRow)}</ul>
            </section>
          )}
          {q && filtered.length === 0 && !searchable && (
            <p className="px-1 text-sm text-muted-foreground">
              Nobody in {team.name} matches “{query.trim()}”.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * In-match squad management: see both squads, find, add (new or
 * registered) and remove anyone who has not yet taken part in the match.
 */
export function SquadManagerDialog({
  open,
  onOpenChange,
  batting,
  bowling,
  activeIds,
  usedIds,
  dismissedIds,
  onCreatePlayer,
  onChanged,
  isProcessing,
  isOffline = false,
}: SquadManagerDialogProps) {
  const [side, setSide] = useState<"batting" | "bowling">("batting");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-muted-foreground" aria-hidden />{" "}
            Squads
          </DialogTitle>
          <DialogDescription>
            New players can bat or bowl straight away.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={side}
          onValueChange={(v) => setSide(v as "batting" | "bowling")}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger
              value="batting"
              className="truncate text-xs font-medium"
            >
              {batting?.name ?? "Batting"} ({batting?.players.length ?? 0})
            </TabsTrigger>
            <TabsTrigger
              value="bowling"
              className="truncate text-xs font-medium"
            >
              {bowling?.name ?? "Bowling"} ({bowling?.players.length ?? 0})
            </TabsTrigger>
          </TabsList>
          {(["batting", "bowling"] as const).map((s) => {
            const team = s === "batting" ? batting : bowling;
            return (
              <TabsContent key={s} value={s} className="pt-3">
                {team && (
                  <SquadPanel
                    side={s}
                    team={team}
                    activeIds={activeIds}
                    usedIds={usedIds.get(team.id) ?? NOBODY}
                    dismissedIds={dismissedIds}
                    onCreatePlayer={onCreatePlayer}
                    onChanged={onChanged}
                    isProcessing={isProcessing}
                    isOffline={isOffline}
                  />
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
