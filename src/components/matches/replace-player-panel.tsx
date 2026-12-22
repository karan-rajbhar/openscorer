"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ds/button";
import {
  PlayerPicker,
  PlayerSearchContext,
} from "~/app/matches/[id]/score/components/PlayerPicker";
import { PlayerDescribeContext } from "~/components/players/recent-players";
import {
  replacePlayerInMatch,
  type ReplacedPlayer,
} from "~/app/matches/mutations";
import { addExistingPlayerQuick, createPlayerQuick } from "~/app/teams/actions";
import { partInWords, type MatchPart } from "~/lib/match-players";
import type { MatchTeam } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import type { FoundPlayer, PlayerSearchResult } from "~/lib/player-search";
import { byName } from "~/lib/player-order";

/**
 * Opened under a player's row on the Players page: who really played
 * instead of them (their team's squad players with no part in the match,
 * or one found / added by name), what moves across, and Replace
 * (`replacePlayerInMatch`).
 */
export function ReplacePlayerPanel({
  id,
  matchId,
  clubId,
  part,
  team,
  inMatch,
  onDone,
  onCancel,
}: {
  id?: string;
  matchId: string;
  /** The match's club: its members come first in a search. */
  clubId?: string | null;
  /** The player recorded by mistake. */
  part: MatchPart;
  /** The team they played for, with its squad. */
  team: MatchTeam;
  /** Everyone with a part in the match (never offered: figures would merge). */
  inMatch: ReadonlySet<string>;
  /** Done; `leftover` says what can be tidied up afterwards. */
  onDone: (leftover: ReplacedPlayer | null) => void;
  onCancel: () => void;
}) {
  const [toId, setToId] = useState<string | null>(null);
  // Players added to the squad from here, listed at once.
  const [added, setAdded] = useState<
    { id: string; name: string; username?: string | null }[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const candidates = useMemo(() => {
    const squad = byName(
      (team.team_players ?? [])
        .filter((tp) => !inMatch.has(tp.user_id))
        .map((tp) => ({
          id: tp.user_id,
          name: tp.user?.full_name ?? "Player",
          username: tp.user?.username,
        })),
      (p) => p.name,
    );
    return [...squad, ...added.filter((a) => !squad.some((s) => s.id === a.id))];
  }, [team, inMatch, added]);
  const to = candidates.find((c) => c.id === toId) ?? null;
  // The squad's others: typed all the same, they show with why, and a new
  // player of their name is asked about.
  const alsoNamed = useMemo(
    () =>
      (team.team_players ?? [])
        .filter((tp) => inMatch.has(tp.user_id))
        .map((tp) => ({
          id: tp.user_id,
          name: tp.user?.full_name ?? "Player",
          username: tp.user?.username ?? null,
          unavailable: "Already in this match",
        })),
    [team, inMatch],
  );

  // Someone with a part in the match stays listed and says so: left out,
  // they would look as if not on OpenScorer.
  const describe = useCallback(
    (p: FoundPlayer): FoundPlayer =>
      inMatch.has(p.id) ? { ...p, unavailable: "Already in this match" } : p,
    [inMatch],
  );
  const findPlayers = useCallback(
    async (query: string): Promise<PlayerSearchResult> => {
      const found = await lookUpPlayers(query, { clubId });
      return { ...found, players: found.players.map(describe) };
    },
    [clubId, describe],
  );

  const addToSquad = async (name: string, existingId?: string) => {
    setError(null);
    try {
      const res = existingId
        ? await addExistingPlayerQuick(team.id, existingId, matchId)
        : await createPlayerQuick(team.id, name, matchId);
      if (res.error || !res.data) {
        setError(res.error ?? "The player could not be added");
        return null;
      }
      const player = { id: res.data.user_id, name: res.data.full_name };
      setAdded((prev) => [...prev, player]);
      return player.id;
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
      return null;
    }
  };

  const replace = () => {
    if (!to) return;
    setError(null);
    startTransition(async () => {
      let res: Awaited<ReturnType<typeof replacePlayerInMatch>>;
      try {
        res = await replacePlayerInMatch(matchId, part.id, to.id);
      } catch {
        setError(NETWORK_ERROR_MESSAGE);
        return;
      }
      if (!res.success) {
        setError(res.error ?? "The player could not be replaced");
        return;
      }
      toast.success(`${part.name} replaced with ${to.name}.`);
      onDone(res.leftover ?? null);
    });
  };

  const question = `Who really played instead of ${part.name}?`;
  return (
    <div id={id} className="space-y-3 bg-muted/40 px-4 py-3.5">
      <p className="text-sm font-medium text-foreground">{question}</p>
      <PlayerSearchContext.Provider value={findPlayers}>
        <PlayerDescribeContext.Provider value={describe}>
          <PlayerPicker
            label={question}
            rows={candidates}
            alsoNamed={alsoNamed}
            selectedId={toId}
            onSelect={setToId}
            addPlayer={{ teamName: team.name, onAdd: addToSquad }}
            showUsernames
            emptyMessage={`Everyone in ${team.name}'s squad has a part in this match. Type a name to add the player who played.`}
          />
        </PlayerDescribeContext.Provider>
      </PlayerSearchContext.Provider>
      {to && (
        <p className="rounded-lg bg-primary-soft px-3.5 py-3 text-sm text-primary-soft-foreground">
          {part.name}&apos;s {partInWords(part)} in this match move to{" "}
          {to.name}. The score stays the same, and {part.name} stays in the
          squad.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={replace} loading={pending} disabled={!to}>
          Replace
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
