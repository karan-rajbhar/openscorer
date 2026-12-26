"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Avatar } from "~/components/ds/avatar";
import { ListCard } from "~/components/ds/list";
import { Button } from "~/components/ui/button";
import {
  Mail,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { EmptyState } from "~/components/ui/empty-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { removePlayerFromTeam, updatePlayerRole } from "~/app/teams/actions";
import { roleMark, squadRoleLine } from "~/lib/cricket";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { SendLinkDialog, SendToGroup } from "~/components/claims/send-link";
import { ClaimProfileDialog } from "~/components/teams/claim-profile-dialog";
import { CorrectNameDialog } from "~/components/teams/correct-name-dialog";
import { MergePlayerDialog } from "~/components/teams/merge-player-dialog";
import type { NamedTeam } from "~/lib/claims/types";
import { sidePath } from "~/lib/claims/words";
import { guestNote, type PlayerClaim } from "~/lib/squad-claims";
import { possibleDuplicates, type DuplicatePair } from "~/lib/player-search";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { compareNames } from "~/lib/player-order";

const ROLE_LABEL: Record<string, string> = {
  captain: "captain",
  vice_captain: "vice-captain",
  wicket_keeper: "wicket-keeper",
  player: "a regular player",
};

interface Player {
  id: string; // team_players id
  user_id: string;
  role_in_team?: string;
  jersey_number?: number;
  user?: {
    id: string;
    full_name: string;
    avatar_url?: string;
  };
}

interface PlayerListProps {
  teamId: string;
  teamName?: string;
  players: Player[];
  /**
   * Squad players without an account, for team admins only (others get
   * none): "Not on OpenScorer", or invited by email.
   */
  claims?: Record<string, PlayerClaim>;
  /** Of these, the ones another team has a say over: the team they are from. */
  guests?: Record<string, NamedTeam>;
  allowEdit?: boolean;
}

/** Captain, vice-captain and keeper head the list; the rest keep their order. */
const ROLE_RANK: Record<string, number> = {
  captain: 0,
  vice_captain: 1,
  wicket_keeper: 2,
};
const rankOf = (role?: string) => ROLE_RANK[role ?? ""] ?? 3;

/** The roles a squad row's menu offers, in this order. */
const SQUAD_ROLES = [
  ["captain", "Captain"],
  ["vice_captain", "Vice-captain"],
  ["wicket_keeper", "Wicket-keeper"],
  ["player", "Player"],
] as const;

export function PlayerList({
  teamId,
  teamName = "the team",
  players,
  claims = {},
  guests = {},
  allowEdit = false,
}: PlayerListProps) {
  const [updating, setUpdating] = useState<string | null>(null);
  const [merging, setMerging] = useState<{
    id: string;
    name: string;
    suggestion?: string;
  } | null>(
    null,
  );
  const [claiming, setClaiming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [linking, setLinking] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(
    null,
  );

  const handleRoleChange = async (userId: string, role: string) => {
    setUpdating(userId);
    try {
      const result = await updatePlayerRole(teamId, userId, role);
      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success(`Now ${ROLE_LABEL[role] ?? "a regular player"}`);
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setUpdating(null);
    }
  };

  const handleRemove = async (userId: string) => {
    if (!confirm("Remove this player from the squad? Their past matches stay."))
      return;

    setUpdating(userId);
    try {
      const result = await removePlayerFromTeam(teamId, userId);
      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success("Player removed from the squad");
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setUpdating(null);
    }
  };

  if (!players || players.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No players in this squad yet"
        description={
          allowEdit
            ? "Add players, then choose the captain, vice-captain and keeper."
            : "No players have been added to this squad yet."
        }
      />
    );
  }
  const claimOf = (userId: string) => claims[userId];
  // Captain, vice-captain and keeper first, then A to Z.
  const ordered = [...players].sort(
    (a, b) =>
      rankOf(a.role_in_team) - rankOf(b.role_in_team) ||
      compareNames(a.user?.full_name, b.user?.full_name),
  );
  // Mark the fewer: when most of the squad has no account (a club's usual
  // squad), say so once and mark the ones who are on OpenScorer instead of
  // repeating "Not on OpenScorer" on nearly every row.
  const placeholders = players.filter(
    (p) => claimOf(p.user_id)?.state === "placeholder",
  ).length;
  const markAccounts = placeholders > 0 && placeholders * 2 > players.length;
  const missing = players.filter((p) => claimOf(p.user_id)).length;

  return (
    <>
    {allowEdit && (
      <PossibleDuplicates
        teamId={teamId}
        players={players.map((p) => ({
          id: p.user_id,
          name: p.user?.full_name ?? "Player",
        }))}
        isPlaceholder={(id) => claimOf(id)?.state === "placeholder" && !guests[id]}
        onCheck={(pair) =>
          setMerging({
            id: pair.duplicate.id,
            name: pair.duplicate.name,
            suggestion: pair.keeper.name,
          })
        }
      />
    )}
    {allowEdit && missing > 0 && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-muted-foreground">
          {missing} of {players.length}{" "}
          {players.length === 1 ? "player" : "players"}{" "}
          {missing === 1 ? "is" : "are"} not on OpenScorer yet.
        </p>
        <SendToGroup team={{ id: teamId, name: teamName }} />
      </div>
    )}
    <ListCard columns aria-label="Squad">
      {ordered.map((player) => {
        const name = player.user?.full_name ?? "Player";
        const roleLine = squadRoleLine(player.role_in_team);
        const from = guests[player.user_id];
        // Only the team they are from says who they are.
        const claim = from ? undefined : claimOf(player.user_id);
        return (
          <div
            key={player.id}
            className="flex min-h-14 items-center gap-3 px-4 py-2 [contain-intrinsic-size:auto_3.5rem] [content-visibility:auto]"
          >
            {/* The avatar and the lines are the link, the whole row's
                width short of the menu: not the 20px name alone (P8). */}
            <Link
              href={`/players/${player.user_id}`}
              prefetch={false}
              className="-my-2 -ml-4 flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 pl-4 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-hidden"
            >
            <Avatar name={name} src={player.user?.avatar_url} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                {name}
                {/* The role as one mark after the name, as on the match's
                    Squads (P7). */}
                {roleMark(player.role_in_team)}
              </span>
              {roleLine && (
                <span className="block truncate text-xs text-muted-foreground">
                  {roleLine}
                </span>
              )}
              {from && (
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  From {from.name}
                </span>
              )}
              {!markAccounts && claim?.state === "placeholder" && (
                <span className="mt-0.5 inline-block rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  Not on OpenScorer
                </span>
              )}
              {markAccounts && !claimOf(player.user_id) && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  On OpenScorer
                </span>
              )}
              {claim?.state === "invited" && (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Invite sent to {claim.maskedEmail}, not signed in yet
                </span>
              )}
            </span>
            {player.jersey_number != null && (
              <span className="shrink-0 pr-1 font-score text-sm tabular-nums text-muted-foreground">
                <span className="sr-only">Shirt number </span>#
                {player.jersey_number}
              </span>
            )}
            </Link>
            {allowEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Player actions for ${name}`}
                    disabled={updating === player.user_id}
                  >
                    {updating === player.user_id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MoreHorizontal className="h-4 w-4" />
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* The role as a choice with the current one ticked, so
                      the keeper is not offered "Make wicket-keeper" (P8). */}
                  <DropdownMenuLabel>Role</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={player.role_in_team || "player"}
                    onValueChange={(role) => {
                      if (role !== (player.role_in_team || "player")) {
                        void handleRoleChange(player.user_id, role);
                      }
                    }}
                  >
                    {SQUAD_ROLES.map(([role, label]) => (
                      <DropdownMenuRadioItem key={role} value={role}>
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  {from && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href={sidePath(from)} prefetch={false}>
                          <Users className="mr-2 h-4 w-4 shrink-0" />
                          <span className="max-w-56 wrap-anywhere">
                            From {from.name}
                            <span className="block text-xs text-muted-foreground">
                              {guestNote(from)}
                            </span>
                          </span>
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  {claim && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onSelect={() =>
                          setLinking({ id: player.user_id, name })
                        }
                      >
                        <Send className="mr-2 h-4 w-4" />
                        Send their link
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          setClaiming({ id: player.user_id, name })
                        }
                      >
                        <Mail className="mr-2 h-4 w-4" />
                        {claim.state === "invited"
                          ? "Change or remove the email"
                          : "Invite by email"}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => setNaming({ id: player.user_id, name })}
                      >
                        <Pencil className="mr-2 h-4 w-4" />
                        Correct the name
                      </DropdownMenuItem>
                    </>
                  )}
                  {claim?.state === "placeholder" && (
                    <DropdownMenuItem
                      onSelect={() => setMerging({ id: player.user_id, name })}
                    >
                      <Users className="mr-2 h-4 w-4" />
                      Same person as someone else
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => handleRemove(player.user_id)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" /> Remove from squad
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        );
      })}
    </ListCard>
    {merging && (
      <MergePlayerDialog
        open
        onOpenChange={(open) => {
          if (!open) setMerging(null);
        }}
        teamId={teamId}
        player={merging}
        suggestion={merging.suggestion}
      />
    )}
    {linking && (
      <SendLinkDialog
        team={{ id: teamId, name: teamName }}
        player={linking}
        onClose={() => setLinking(null)}
      />
    )}
    {naming && (
      <CorrectNameDialog
        teamId={teamId}
        player={naming}
        onClose={() => setNaming(null)}
      />
    )}
    {claiming && (
      <ClaimProfileDialog
        open
        onOpenChange={(open) => {
          if (!open) setClaiming(null);
        }}
        team={{ id: teamId, name: teamName }}
        player={claiming}
        invitedAs={(() => {
          const claim = claimOf(claiming.id);
          return claim?.state === "invited" ? claim.maskedEmail : null;
        })()}
      />
    )}
    </>
  );
}

const noSubscribe = () => () => {};

/** Pairs dismissed on this device ("Not the same"), per team. */
const dismissedKey = (teamId: string) => `cric_dup_dismissed_${teamId}`;
const pairKey = (pair: DuplicatePair) => `${pair.duplicate.id}:${pair.keeper.id}`;

function readDismissed(teamId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(dismissedKey(teamId));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/**
 * Squad players added by name who may be someone else in the squad
 * (`possibleDuplicates`): each pair with Check, which opens the merge on
 * it, and Not the same, remembered on this device. For team admins.
 */
function PossibleDuplicates({
  teamId,
  players,
  isPlaceholder,
  onCheck,
}: {
  teamId: string;
  players: { id: string; name: string }[];
  isPlaceholder: (id: string) => boolean;
  onCheck: (pair: DuplicatePair) => void;
}) {
  // localStorage is the browser's: nothing on the server render.
  const mounted = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const [dismissedNow, setDismissed] = useState<Set<string> | null>(null);
  if (!mounted) return null;
  const dismissed = dismissedNow ?? readDismissed(teamId);
  const pairs = possibleDuplicates(players, isPlaceholder).filter(
    (p) => !dismissed.has(pairKey(p)),
  );
  if (pairs.length === 0) return null;
  const dismiss = (pair: DuplicatePair) => {
    const next = new Set(dismissed).add(pairKey(pair));
    setDismissed(next);
    try {
      window.localStorage.setItem(dismissedKey(teamId), JSON.stringify([...next]));
    } catch {
      // Storage blocked: dismissed for this visit only.
    }
  };
  return (
    <section
      aria-labelledby={`dups-${teamId}`}
      className="mb-3 space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-3"
    >
      <h3 id={`dups-${teamId}`} className="text-sm font-semibold">
        Possible duplicates
      </h3>
      <p className="text-xs text-muted-foreground">
        Added by name, they may be someone already in the squad. The same
        person twice splits their records.
      </p>
      <ul className="space-y-1.5">
        {pairs.map((pair) => (
          <li
            key={pairKey(pair)}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span className="min-w-0 text-sm">
              {pair.duplicate.name} and {pair.keeper.name}
            </span>
            <span className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => onCheck(pair)}>
                Check
              </Button>
              <Button size="sm" variant="ghost" onClick={() => dismiss(pair)}>
                Not the same
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
