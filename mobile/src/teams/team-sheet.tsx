import type { ReactNode } from "react";
import { answerShown } from "@/claims/answer";
import type { SquadPlayer, TeamPage } from "@/data/team";
import { reportShown, type ReportStep } from "@/reports/report-view";
import { Sheet } from "@/ui/sheet";
import type { TeamViewerInfo } from "~/app/teams/team-viewer";
import type { ClaimToAnswer } from "~/lib/claims/types";
import { formatPlayerRole } from "~/lib/cricket";
import { leaveNote } from "~/lib/team-way-out";
import { useAddPlayers } from "./add-players";
import { DeleteTeam } from "./delete-team";
import { FindKeeper, MergePlayers, type Person } from "./merge-player";
import { ClaimProfile, CorrectName, DropPlayer, nameOf, PlayerMenu } from "./player-views";
import { SquadPicture } from "./squad-picture";
import { LeaveClub, LeaveTeam, MoveClub, TeamMenu } from "./team-menu";

/** What a team's sheet shows. */
export type TeamView =
  | { at: "menu" | "picture" | "add" | "club" | "leave-club" | "leave" | "delete" }
  | { at: "player" | "name" | "drop-player" | "claim"; player: SquadPlayer }
  /** The first is asked about, the others after it. */
  | { at: "answer"; claims: ClaimToAnswer[] }
  /** `to`: who it may be. `onApart`: they are two people after all. */
  | { at: "merge"; from: Person; to?: Person; onApart?: () => void }
  | ReportStep;

export interface ViewProps {
  d: TeamPage;
  viewer: TeamViewerInfo;
  onView: (view: TeamView) => void;
  onClose: () => void;
}

interface Shown { title: string; note?: string | null; tall?: boolean; body: ReactNode; footer?: ReactNode }

function shownOf(view: TeamView, p: ViewProps, add: Pick<Shown, "body" | "footer">): Shown {
  const { team } = p.d;
  switch (view.at) {
    case "menu": return { title: team.name, body: <TeamMenu {...p} /> };
    case "picture": return { title: "Squad as a picture", note: team.name, body: <SquadPicture {...p} /> };
    case "add": return { title: "Add players", tall: true, ...add };
    case "club": return { title: "Which club?", body: <MoveClub {...p} /> };
    case "leave-club": return { title: `Take ${team.name} out of ${team.club?.name ?? "its club"}?`, note: "Its squad and matches stay as they are. It is no longer among the club's teams, until one of its admins adds it again.", body: <LeaveClub {...p} /> };
    case "leave": return { title: `Leave ${team.name}?`, note: leaveNote(p.viewer), body: <LeaveTeam {...p} /> };
    case "delete": return { title: "Delete the team", note: team.name, body: <DeleteTeam {...p} /> };
    case "player": return { title: nameOf(view.player), note: formatPlayerRole(view.player.role_in_team), body: <PlayerMenu {...p} player={view.player} /> };
    case "name": return { title: "Correct the name", note: nameOf(view.player), body: <CorrectName {...p} player={view.player} /> };
    case "drop-player": return { title: `Remove ${nameOf(view.player)} from the squad?`, note: "Their past matches stay.", body: <DropPlayer {...p} player={view.player} /> };
    case "claim": return { title: `Invite ${nameOf(view.player)}`, note: "Once they sign in with Google by this email, the profile and every match it has played become theirs.", body: <ClaimProfile {...p} player={view.player} /> };
    case "report": case "block": return reportShown(view, { kind: "team", id: team.id, onView: p.onView, onClose: p.onClose });
    case "answer": return answerShown(view.claims, (left) => (left.length ? p.onView({ at: "answer", claims: left }) : p.onClose()));
    case "merge": return view.to
      ? { title: `Are ${view.from.name} and ${view.to.name} one person?`, body: <MergePlayers {...p} from={view.from} to={view.to} onApart={view.onApart} /> }
      : { title: `Who is ${view.from.name}?`, note: "Find the profile that stays.", tall: true, body: <FindKeeper {...p} from={view.from} /> };
  }
}

/** All that opens over a team's page: one sheet, as a phone will not open a second while the first closes. */
export function TeamSheet({ open, view, ...p }: ViewProps & { open: boolean; view: TeamView }) {
  const add = useAddPlayers(p.d, open && view.at === "add");
  const { title, note, tall, body, footer } = shownOf(view, p, add);
  return <Sheet open={open} onClose={p.onClose} title={title} note={note} tall={tall} footer={footer}>{body}</Sheet>;
}
