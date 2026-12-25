"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { previewDeleteTeam } from "~/app/teams/actions";
import { Button } from "~/components/ds/button";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { LoadingScreen, Skeleton } from "~/components/ui/skeleton";
import { deleteTeamHere } from "~/lib/delete-team";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { afterTeamDeleteHref, deleteTeamNote } from "~/lib/team-way-out";

/** The team, for good. First what needs it: only when nothing does, whoever runs it is asked. */
export function DeleteTeamDialog({
  team,
  onClose,
}: {
  team: { id: string; name: string; club_id: string | null };
  onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const asked = useQuery({
    queryKey: ["team-stays", team.id],
    queryFn: async () => {
      const answer = await previewDeleteTeam(team.id);
      if (answer.error) throw new Error(answer.error);
      return answer;
    },
    // Each time anew: they may have deleted its match since.
    gcTime: 0,
    retry: false,
    networkMode: "always",
  });

  const remove = () => {
    setError(null);
    // Busy until its club is there: the team's own page says by then that it is gone.
    startTransition(async () => {
      const answer = await deleteTeamHere(team.id).catch(() => ({
        error: NETWORK_ERROR_MESSAGE,
      }));
      if (answer.error) {
        setError(answer.error);
        return;
      }
      toast.success(`${team.name} is deleted`);
      router.replace(afterTeamDeleteHref(team.club_id));
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      {/* With the team's name in it, which may be one long word. */}
      <DialogContent className="wrap-anywhere sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete the team</DialogTitle>
          <DialogDescription>{team.name}</DialogDescription>
        </DialogHeader>
        {asked.data ? (
          <>
            <p className="text-sm text-foreground">
              {asked.data.stays ?? deleteTeamNote(team.name)}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={onClose}>
                {asked.data.stays ? "Close" : "Keep it"}
              </Button>
              {!asked.data.stays && (
                <Button variant="destructive" loading={pending} onClick={remove}>
                  Delete the team
                </Button>
              )}
            </DialogFooter>
          </>
        ) : asked.isFetching ? (
          <LoadingScreen>
            <Skeleton className="h-28 w-full" />
          </LoadingScreen>
        ) : (
          <CouldNotLoad
            what="its matches"
            onRetry={() => void asked.refetch()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
