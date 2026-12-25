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
import { InviteShare } from "~/components/invite-share";
import { useConfirm } from "~/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { formatAmount, playersText } from "~/lib/auction/format";
import { MAX_OWNERS, OWNERS_FULL } from "~/lib/auction/rules";
import { askedFor, goneSaid } from "~/lib/auction/setup-words";
import type { PendingOwner } from "~/lib/auction/store";
import type { AuctionSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionOwner, AuctionTeam } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { ownerInviteMessage } from "~/lib/invite-message";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { typedEmail } from "~/lib/typed-email";
import { attempt } from "./attempt";

/**
 * The teams taking part and, where owners bid from their own phones, who
 * may bid for each. Owners are named by email and sign in with Google;
 * someone not on OpenScorer yet gets a sign-in message to pass on.
 */

function ChooseTeamsDialog({
  tournamentId,
  teams,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  /** Those in the auction now: another organiser changes them too. */
  teams: AuctionTeam[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const inAuction = teams.map((team) => team.id).join();
  /** The tournament's teams, and the auction's as they were asked for. */
  const [read, setRead] = useState<{
    choices: Array<{ id: string; name: string; short_name: string | null }>;
    inAuction: string;
  } | null>(null);
  const choices = read?.choices ?? null;
  const upToDate = read?.inAuction === inAuction;
  /** The try whose answer was a failure; a new try clears it. */
  const [failedTry, setFailedTry] = useState<number | null>(null);
  const [attemptNo, setAttemptNo] = useState(0);
  /** What was ticked and unticked here; all else is as the auction has it. */
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const failed = failedTry === attemptNo;
  const makeTeam = useTournamentTeam();
  // Of the tournament's teams only: with one that has left it the server
  // takes none of them.
  const ticked = (choices ?? [])
    .map((team) => team.id)
    .filter((id) => tapped[id] ?? teams.some((team) => team.id === id));
  const gone =
    upToDate &&
    goneSaid(
      teams
        .filter((team) => !choices?.some((choice) => choice.id === team.id))
        .map((team) => team.name),
    );

  /** Makes a team, in the tournament and ticked here: what failed, or null. */
  const create = async (name: string, shortName: string) => {
    const same = choices?.find(
      (t) => t.name.toLowerCase() === name.toLowerCase(),
    );
    if (same) return `${same.name} is already in this tournament.`;
    const { team, error } = await makeTeam(tournamentId, name, shortName);
    if (!team) return error;
    setRead((was) => was && { ...was, choices: [...was.choices, team] });
    setTapped((was) => ({ ...was, [team.id]: true }));
    setCreating(false);
    return null;
  };

  useEffect(() => {
    let live = true;
    getAuctionTeamChoices(tournamentId)
      .then((result) => {
        if (!live) return;
        setFailedTry(result.error === null ? null : attemptNo);
        if (result.error === null) setRead({ choices: result.data, inAuction });
      })
      .catch(() => {
        if (live) setFailedTry(attemptNo);
      });
    return () => {
      live = false;
    };
    // Again when another organiser changes the auction's teams: one of them
    // may be new in the tournament too, and has not left it.
  }, [tournamentId, attemptNo, inAuction]);
  const load = () => setAttemptNo((n) => n + 1);

  const save = async () => {
    setBusy(true);
    try {
      const result = await setAuctionTeams(tournamentId, ticked);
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
                checked={ticked.includes(team.id)}
                onChange={(e) =>
                  setTapped({ ...tapped, [team.id]: e.target.checked })
                }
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
            {gone && <p className="text-sm text-destructive">{gone}</p>}
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void save()}
                loading={busy}
                disabled={!upToDate}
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
  full,
  onOpenChange,
  onInvited,
}: {
  tournament: { id: string; name: string };
  team: AuctionTeam;
  /** Only who was asked already can be asked again, for their message. */
  full: boolean;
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
    const address = typedEmail(email);
    if (!address) return setError("This is not a whole email address");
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
            address,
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
            noValidate
            className="space-y-4 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              void invite();
            }}
          >
            <Field
              label="Email"
              error={error ?? undefined}
              hint={full ? OWNERS_FULL : undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  type="email"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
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
  // failed read shows none, and the owners already in still show. Read
  // again as an owner comes in: it may be one of them.
  const owners = auction.teams
    .flatMap((team) => team.owners.map((owner) => owner.id))
    .join();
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
  }, [ownersOn, tournament.id, pendingRound, owners]);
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
                // Short enough to stay whole beside the button, on two lines
                // on a small phone; the exact purse is on the board and the
                // auctioneer's screen.
                subtitle={
                  <span className="block whitespace-normal">
                    {`${playersText(standing.count)} · ${formatAmount(standing.left, auction.rules, { compact: true })} left`}
                  </span>
                }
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
                  waiting={askedFor(pending, team.id)}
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
          teams={auction.teams}
          open
          onOpenChange={setChoosing}
        />
      )}
      {adding && (
        <AddOwnerDialog
          tournament={tournament}
          team={adding}
          full={
            (auction.teams.find((t) => t.id === adding.id)?.owners.length ??
              0) +
              askedFor(pending, adding.id).length >=
            MAX_OWNERS
          }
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
  waiting,
  onChanged,
}: {
  tournamentId: string;
  team: AuctionTeam;
  waiting: ReturnType<typeof askedFor>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();

  const remove = async ({ id, name }: AuctionOwner) => {
    const sure = await ask({
      title: `Remove ${name ?? "this owner"}?`,
      description: `They can no longer bid for ${team.name}. The players it has stay.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!sure) return;
    setBusy(id);
    await attempt(() => removeAuctionOwner(tournamentId, team.id, id));
    setBusy(null);
  };
  const takeBack = async ({ email, ids }: (typeof waiting)[number]) => {
    setBusy(email);
    const done = await attempt(async () => {
      const answers = await Promise.all(
        ids.map((id) => cancelAuctionOwnerInvite(tournamentId, id, team.id)),
      );
      return answers.find((a) => a.error !== null) ?? answers[0]!;
    });
    setBusy(null);
    if (done) onChanged();
  };

  // Under the team's name, in line with it. An owner is a row of their
  // own: an email is far too long for a chip, and removing one is a full
  // button, not a cross inside a label.
  const row = "min-h-11 py-1 pl-15 pr-2";
  // "Add owner" beside the name says there is none yet.
  if (team.owners.length + waiting.length === 0) return null;
  return (
    <>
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
                  loading={busy === owner.id}
                  aria-label={`Remove ${owner.name ?? "this owner"} from ${team.name}`}
                  onClick={() => void remove(owner)}
                >
                  <X aria-hidden="true" />
                </Button>
              }
            />
          </li>
        ))}
        {waiting.map((invite) => (
          <li key={invite.email}>
            <ListRow
              className={row}
              leading={<Avatar name={invite.email} size="xs" />}
              title={invite.email}
              subtitle="Not signed in yet"
              trailing={
                <Button
                  variant="ghost"
                  size="icon"
                  loading={busy === invite.email}
                  aria-label={`Cancel the invite of ${invite.email}`}
                  onClick={() => void takeBack(invite)}
                >
                  <X aria-hidden="true" />
                </Button>
              }
            />
          </li>
        ))}
      </ul>
      {confirmDialog}
    </>
  );
}
