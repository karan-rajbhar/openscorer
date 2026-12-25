import { useTournamentScorers } from "@/data/tournament";
import { InvitedTournamentScorers } from "@/scoring/invited-scorers";
import { NamedPeople } from "@/scoring/named-people";
import { addTournamentScorer, inviteTournamentScorer, removeTournamentScorer } from "~/app/tournaments/scorers";
import { useAuth } from "~/lib/auth";
import { tournamentScorerMessage } from "~/lib/invite-message";

const SAYS = {
  nobody: "Nobody yet, besides the organisers.",
  already: "Scores this tournament already",
  loses: "They can no longer score its matches, except those they made.",
  added: (name: string) => `${name} can score every match now`,
  removed: (name: string) => `${name} no longer scores this tournament`,
  invited: (email: string) => `${email} can score every match once they have signed in`,
};

/** Who scores all matches of a tournament, those made later too, and somebody more. */
export function ScorersView({ tournament }: { tournament: { id: string; name: string } }) {
  const { id: of } = tournament;
  const from = useAuth().user?.user_metadata.full_name;
  return (
    <NamedPeople
      id="scorer"
      who={useTournamentScorers(of)}
      note="They can score every match of this tournament. They cannot change teams, times or the tournament."
      says={SAYS}
      add={(id) => addTournamentScorer(of, id)}
      remove={(id) => removeTournamentScorer(of, id)}
      invite={(email) => inviteTournamentScorer(email, of)}
      message={(email) => tournamentScorerMessage(from, email, tournament)}
    >
      <InvitedTournamentScorers tournament={tournament} from={from} />
    </NamedPeople>
  );
}
