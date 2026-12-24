import { CalendarPlus, CalendarRange, FileText, Handshake, LogOut, Pencil, Plus, Share2, Table2, Trophy, UserPlus, UsersRound, Video, type LucideIcon } from "lucide-react-native";
import { Share } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { useAct } from "@/data/use-act";
import { addToCalendar, CALENDAR_FOLLOWS } from "@/links/calendar";
import { openSitePage } from "@/links/site-page";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { leaveClub } from "~/app/clubs/actions";
import { clubLinkText } from "./club";
import type { ViewProps } from "./club-sheet";

/** What "⋯" holds: for everybody, for who runs the club, and the way out. */
export function ClubMenu({ d: { club, seasons, matches, live, last }, viewer, onView, onClose }: ViewProps) {
  const then = (next: () => unknown) => () => { onClose(); void next(); };
  // What an iPhone shows over the app stands on this sheet, and would go with it: the sheet closes after.
  const over = (work: () => Promise<unknown>) => () => void work().then(onClose, onClose);
  const row = (icon: LucideIcon, title: string, onPress: () => void, note?: string | null) => <Row key={title} icon={icon} title={title} note={note} onPress={onPress} />;
  // Neither the browser over the app nor a calendar is signed in: a private club is not shown to them.
  const open = club.is_public !== false;
  return (
    <>
      {viewer?.isAdmin ? (
        <List>
          {row(Plus, "New match", then(() => go(`/matches/create?clubId=${club.id}`)))}
          {row(Trophy, "New tournament", then(() => go(`/tournaments/create?clubId=${club.id}`)))}
          {row(UsersRound, "Add a team", () => onView({ at: "add-team" }))}
          {row(UserPlus, "Invite members", () => onView({ at: "invite" }))}
        </List>
      ) : null}
      {viewer?.isAdmin ? (
        <List>
          {row(Pencil, "Edit the club", then(() => go(`/clubs/edit?id=${club.id}`)))}
          {row(CalendarRange, "Seasons", () => onView({ at: "seasons" }), seasons.find((s) => s.is_current)?.name)}
          {row(Video, "Live stream settings", over(() => openSitePage(`${SITE_URL}/clubs/${club.id}`)), "On the website")}
          {row(Handshake, "Sponsors", then(() => go(`/sponsors/club/${club.id}`)))}
        </List>
      ) : null}
      <List>
        {row(Share2, "Share the club", over(() => Share.share({ message: clubLinkText(club, SITE_URL) })))}
        {CALENDAR_FOLLOWS && open && matches > 0 ? row(CalendarPlus, "Add to my calendar", then(() => addToCalendar("club", club.id)), "Its matches, kept up to date") : null}
        {open && live.length + last.length > 0 ? row(FileText, "All statistics as a file", () => onView({ at: "files" })) : null}
        {/* Its owner cannot leave it (`leaveClub`). */}
        {viewer?.isMember && !viewer.isOwner ? <Row icon={LogOut} danger title="Leave the club" onPress={() => onView({ at: "leave" })} /> : null}
      </List>
    </>
  );
}

export function StatsFiles({ d: { club }, onClose }: ViewProps) {
  const open = (file: string) => () => void openSitePage(`${SITE_URL}/clubs/${club.id}/${file}`).then(onClose);
  return (
    <List>
      <Row icon={FileText} title="To print or send" note="PDF, with every table" onPress={open("stats-report")} />
      <Row icon={Table2} title="For a spreadsheet" note="CSV" onPress={open("stats.csv")} />
    </List>
  );
}

export function LeaveClub({ d: { club }, onClose }: ViewProps) {
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="leave-club" wide look="danger" label="Leave the club" busy={busy} onPress={() => void act(() => leaveClub(club.id), `You left ${club.name}`).then((left) => left && onClose())} />
      <Button wide look="ghost" label="Stay" onPress={onClose} />
    </>
  );
}
