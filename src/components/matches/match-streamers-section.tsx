"use client";

import { NamedPeople } from "~/components/invitations/named-people";
import {
  getInvitedStreamers,
  takeStreamerInviteBack,
} from "~/app/invitations/actions";
import {
  addMatchStreamer,
  getMatchStreamers,
  inviteMatchStreamer,
  removeMatchStreamer,
} from "~/app/matches/streamers";
import { streamerInviteMessage } from "~/lib/invite-message";

const STREAMERS = {
  list: getMatchStreamers,
  invited: getInvitedStreamers,
  add: addMatchStreamer,
  remove: removeMatchStreamer,
  invite: inviteMatchStreamer,
  takeBack: takeStreamerInviteBack,
};

/**
 * Streamers section of the match scorers dialog: people who may run the
 * overlay graphics (control room, Stream Deck, stream channels) but not
 * score. Match admins name them.
 */
export function MatchStreamersSection({ matchId }: { matchId: string }) {
  return (
    <section
      aria-labelledby="match-streamers-heading"
      className="space-y-2"
    >
      <h3
        id="match-streamers-heading"
        className="text-sm font-medium text-foreground"
      >
        Streamers
      </h3>
      <p className="text-xs text-muted-foreground">
        Streamers run the overlay graphics and the Stream Deck, but cannot
        score.
      </p>
      <MatchStreamers matchId={matchId} />
    </section>
  );
}

/** Who they are, and somebody more: without a heading, for the stream's page. */
export function MatchStreamers({ matchId }: { matchId: string }) {
  return (
    <NamedPeople
      of={matchId}
      role="streamer"
      actions={STREAMERS}
      can="can now run the graphics"
      loses="They can no longer change what the stream shows."
      message={(inviter, email) =>
        streamerInviteMessage(inviter, email, matchId)
      }
    />
  );
}
