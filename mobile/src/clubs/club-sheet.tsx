import type { ReactNode } from "react";
import type { ClubPage, ClubSeason, Honour } from "@/data/club";
import { TABLE } from "@/leaders/rankings";
import { useAsked } from "@/links/use-asked";
import { reportShown, type ReportStep } from "@/reports/report-view";
import { Sheet } from "@/ui/sheet";
import type { MemberRow } from "~/app/clubs/[id]/club-view";
import type { ClubViewerInfo } from "~/app/clubs/club-viewer";
import { parseStatsTab, type StatsTab } from "~/lib/club-stats-export";
import { cardDate } from "~/lib/dates";
import { AddTeam } from "./add-team";
import { roleWord } from "./club";
import { ClubMenu, LeaveClub, StatsFiles } from "./club-menu";
import { AddHonour, DropHonour } from "./honour-views";
import { DropMember, FindMember, Invitation, Invite, MemberMenu, type Invited } from "./member-views";
import { DropSeason, NewSeason, SeasonMenu, Seasons } from "./season-views";

/** What a club's sheet shows. */
export type ClubView =
  | { at: "menu" | "invite" | "find" | "add-team" | "add-honour" | "seasons" | "new-season" | "leave" }
  /** All of its figures, or one table. */
  | { at: "files"; table?: StatsTab }
  | { at: "season" | "drop-season"; season: ClubSeason }
  | { at: "member" | "drop-member"; member: MemberRow }
  | { at: "invitation"; invite: Invited }
  | { at: "drop-honour"; honour: Honour }
  | ReportStep;

export interface ViewProps {
  d: ClubPage;
  viewer: ClubViewerInfo | null;
  onView: (view: ClubView) => void;
  onClose: () => void;
}

interface Shown { title: string; note?: string | null; tall?: boolean; body: ReactNode }

function shownOf(view: ClubView, p: ViewProps): Shown {
  const { club } = p.d;
  switch (view.at) {
    case "menu": return { title: club.name, body: <ClubMenu {...p} /> };
    case "files": return { title: `${view.table ? TABLE[view.table] : "All statistics"} as a file`, body: <StatsFiles {...p} table={view.table} /> };
    case "report": case "block": return reportShown(view, { kind: "club", id: club.id, onView: p.onView, onClose: p.onClose });
    case "leave": return { title: `Leave ${club.name}?`, note: club.is_public === false ? "To come back you need a new invitation." : "You can join again at any time.", body: <LeaveClub {...p} /> };
    case "invite": return { title: "Invite members", body: <Invite {...p} /> };
    case "invitation": return { title: view.invite.email, note: `${view.invite.created_at ? `Invited ${cardDate(view.invite.created_at)}, not` : "Not"} signed in yet`, body: <Invitation {...p} invite={view.invite} /> };
    case "find": return { title: "Members", tall: true, body: <FindMember {...p} /> };
    case "member": return { title: view.member.user?.full_name ?? "Member", note: roleWord(view.member.role) ?? "Member", body: <MemberMenu {...p} member={view.member} /> };
    case "drop-member": return { title: `Remove ${view.member.user?.full_name ?? "them"} from the club?`, note: "Their matches and statistics stay. They can be invited again.", body: <DropMember {...p} member={view.member} /> };
    case "add-team": return { title: "Add a team", tall: true, body: <AddTeam {...p} /> };
    case "seasons": return { title: "Seasons", note: "Matches and tournaments can be shown by season.", body: <Seasons {...p} /> };
    case "new-season": return { title: "New season", body: <NewSeason {...p} /> };
    case "season": return { title: view.season.name, body: <SeasonMenu {...p} season={view.season} /> };
    case "drop-season": return { title: `Delete the season ${view.season.name}?`, note: "Its matches and their records stay.", body: <DropSeason {...p} season={view.season} /> };
    case "add-honour": return { title: "Add an honour", tall: true, body: <AddHonour {...p} /> };
    case "drop-honour": return { title: `Take ${view.honour.player?.full_name ?? "this"} out of the honours?`, note: "Their records stay, only this entry goes.", body: <DropHonour {...p} honour={view.honour} /> };
  }
}

/** All that opens over a club's page: one sheet, as a phone will not open a second while the first closes. */
export function ClubSheet({ open, view, ...p }: ViewProps & { open: boolean; view: ClubView }) {
  const { title, note, tall, body } = shownOf(view, p);
  // By a link to its report. As in the menu: without a match there is none.
  useAsked("files", (table) => { if (p.d.live.length + p.d.last.length > 0) p.onView({ at: "files", table: parseStatsTab(table) ?? undefined }); });
  return <Sheet open={open} onClose={p.onClose} title={title} note={note} tall={tall}>{body}</Sheet>;
}
