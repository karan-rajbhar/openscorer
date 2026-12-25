import { CalendarPlus, Flag, Image as ImageIcon, ListOrdered, LogOut, Pencil, Share2, Shield, Trash2, UserPlus, type LucideIcon } from "lucide-react-native";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { useAct } from "@/data/use-act";
import { addToCalendar, CALENDAR_FOLLOWS } from "@/links/calendar";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { setTeamClub } from "~/app/clubs/club-teams";
import { removePlayerFromTeam } from "~/app/teams/actions";
import { useAuth } from "~/lib/auth";
import { useUserManagedClubsQuery } from "~/lib/hooks/useMatchQueries";
import { reportTitle } from "~/lib/reports/words";
import { squadText, teamLinkText } from "./team";
import type { ViewProps } from "./team-sheet";

/** The clubs this person runs. */
function useMyClubs(on = true) {
  const { user } = useAuth();
  return useUserManagedClubsQuery(on ? user?.id : null).data ?? [];
}

/** What "⋯" holds: for who runs the team, for everybody, and the way out. */
export function TeamMenu({ d: { team, squad }, viewer, onView, onClose }: ViewProps) {
  const uid = useAuth().user?.id;
  const clubs = useMyClubs(viewer.manages);
  const then = (next: () => unknown) => () => { onClose(); void next(); };
  // An iPhone's share sheet stands on this one, and would go with it: this one closes after.
  const share = (message: string) => () => void Share.share({ message }).then(onClose, onClose);
  const row = (icon: LucideIcon, title: string, onPress: () => void, note?: string | null) => <Row key={title} icon={icon} title={title} note={note} onPress={onPress} />;
  const others = clubs.filter((c) => c.id !== team.club?.id);
  return (
    <>
      {viewer.manages ? (
        <List>
          {row(UserPlus, "Add players", () => onView({ at: "add" }))}
          {row(Pencil, "Edit the team", then(() => go(`/teams/edit?id=${team.id}`)))}
          {others.length ? row(Shield, team.club ? "Move to another club" : "Put it in a club", () => onView({ at: "club" }), team.club?.name)
            : team.club ? row(LogOut, "Take it out of the club", () => onView({ at: "leave-club" }), team.club.name) : null}
        </List>
      ) : null}
      <List>
        {row(Share2, "Share the team", share(teamLinkText(team, SITE_URL)))}
        {squad.length ? row(ListOrdered, "Send the squad", share(squadText(team, squad, SITE_URL)), "The names as a message") : null}
        {squad.length ? row(ImageIcon, "Squad as a picture", () => onView({ at: "picture" }), "For your group") : null}
        {CALENDAR_FOLLOWS ? row(CalendarPlus, "Add to my calendar", then(() => addToCalendar("team", team.id)), "Its matches, kept up to date") : null}
        {row(Flag, reportTitle("team"), () => onView({ at: "report" }))}
        {squad.some((p) => p.user_id === uid) ? <Row icon={LogOut} danger title="Leave the team" onPress={() => onView({ at: "leave" })} /> : null}
        {viewer.owns ? <Row icon={Trash2} danger title="Delete the team" onPress={() => onView({ at: "delete" })} /> : null}
      </List>
    </>
  );
}

export function MoveClub({ d: { team }, onView, onClose }: ViewProps) {
  const clubs = useMyClubs();
  const { act, busy } = useAct();
  return (
    <>
      <List>
        {clubs.map((c) => (
          <Row
            key={c.id} title={c.name} lead={<Crest name={c.name} short={c.short_name} size={36} />}
            note={c.id === team.club?.id ? "It is in this one now" : null} end={<View />} disabled={busy || c.id === team.club?.id}
            onPress={() => void act(() => setTeamClub(team.id, c.id), `${team.name} is in ${c.name}`).then((done) => done && onClose())}
          />
        ))}
      </List>
      {team.club ? <List><Row icon={LogOut} danger title={`Take it out of ${team.club.name}`} disabled={busy} onPress={() => onView({ at: "leave-club" })} /></List> : null}
    </>
  );
}

export function LeaveClub({ d: { team }, onClose }: ViewProps) {
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="leave-club" wide look="danger" label="Take it out" busy={busy} onPress={() => void act(() => setTeamClub(team.id, null), `${team.name} is in no club now`).then((done) => done && onClose())} />
      <Button wide look="ghost" label="Keep it there" onPress={onClose} />
    </>
  );
}

/** Oneself, out of the squad. */
export function LeaveTeam({ d: { team }, onClose }: ViewProps) {
  const uid = useAuth().user?.id ?? "";
  const { act, busy } = useAct();
  return (
    <>
      <Button testID="leave-team" wide look="danger" label="Leave the team" busy={busy} onPress={() => void act(() => removePlayerFromTeam(team.id, uid), `You left ${team.name}`).then((left) => left && onClose())} />
      <Button wide look="ghost" label="Stay" onPress={onClose} />
    </>
  );
}
