"use client";

import { Loader2, Plus, Users, X } from "lucide-react";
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
import { useTournamentTeam } from "~/components/teams/use-tournament-team";
import { Avatar, TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { EmptyState } from "~/components/ds/empty-state";
import { Checkbox, Field, Input } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { NewTeamForm } from "~/components/teams/new-team-form";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import { inviteLink, InviteShare } from "~/components/invite-share";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { formatAmount, playersText } from "~/lib/auction/format";
import type { PendingOwner } from "~/lib/auction/store";
import type { AuctionSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionTeam } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { attempt } from "./attempt";

/**
 * The teams taking part and, where owners bid from their own phones, who
 * may bid for each. Owners are named by email and sign in with Google;
 * someone not on OpenScorer yet gets a sign-in message to pass on.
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
    `${who} invited you to bid for ${team} in the ${tournament.name} auction on OpenScorer\n` +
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
    short_name: string | null;
  }> | null>(null);
  /** The try whose answer was a failure; a new try clears it. */
  const [failedTry, setFailedTry] = useState<number | null>(null);
  const [attemptNo, setAttemptNo] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(chosen));
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const failed = failedTry === attemptNo;
  const makeTeam = useTournamentTeam();

  /** Makes a team, in the tournament and ticked here: what failed, or null. */
  const create = async (name: string, shortName: string) => {
    const same = choices?.find(
      (t) => t.name.toLowerCase() === name.toLowerCase(),
    );
    if (same) return `${same.name} is already in this tournament.`;
    const { team, error } = await makeTeam(tournamentId, name, shortName);
    if (!team) return error;
    setChoices((list) => [...(list ?? []), team]);
    setPicked((ids) => new Set(ids).add(team.id));
    setCreating(false);
    return null;
  };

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
          <DialogTitle>
            {creating ? "New team" : "Teams in the auction"}
          </DialogTitle>
          <DialogDescription>
            {creating
              ? "It joins the tournament and the auction."
              : "Tick the teams that take part."}
          </DialogDescription>
        </DialogHeader>
        {creating && (
          <NewTeamForm
            initialName=""
            taken={choices?.map((t) => t.short_name)}
            onBack={() => setCreating(false)}
            onCreate={create}
          />
        )}
        <div
          hidden={creating} className="max-h-[50dvh] space-y-3 overflow-y-auto py-2">
          {failed ? (
            <CouldNotLoad what="the teams" onRetry={load} />
          ) : choices === null ? (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Loading the teams
            </p>
          ) : choices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No team is in this tournament yet.
            </p>
          ) : (
            choices.map((team) => (
              <Checkbox
                key={team.id}
                // A row to tap, not a 16 px box.
                className="min-h-11 items-center"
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
        {!creating && (
          <>
            <Button
              variant="soft"
              disabled={choices === null || busy}
              onClick={() => setCreating(true)}
            >
              <Plus aria-hidden="true" />
              New team
            </Button>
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
          </>
        )}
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
  /** Set once someone not on OpenScorer was invited: the message to send. */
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
          <DialogTitle className="text-balance wrap-break-word">
            Add an owner for {team.name}
          </DialogTitle>
          <DialogDescription>
            {message
              ? "They are not on OpenScorer yet. Send them this message: they become an owner when they sign in."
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

export function TeamsSection({
  tournament,
  auction,
  summary,
  onEditRules,
}: {
  tournament: { id: string; name: string };
  auction: AuctionDoc;
  summary: AuctionSummary;
  /** Opens the rules, where owners are let bid from their phones. */
  onEditRules?: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState<AuctionTeam | null>(null);
  const [pending, setPending] = useState<PendingOwner[]>([]);
  const ownersOn = auction.rules.owner_bidding;
  const editable = auction.status === "setup";
  // Rules change any time but with a player on the block (`saveRules`).
  const rulesOpen = auction.status !== "finished" && !summary.on_block;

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
        <EmptyState
          icon={Users}
          title="No teams yet"
          description="Choose from the tournament's teams, or make a new one."
          action={
            editable ? (
              <Button variant="outline" onClick={() => setChoosing(true)}>
                Choose teams
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ListCard columns="wide" role="list" aria-label="Teams in the auction">
          {summary.teams.map(({ team, standing }) => (
            <div key={team.id} role="listitem">
              <ListRow
                leading={
                  <TeamCrest
                    name={team.name}
                    shortName={team.short_name}
                    logoUrl={team.logo_url}
                    size="sm"
                  />
                }
                title={team.name}
                // Short enough to stay whole beside the button; the exact
                // purse is on the board and the auctioneer's screen.
                subtitle={`${playersText(standing.count)} · ${formatAmount(standing.left, auction.rules, { compact: true })} left`}
                trailing={
                  ownersOn && auction.status !== "finished" ? (
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => setAdding(team)}
                      aria-label={`Add owner for ${team.name}`}
                    >
                      Add owner
                    </Button>
                  ) : undefined
                }
              />
              {ownersOn && (
                <Owners
                  tournamentId={tournament.id}
                  team={team}
                  pending={pending.filter((p) => p.team_id === team.id)}
                  onChanged={loadPending}
                />
              )}
            </div>
          ))}
        </ListCard>
      )}
      {ownersOn ? (
        <p className="text-xs text-muted-foreground">
          Owners bid for their team from the auction&apos;s page, signed in with
          Google.
        </p>
      ) : (
        // Owners are named only where they bid: say how to get there, so
        // an organiser looking for "Add owner" is not left without it.
        auction.status !== "finished" && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">
              Owners can bid for their team from their own phones once the rules
              let them; then each team gets Add owner here.
              {rulesOpen
                ? ""
                : " Sell or pass the player on the block, then let owners bid in its rules."}
            </p>
            {rulesOpen && onEditRules && (
              <Button variant="outline" size="sm" onClick={onEditRules}>
                Let owners bid
              </Button>
            )}
          </div>
        )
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
  // Under the team's name, in line with it. An owner is a row of their
  // own: an email is far too long for a chip, and removing one is a full
  // button, not a cross inside a label.
  const row = "min-h-11 py-1 pl-15 pr-2";
  // "Add owner" beside the name says there is none yet.
  if (team.owners.length + pending.length === 0) return null;
  return (
    <ul aria-label={`Owners of ${team.name}`} className="pb-1.5">
      {team.owners.map((owner) => (
        <li key={owner.id}>
          <ListRow
            className={row}
            leading={<Avatar name={owner.name ?? "Owner"} size="xs" />}
            title={owner.name ?? "Owner"}
            subtitle="Owner"
            trailing={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${owner.name ?? "this owner"} from ${team.name}`}
                onClick={() =>
                  void attempt(() =>
                    removeAuctionOwner(tournamentId, team.id, owner.id),
                  )
                }
              >
                <X aria-hidden="true" />
              </Button>
            }
          />
        </li>
      ))}
      {pending.map((invite) => (
        <li key={invite.invite_id}>
          <ListRow
            className={row}
            leading={<Avatar name={invite.email} size="xs" />}
            title={invite.email}
            subtitle="Not signed in yet"
            trailing={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Cancel the invite of ${invite.email}`}
                onClick={() =>
                  void attempt(() =>
                    cancelAuctionOwnerInvite(
                      tournamentId,
                      invite.invite_id,
                      team.id,
                    ),
                  ).then((done) => {
                    if (done !== null) onChanged();
                  })
                }
              >
                <X aria-hidden="true" />
              </Button>
            }
          />
        </li>
      ))}
    </ul>
  );
}
