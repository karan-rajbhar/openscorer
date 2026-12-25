"use client";

import { useCallback, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  focusDialogItself,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Search, UserPlus } from "lucide-react";
import {
  addExistingPlayersQuick,
  addPlayerToTeam,
  createPlayerQuick,
} from "~/app/teams/actions";
import { PasteButton, PasteNames } from "~/components/auction/paste-names";
import { usePastedList } from "~/components/auction/use-pasted-list";
import { TickPlayers } from "~/components/players/tick-players";
import { intoTeam } from "~/lib/auction/into-team";
import { outSaid } from "~/lib/auction/pasted";
import { useAuth } from "~/lib/auth";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { matchMyPlayers, noteMyPlayers } from "~/lib/my-players";
import {
  ExistingPlayerRow,
  NewPlayerRow,
  PeopleGroup,
  PeopleHeading,
  SamePlayerQuestion,
} from "~/components/players/player-choices";
import { PlayerSearchNote } from "~/components/players/player-search-note";
import { RecentPlayers } from "~/components/players/recent-players";
import { toast } from "sonner";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import {
  SUGGESTIONS_SHOWN,
  typedHandle,
  typedPlayer,
  whyNotAddable,
  type FoundPlayer,
} from "~/lib/player-search";
import { rememberPlayer } from "~/lib/recent-players";

interface AddPlayerDialogProps {
  teamId: string;
  /** "Already in <team>" for someone found who is in the squad. */
  teamName?: string;
  /** Who is in the squad now: found, they are listed but cannot be added. */
  squad?: readonly FoundPlayer[];
  /** The team's club: its members come first in a search. */
  clubId?: string | null;
  onSuccess?: () => void;
}

/**
 * Adds players to a team: the user's own regulars ticked off a list and
 * added together, a registered player found as a name is typed, a new
 * player made from a name when they are not on the platform yet, or a
 * whole list of names pasted. It stays open from one player to the next (a
 * squad is eleven or more of them) and closes when the user is done.
 */
export function AddPlayerDialog({
  teamId,
  teamName = "the squad",
  squad = [],
  clubId,
  onSuccess,
}: AddPlayerDialogProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Added since the box opened: no longer offered, and listed so the user
  // sees the squad filling.
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  // Ticked, and not taken: a toast is gone before anybody misses one of many.
  const [leftOut, setLeftOut] = useState<
    { id: string; name: string; reason: string }[]
  >([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const { user: me } = useAuth();
  // The people the user's own teams are made of, once the box is open.
  const regulars = useMyPlayers(open ? me?.id : null);

  const trimmed = typedPlayer(query);
  const handle = typedHandle(trimmed);
  const searchable = (handle ?? trimmed).length >= 2;
  const find = useCallback(
    (q: string) => lookUpPlayers(q, clubId ? { clubId } : undefined),
    [clubId],
  );
  const search = usePlayerSearch(searchable ? trimmed : "", find);
  // Each found person says who they are, or why they cannot be added
  // (P1, /design#spec-add-player): someone in this squad stays listed.
  const inSquad = new Set([...squad, ...added].map((p) => p.id));
  const tickable = matchMyPlayers(
    regulars.filter((p) => !inSquad.has(p.id)),
    trimmed,
  );
  const tickableIds = new Set(tickable.map((p) => p.id));
  // Those ticked who can still join (one added by name meanwhile no
  // longer counts).
  const ticked = new Set([...picked].filter((id) => !inSquad.has(id)));
  // Those in the squad first: seeing them there answers the question.
  const found = search.players.filter((p) => !tickableIds.has(p.id));
  const results = [
    ...found
      .filter((p) => inSquad.has(p.id))
      .map((p) => ({
        ...p,
        teams: [...new Set([...(p.teams ?? []), teamName])],
      })),
    ...found.filter((p) => !inSquad.has(p.id)),
  ];
  const shown = results.slice(0, SUGGESTIONS_SHOWN);
  const sameName = useSameNameCheck(trimmed, [
    ...(trimmed
      ? tickable.map(({ id, name, username }) => ({ id, name, username }))
      : []),
    ...results,
  ]);

  const twin = sameName.asking ? sameName.twin : null;

  /** The pasted list is shown in place of the search. */
  const [pasting, setPasting] = useState(false);
  const list = usePastedList({
    into: intoTeam(teamId, (players) => {
      noteMyPlayers(players, teamName);
      setAdded((prev) => [...prev, ...players]);
      onSuccess?.();
    }),
    clubId: clubId ?? null,
    mine: regulars,
    people: [
      ...squad,
      ...added.filter((a) => squad.every((p) => p.id !== a.id)),
    ],
    onBusy: setBusy,
    onDone: () => setPasting(false),
  });

  const openChange = (next: boolean) => {
    setOpen(next);
    // Opened again it starts with the search, unless something is on its way.
    if (next && busy === null) {
      setPasting(false);
      list.ask(null);
    }
    if (!next) {
      setQuery("");
      setPicked(new Set());
      setAdded([]);
      setLeftOut([]);
    }
  };
  // Stays open for the next player: the name box is ready again.
  const finish = (message: string, players: { id: string; name: string }[]) => {
    toast.success(message);
    noteMyPlayers(players, teamName);
    setAdded((prev) => [...prev, ...players]);
    setQuery("");
    // Not for people ticked off the list: the keyboard would lie over the rest.
    if (query) inputRef.current?.focus();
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
      const refused = res.data.refused.map(({ user_id: id, reason }) => ({
        id,
        name: regulars.find((p) => p.id === id)?.name ?? "A player",
        reason,
      }));
      setLeftOut((prev) => [
        ...prev.filter((p) => refused.every((r) => r.id !== p.id)),
        ...refused,
      ]);
      // Closed by then, the box cannot say it.
      if (!inputRef.current) {
        for (const said of outSaid(refused)) toast.error(said);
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

  const trigger = (
    <DialogTrigger asChild>
      <Button size="sm">
        <UserPlus className="h-4 w-4" />
        Add player
      </Button>
    </DialogTrigger>
  );
  if (pasting) {
    return (
      <Dialog open={open} onOpenChange={openChange}>
        {trigger}
        <DialogContent className="sm:max-w-[440px]">
          <PasteNames
            list={list}
            busy={busy}
            there={inSquad}
            onBack={() => setPasting(false)}
          />
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={openChange}>
      {trigger}
      <DialogContent
        className="sm:max-w-[440px]"
        onOpenAutoFocus={focusDialogItself}
      >
        <DialogHeader>
          <DialogTitle>Add players to squad</DialogTitle>
          <DialogDescription>
            {tickable.length > 0
              ? "Tick your own players, or search by name or @username."
              : "Search by name or @username. Someone new is added from here too."}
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
              // With nobody to tick, typing is all one can do. Not again over
              // a squad just filled from a list.
              autoFocus={tickable.length === 0 && added.length === 0}
              ref={inputRef}
              className="pl-9"
            />
          </div>

          {!trimmed && (
            <PasteButton
              waiting={list.waiting}
              disabled={busy !== null}
              onClick={() => setPasting(true)}
            />
          )}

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

          {searchable && (
            <>
              {results.length > 0 && (
                <PeopleGroup
                  label="Already on OpenScorer"
                  note="Same person? Pick them, so all their matches stay together."
                >
                  <div className="space-y-1 sm:max-h-[300px] sm:overflow-y-auto">
                    {shown.map((user) => (
                      <ExistingPlayerRow
                        key={user.id}
                        player={user}
                        blocked={whyNotAddable(user, teamName)}
                        teamName={teamName}
                        adding={busy === user.id}
                        disabled={busy !== null}
                        onPick={(p) => void addExisting(p)}
                      />
                    ))}
                  </div>
                </PeopleGroup>
              )}
              <PlayerSearchNote
                search={{
                  ...search,
                  more: search.more || results.length > shown.length,
                }}
                query={trimmed}
                listed={results.length}
              />
            </>
          )}

          {/* Last: creating is a separate choice from picking, made once the
              search has answered (P1). */}
          {searchable &&
            handle === null &&
            (twin ? (
              <SamePlayerQuestion
                key={twin.id}
                twin={twin}
                name={trimmed}
                exact={sameName.exact}
                teamName={teamName}
                inSquad={inSquad.has(twin.id)}
                blocked={
                  inSquad.has(twin.id) ? null : whyNotAddable(twin, teamName)
                }
                adding={busy}
                onPick={
                  inSquad.has(twin.id) ? undefined : () => void addExisting(twin)
                }
                onDismiss={() => setQuery("")}
                onAddNew={() => void createNew()}
              />
            ) : (
              <div className="space-y-1">
                {results.length + tickable.length > 0 && (
                  <PeopleHeading>Not one of them?</PeopleHeading>
                )}
                <NewPlayerRow
                  name={trimmed}
                  teamName={teamName}
                  adding={busy === "new"}
                  disabled={busy !== null || search.status === "searching"}
                  onAdd={() => void createNew()}
                />
              </div>
            ))}
          {outSaid(leftOut).map((said) => (
            <p
              key={said}
              role="alert"
              className="text-xs text-destructive wrap-anywhere"
            >
              {said}
            </p>
          ))}
          <div className="flex items-center gap-3">
            <p
              className="min-w-0 flex-1 text-xs text-muted-foreground wrap-anywhere"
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
