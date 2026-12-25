"use client";

import { UserPlus } from "lucide-react";
import { NamedPeople } from "~/components/invitations/named-people";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  addTournamentScorer,
  getInvitedTournamentScorers,
  getTournamentScorers,
  inviteTournamentScorer,
  removeTournamentScorer,
  takeTournamentScorerInviteBack,
} from "~/app/tournaments/scorers";
import { tournamentScorerMessage } from "~/lib/invite-message";

const SCORERS = {
  list: getTournamentScorers,
  invited: getInvitedTournamentScorers,
  add: addTournamentScorer,
  remove: removeTournamentScorer,
  invite: inviteTournamentScorer,
  takeBack: takeTournamentScorerInviteBack,
};

/** "Scorers" button and dialog of a tournament's organisers: who scores all its matches. */
export function TournamentScorersDialog({
  tournament,
}: {
  tournament: { id: string; name: string };
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <UserPlus className="h-4 w-4 shrink-0" />
          Scorers
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scorers</DialogTitle>
          <DialogDescription>
            They can score every match of this tournament. They cannot change
            teams, times or the tournament.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <NamedPeople
            of={tournament.id}
            role="scorer"
            actions={SCORERS}
            can="can now score every match"
            loses="They can no longer score its matches, except those they made."
            message={(inviter, email) =>
              tournamentScorerMessage(inviter, email, tournament)
            }
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
