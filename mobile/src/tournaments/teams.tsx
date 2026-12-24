import { Clock, Users, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { AuctionEntry } from "@/auction/entry";
import { toast } from "@/bridge/toast";
import type { Entry, TournamentPage } from "@/data/tournament";
import { Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Empty } from "@/ui/states";
import { useColors } from "@/ui/theme";
import { updateRegistrationStatus } from "~/app/tournaments/actions";
import { isTournamentOver } from "~/app/tournaments/rules";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { useAuth } from "~/lib/auth";
import { cardDate } from "~/lib/dates";
import { askedBy, squadOf, teamsIn, waitingIn } from "./page";
import { useSend } from "./send";
import type { SheetView } from "./sheet";

const nameOf = (e: Entry) => e.team?.name ?? "Team";

function TeamRow({ entry: e, note, end }: { entry: Entry; note: string; end?: ReactNode }) {
  return (
    <Row
      testID={`entry-${nameOf(e)}`} title={nameOf(e)} note={note} end={end}
      lead={<Crest name={nameOf(e)} short={e.team?.short_name} url={e.team?.logo_url} size={40} />} onPress={() => go(`/teams/${e.team_id}`)}
    />
  );
}

/** A team that asked for a place: the organiser's word. */
function Request({ entry: e, tournamentId }: { entry: Entry; tournamentId: string }) {
  const { busy, send } = useSend(e.id);
  const decide = (status: "confirmed" | "rejected", said: string) => () => void send(status, () => updateRegistrationStatus(e.id, tournamentId, status), () => toast.success(said));
  const asked = e.registered_at ? `asked ${cardDate(e.registered_at)}` : null;
  return (
    <View>
      <TeamRow entry={e} note={[squadOf(e), asked].filter(Boolean).join(" · ")} />
      {/* Under the name, past the crest. */}
      <View style={{ flexDirection: "row", gap: 8, paddingLeft: 68, paddingRight: 16, paddingBottom: 12 }}>
        <Button testID={`accept-${nameOf(e)}`} size="sm" label="Accept" accessibilityHint={nameOf(e)} busy={busy === "confirmed"} disabled={busy !== null} onPress={decide("confirmed", `${nameOf(e)} is in`)} />
        <Button testID={`decline-${nameOf(e)}`} size="sm" look="outline" label="Decline" accessibilityHint={nameOf(e)} busy={busy === "rejected"} disabled={busy !== null} onPress={decide("rejected", `${nameOf(e)} is not in`)} />
      </View>
    </View>
  );
}

/** What became of the places the visitor asked for. */
export function OwnRequests({ d, viewer }: { d: TournamentPage; viewer: TournamentViewer }) {
  const colors = useColors();
  const asked = askedBy(viewer, d.entries);
  return asked.length > 0 ? (
    <List>
      {asked.map((e) => e.status === "pending"
        ? <TeamRow key={e.id} entry={e} note="You asked for a place. The organiser confirms it." end={<Clock size={20} color={colors.mutedText} />} />
        : <TeamRow key={e.id} entry={e} note="Not accepted this time. You can ask again." end={<X size={20} color={colors.mutedText} />} />)}
    </List>
  ) : null;
}

export function Teams({ d, viewer, onView }: { d: TournamentPage; viewer: TournamentViewer; onView: (view: SheetView) => void }) {
  const { user } = useAuth();
  const { tournament: t, entries } = d;
  const inIt = teamsIn(entries).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const asking = viewer.organiser ? waitingIn(entries) : [];
  const label = isTournamentOver(t.status) ? undefined : viewer.organiser ? "Add teams" : "Register a team";
  const start = () => (user ? onView("add") : go("/sign-in"));
  return (
    <>
      {asking.length > 0 ? (
        <>
          <SectionTitle title={asking.length === 1 ? "Wants to play" : "Want to play"} />
          <List>{asking.map((e) => <Request key={e.id} entry={e} tournamentId={t.id} />)}</List>
        </>
      ) : null}
      <OwnRequests d={d} viewer={viewer} />
      {inIt.length > 0 ? (
        <>
          <SectionTitle title={`${inIt.length} ${inIt.length === 1 ? "team" : "teams"}`} action={label} onAction={start} />
          <List>{inIt.map((e) => <TeamRow key={e.id} entry={e} note={squadOf(e)} />)}</List>
        </>
      ) : <Empty icon={Users} title="No teams yet" note={viewer.organiser ? "Add your own, or share the tournament: captains ask for a place, you accept." : "Runs your team? Ask for a place here."} action={label} onAction={start} />}
      <AuctionEntry d={d} viewer={viewer} at="teams" />
    </>
  );
}
