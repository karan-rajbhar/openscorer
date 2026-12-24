"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Button } from "~/components/ds/button";
import { useAuth } from "~/lib/auth";
import type { NamedPlayer, NamedTeam } from "~/lib/claims/types";
import { signInHref } from "~/lib/sign-in";
import { setUrlParam } from "~/lib/url-state";
import { IsThisYouDialog, MyClaimStands } from "./is-this-you";
import { ClaimCard, QuietCard } from "./pieces";
import { SendLinkDialog } from "./send-link";
import { useMyClaims } from "./under-way";

/*
 * On the page of a player without an account, under their figures: their
 * link for whoever runs a team of theirs, and "Is this you?" for everybody.
 */

export function TheirLink({
  player,
  team,
}: {
  player: NamedPlayer;
  /** The one the reader runs. */
  team: NamedTeam;
}) {
  const [open, setOpen] = useState(false);
  return (
    <QuietCard title={`${player.name} is not on OpenScorer yet`}>
      <Button variant="soft" onClick={() => setOpen(true)}>
        <Send aria-hidden="true" />
        Send their link
      </Button>
      {open && (
        <SendLinkDialog
          team={team}
          player={player}
          onClose={() => setOpen(false)}
        />
      )}
    </QuietCard>
  );
}

export function IsThisYou({
  player,
  askNow = false,
}: {
  player: NamedPlayer;
  /** Back from signing in to say it (`?me=1`). */
  askNow?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [claim] = useMyClaims(user?.id, false, player.id);
  const [open, setOpen] = useState(askNow);

  if (user && claim && !open) {
    return (
      <ClaimCard claim={claim}>
        <MyClaimStands uid={user.id} claim={claim} />
      </ClaimCard>
    );
  }
  return (
    <QuietCard title="Is this you?">
      <Button
        variant="soft"
        onClick={() => {
          if (user) setOpen(true);
          else router.push(signInHref(`/players/${player.id}?me=1`));
        }}
      >
        That&apos;s me
      </Button>
      {user && open && (
        <IsThisYouDialog
          uid={user.id}
          player={player}
          onTheirPage
          onClose={() => {
            setOpen(false);
            // Not asked once more when the page is loaded again.
            setUrlParam("me", "", "");
          }}
        />
      )}
    </QuietCard>
  );
}
