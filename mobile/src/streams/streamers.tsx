import { useStreamers } from "@/data/streams";
import { InvitedStreamers } from "@/scoring/invited-scorers";
import { NamedPeople } from "@/scoring/named-people";
import { addMatchStreamer, inviteMatchStreamer, removeMatchStreamer } from "~/app/matches/streamers";
import { useAuth } from "~/lib/auth";
import { streamerInviteMessage } from "~/lib/invite-message";

export const STREAMERS = { title: "Run the graphics", note: "They choose what the stream shows, and cannot score" };

const SAYS = {
  nobody: "Nobody yet, besides the scorers.",
  already: "Runs the graphics already",
  loses: "They can no longer change what the stream shows.",
  added: (name: string) => `${name} can run the graphics now`,
  removed: (name: string) => `${name} no longer runs the graphics`,
  invited: (email: string) => `${email} can run the graphics once they have signed in`,
};

/** Who runs the graphics of a match's stream besides its scorers, and somebody more. */
export function Streamers({ matchId }: { matchId: string }) {
  const from = useAuth().user?.user_metadata.full_name;
  return (
    <NamedPeople
      id="streamer"
      who={useStreamers(matchId)}
      says={SAYS}
      add={(id) => addMatchStreamer(matchId, id)}
      remove={(id) => removeMatchStreamer(matchId, id)}
      invite={(email) => inviteMatchStreamer(email, matchId)}
      message={(email) => streamerInviteMessage(from, email, matchId)}
    >
      <InvitedStreamers matchId={matchId} from={from} />
    </NamedPeople>
  );
}
