"use client";

import { useState, type ReactNode } from "react";
import { LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removePlayerFromTeam } from "~/app/teams/actions";
import { ActionsSheet } from "~/components/ds/actions-sheet";
import { Button } from "~/components/ds/button";
import { ReportButton } from "~/components/reports/report-dialog";
import { DeleteTeamDialog } from "~/components/teams/delete-team-dialog";
import { useConfirm } from "~/components/ui/confirm-dialog";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { leaveNote } from "~/lib/team-way-out";

export interface TeamActionsProps {
  team: { id: string; name: string; club_id: string | null };
  /** Who is signed in and in the squad: only they can leave it. */
  playerId?: string;
  manages: boolean;
  /** `mayDeleteTeam` (`~/lib/firebase/who-may`). */
  owns: boolean;
}

const danger =
  "text-destructive hover:bg-destructive/10 hover:text-destructive";

/** The ⋯ of a team's page: what the page puts there, Report, and the ways out. */
export function TeamActions({
  team,
  playerId,
  manages,
  owns,
  label,
  children,
}: TeamActionsProps & { label?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [ask, confirmDialog] = useConfirm();

  const leave = async (uid: string) => {
    const sure = await ask({
      title: `Leave ${team.name}?`,
      description: leaveNote({ manages, owns }),
      cancelLabel: "Stay",
      confirmLabel: "Leave the team",
      destructive: true,
    });
    if (!sure) return;
    setBusy(true);
    const { error } = await removePlayerFromTeam(team.id, uid).catch(() => ({
      error: NETWORK_ERROR_MESSAGE,
    }));
    setBusy(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(`You left ${team.name}`);
    setOpen(false);
  };

  return (
    <ActionsSheet title={team.name} label={label} open={open} onOpenChange={setOpen}>
      {children}
      <ReportButton kind="team" id={team.id} />
      {playerId && (
        <Button
          variant="outline"
          className={danger}
          loading={busy}
          onClick={() => void leave(playerId)}
        >
          {!busy && <LogOut aria-hidden="true" />}
          Leave the team
        </Button>
      )}
      {owns && (
        <Button
          variant="outline"
          className={danger}
          onClick={() => setDeleting(true)}
        >
          <Trash2 aria-hidden="true" />
          Delete the team
        </Button>
      )}
      {confirmDialog}
      {deleting && (
        <DeleteTeamDialog team={team} onClose={() => setDeleting(false)} />
      )}
    </ActionsSheet>
  );
}
