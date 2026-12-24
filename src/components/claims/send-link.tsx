"use client";

import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { makePlayerLink } from "~/app/players/claims";
import { Button } from "~/components/ds/button";
import { InviteShare } from "~/components/invite-share";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useAuth } from "~/lib/auth";
import type { NamedTeam } from "~/lib/claims/types";
import { groupText } from "~/lib/claims/words";
import { shortDate } from "~/lib/dates";
import { shareText } from "~/lib/share-match";
import { Busy, Fault } from "./pieces";
import { dataOf } from "./under-way";

/** To whomever they pick; where nothing can be picked from, it is copied. */
export async function send(text: string): Promise<void> {
  if ((await shareText(text)) === "copied") toast.success("Message copied");
}

/** Time to choose another chat, or to send it a second time. */
const AGAIN_MS = 10 * 60 * 1000;

/** A player's own link: made when this opens, and theirs to send. */
export function SendLinkDialog({
  team,
  player,
  onClose,
}: {
  team: NamedTeam;
  player: { id: string; name: string };
  onClose: () => void;
}) {
  const { user } = useAuth();
  const id = useId();
  const link = useQuery({
    queryKey: ["player-link", user?.id ?? "", player.id],
    queryFn: () => dataOf(makePlayerLink(team.id, player.id)),
    // Opened again soon it is the same: a new one ends the one just sent.
    staleTime: AGAIN_MS,
    gcTime: AGAIN_MS,
    retry: false,
    networkMode: "always",
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send this to {player.name}</DialogTitle>
          <DialogDescription>
            Whoever opens it and signs in is {player.name}.
          </DialogDescription>
        </DialogHeader>
        {link.isFetching ? (
          // Not the last one meanwhile: it stops working as this is made.
          <Busy>Making the link</Busy>
        ) : link.error ? (
          <div className="space-y-3">
            <Fault>{link.error.message}</Fault>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void link.refetch()}>
                Try again
              </Button>
              {/* Goes whatever the reason: they say themselves who they are. */}
              <SendToGroup team={team} />
            </div>
          </div>
        ) : (
          link.data && (
            <>
              {link.data.note && (
                <p className="text-sm text-foreground">{link.data.note}</p>
              )}
              <InviteShare
                id={id}
                label="Message"
                text={link.data.text}
                hint={`Works once, until ${shortDate(link.data.until)}. A link sent before no longer works.`}
                className="border-t-0 pt-0"
              />
            </>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

/** One link for the whole team's group: the squad, with "Which one are you?". */
export function SendToGroup({ team }: { team: NamedTeam }) {
  return (
    <Button
      variant="soft"
      onClick={() => void send(groupText(team, window.location.origin))}
    >
      <Send aria-hidden="true" />
      Send the link to your group
    </Button>
  );
}
