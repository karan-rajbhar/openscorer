"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  cancelAuctionOwnerInvite,
  getAuctionTeamChoices,
  getPendingAuctionOwners,
  inviteAuctionOwner,
  removeAuctionOwner,
  setAuctionTeams,
} from "~/app/tournaments/auction-actions";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Chip } from "~/components/ds/chip";
import { Checkbox, Field, Input } from "~/components/ds/field";
import { inviteLink, InviteShare } from "~/components/invite-share";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { formatAmount } from "~/lib/auction/format";
import type { PendingOwner } from "~/lib/auction/store";
import type { AuctionSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionTeam } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { cn } from "~/lib/utils";

/**
 * The teams taking part and, where owners bid from their own phones, who
 * may bid for each. Owners are named by email and sign in with Google;
 * someone not on CricScore yet gets a sign-in message to pass on.
 */

/** The message an invited owner is sent: what it is for, and the link. */
export function ownerInviteMessage(
  inviter: string | undefined,
  email: string,
  team: string,
  tournament: { id: string; name: string },
): string {
  const who = inviter?.trim() || "Someone";
  return (
    `${who} invited you to bid for ${team} in the ${tournament.name} auction on CricScore\n` +
    `Open ${inviteLink(email, `/tournaments/${tournament.id}/auction`)} and sign in with Google using ${email}.`
  );
}

function ChooseTeamsDialog({
  tournamentId,
  chosen,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  chosen: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [choices, setChoices] = useState<Array<{
    id: string;
    name: string;
  }> | null>(null);
  /** The try whose answer was a failure; a new try clears it. */
  const [failedTry, setFailedTry] = useState<number | null>(null);
  const [attemptNo, setAttemptNo] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(chosen));
  const [busy, setBusy] = useState(false);
  const failed = failedTry === attemptNo;

  useEffect(() => {
    let live = true;
    getAuctionTeamChoices(tournamentId)
      .then((result) => {
        if (!live) return;
        if (result.error !== null) setFailedTry(attemptNo);
        else setChoices(result.data);
      })
      .catch(() => {
        if (live) setFailedTry(attemptNo);
      });
    return () => {
      live = false;
    };
  }, [tournamentId, attemptNo]);
  const load = () => setAttemptNo((n) => n + 1);

  const save = async () => {
    setBusy(true);
    try {
      const result = await setAuctionTeams(tournamentId, [...picked]);
      if (result.error !== null) toast.error(result.error);
      else {
        toast.success("Teams saved");
        onOpenChange(false);
      }
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Teams in the auction</DialogTitle>
          <DialogDescription>
            The teams confirmed in this tournament. Register a team on the Teams
            tab to see it here.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50dvh] space-y-3 overflow-y-auto py-2">
          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              Could not load the teams.{" "}
              <button
                type="button"
                className="font-medium underline"
                onClick={load}
              >
                Try again
              </button>
            </p>
          ) : choices === null ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading the teams
            </p>
          ) : choices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No team is confirmed in this tournament yet.
            </p>
          ) : (
            choices.map((team) => (
              <Checkbox
                key={team.id}
                label={team.name}
                checked={picked.has(team.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(team.id);
                  else next.delete(team.id);
                  setPicked(next);
                }}
              />
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={choices === null}
          >
            Save teams
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddOwnerDialog({
  tournament,
  team,
  onOpenChange,
  onInvited,
}: {
  tournament: { id: string; name: string };
  team: AuctionTeam;
  onOpenChange: (open: boolean) => void;
  onInvited: () => void;
}) {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once someone not on CricScore was invited: the message to send. */
  const [message, setMessage] = useState<string | null>(null);

  const invite = async () => {
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    setError(null);
    try {
      const result = await inviteAuctionOwner(tournament.id, team.id, address);
      if (result.error !== null) setError(result.error);
      else if (
        result.data.status === "added_owner" ||
        result.data.status === "already_owner"
      ) {
        toast.success(
          `${result.data.name ?? address} can bid for ${team.name}`,
        );
        onOpenChange(false);
      } else {
        onInvited();
        setMessage(
          ownerInviteMessage(
            user?.user_metadata?.full_name ?? user?.user_metadata?.name,
            address.toLowerCase(),
            team.name,
            tournament,
          ),
        );
      }
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add an owner for {team.name}</DialogTitle>
          <DialogDescription>
            {message
              ? "They are not on CricScore yet. Send them this message: they become an owner when they sign in."
              : "By the email they sign in to Google with. They get a Bid button for this team on the auction's page."}
          </DialogDescription>
        </DialogHeader>
        {message ? (
          <>
            <InviteShare text={message} id={`owner-invite-${team.id}`} />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form
            className="space-y-4 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              void invite();
            }}
          >
            <Field label="Email" error={error ?? undefined}>
              {(control) => (
                <Input
                  {...control}
                  type="email"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!email.trim()}>
                Add owner
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Runs a server action that answers `{ error }`, with a toast on failure. */
async function attempt(
  work: () => Promise<{ error: string | null }>,
): Promise<boolean> {
  try {
    const result = await work();
    if (result.error) {
      toast.error(result.error);
      return false;
    }
    return true;
  } catch {
    toast.error(NETWORK_ERROR_MESSAGE);
    return false;
  }
}

export function TeamsSection({
  tournament,
  auction,
  summary,
}: {
  tournament: { id: string; name: string };
  auction: AuctionDoc;
  summary: AuctionSummary;
}) {
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState<AuctionTeam | null>(null);
  const [pending, setPending] = useState<PendingOwner[]>([]);
  const ownersOn = auction.rules.owner_bidding;
  const editable = auction.status === "setup";

  // Owners invited by email who have not signed in yet. A nicety: a
  // failed read shows none, and the owners already in still show.
  const [pendingRound, setPendingRound] = useState(0);
  useEffect(() => {
    if (!ownersOn) return;
    let live = true;
    getPendingAuctionOwners(tournament.id)
      .then((result) => {
        if (live && result.error === null) setPending(result.data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ownersOn, tournament.id, pendingRound]);
  const loadPending = useCallback(() => setPendingRound((n) => n + 1), []);

  return (
    <section aria-labelledby="auction-teams" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="auction-teams"
          className="text-base font-semibold text-foreground"
        >
          Teams
        </h3>
        {editable && (
          <Button variant="outline" size="sm" onClick={() => setChoosing(true)}>
            Choose teams
          </Button>
        )}
      </div>
      {auction.teams.length === 0 ? (
        <p className={cn(cardSurface, "p-4 text-sm text-muted-foreground")}>
          No teams yet. Register teams on the Teams tab and confirm them, then
          choose them here.
        </p>
      ) : (
        <ul className={cn(cardSurface, "divide-y divide-border")}>
          {summary.teams.map(({ team, standing }) => (
            <li key={team.id} className="space-y-2 px-4 py-3">
              <div className="flex items-center gap-3">
                <TeamCrest
                  name={team.name}
                  shortName={team.short_name}
                  logoUrl={team.logo_url}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
                    {team.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {standing.count}{" "}
                    {standing.count === 1 ? "player" : "players"} ·{" "}
                    {formatAmount(standing.left, auction.rules)} left
                  </p>
                </div>
                {ownersOn && auction.status !== "finished" && (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => setAdding(team)}
                  >
                    Add owner
                  </Button>
                )}
              </div>
              {ownersOn && (
                <Owners
                  tournamentId={tournament.id}
                  team={team}
                  pending={pending.filter((p) => p.team_id === team.id)}
                  onChanged={loadPending}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {ownersOn && (
        <p className="text-xs text-muted-foreground">
          Owners bid for their team from the auction&apos;s page, signed in with
          Google.
        </p>
      )}
      {choosing && (
        <ChooseTeamsDialog
          tournamentId={tournament.id}
          chosen={auction.teams.map((team) => team.id)}
          open
          onOpenChange={setChoosing}
        />
      )}
      {adding && (
        <AddOwnerDialog
          tournament={tournament}
          team={adding}
          onOpenChange={(open) => !open && setAdding(null)}
          onInvited={loadPending}
        />
      )}
    </section>
  );
}

function Owners({
  tournamentId,
  team,
  pending,
  onChanged,
}: {
  tournamentId: string;
  team: AuctionTeam;
  pending: PendingOwner[];
  onChanged: () => void;
}) {
  if (team.owners.length + pending.length === 0) {
    return <p className="text-xs text-muted-foreground">No owner yet</p>;
  }
  return (
    <ul
      className="flex flex-wrap gap-1.5"
      aria-label={`Owners of ${team.name}`}
    >
      {team.owners.map((owner) => (
        <li key={owner.id}>
          <Chip tone="primary" className="h-7 gap-1 pr-1">
            {owner.name ?? "Owner"}
            <button
              type="button"
              className="rounded-full p-0.5 hover:bg-primary/10"
              aria-label={`Remove ${owner.name ?? "this owner"} from ${team.name}`}
              onClick={() =>
                void attempt(() =>
                  removeAuctionOwner(tournamentId, team.id, owner.id),
                )
              }
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Chip>
        </li>
      ))}
      {pending.map((invite) => (
        <li key={invite.invite_id}>
          <Chip tone="outline" className="h-7 gap-1 pr-1">
            {invite.email} (not signed in yet)
            <button
              type="button"
              className="rounded-full p-0.5 hover:bg-accent"
              aria-label={`Cancel the invite of ${invite.email}`}
              onClick={() =>
                void attempt(() =>
                  cancelAuctionOwnerInvite(
                    tournamentId,
                    invite.invite_id,
                    team.id,
                  ),
                ).then((done) => {
                  if (done) onChanged();
                })
              }
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Chip>
        </li>
      ))}
    </ul>
  );
}
