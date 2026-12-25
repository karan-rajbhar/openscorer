"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { completeTournament } from "~/app/tournaments/actions";
import { Button } from "~/components/ui/button";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

/**
 * For the organiser of a tournament that is over but was never closed (T12):
 * its `words` say so, and it is closed in one tap.
 */
export function TournamentEndedNotice({
  tournamentId,
  words,
  label,
  children,
}: {
  tournamentId: string;
  words: string;
  /** On the button that closes it. */
  label: string;
  /** What can come instead. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const close = () =>
    startTransition(async () => {
      try {
        const res = await completeTournament(tournamentId);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        router.refresh();
      } catch {
        toast.error(NETWORK_ERROR_MESSAGE);
      }
    });
  return (
    <div
      role="status"
      // The choices stand beside the words, or under them where both have no room.
      className="mt-4 flex flex-col gap-3 rounded-xl bg-muted/60 p-4 text-sm sm:flex-row sm:flex-wrap sm:items-center lg:py-2"
    >
      <p className="text-foreground sm:grow sm:basis-64">{words}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {children}
        <Button
          type="button"
          onClick={close}
          disabled={pending}
          // Beside another choice it looks like that one.
          variant={children ? "outline" : "default"}
          size={children ? "sm" : "default"}
          className="lg:h-9"
        >
          {pending ? "Closing…" : label}
        </Button>
      </div>
    </div>
  );
}
