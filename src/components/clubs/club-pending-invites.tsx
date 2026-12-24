"use client";

import { useRouter } from "next/navigation";
import { PendingInvite } from "~/components/invitations/pending-invite";
import { revokeClubInvite } from "~/app/clubs/actions";
import { useAuth } from "~/lib/auth";
import { clubInviteMessage } from "~/lib/invite-message";

export interface PendingClubInvite {
  id: string;
  email: string;
  created_at: string | null;
}

/** A club's invites still waiting for a first sign-in (admins only). */
export function ClubPendingInvites({
  invites,
  club,
}: {
  invites: PendingClubInvite[];
  club: { id: string; name: string };
}) {
  const { user } = useAuth();
  const router = useRouter();
  const inviter =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : undefined;
  if (invites.length === 0) return null;
  return (
    <section aria-labelledby="club-pending-invites" className="space-y-2">
      <h3
        id="club-pending-invites"
        className="px-1 text-base font-semibold text-foreground"
      >
        Invited, not signed in yet
      </h3>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {invites.map((invite) => (
          <PendingInvite
            key={invite.id}
            invite={invite}
            message={clubInviteMessage(inviter, invite.email, club)}
            withdraw={() => revokeClubInvite(club.id, invite.id)}
            onWithdrawn={() => router.refresh()}
          />
        ))}
      </ul>
    </section>
  );
}
