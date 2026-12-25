import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, CircleCheckBig, Flag, Gavel, Handshake, Pencil, Plus, RotateCcw, Share2, Swords, Trash2, Trophy, UserPen, UserPlus, type LucideIcon } from "lucide-react-native";
import { router, useNavigation } from "expo-router";
import type { ReactNode } from "react";
import { toast } from "@/bridge/toast";
import { tournamentKey, type TournamentPage } from "@/data/tournament";
import { addToCalendar, CALENDAR_FOLLOWS } from "@/links/calendar";
import { stepName } from "@/matches/more";
import { reportShown, type ReportStep } from "@/reports/report-view";
import { Button } from "@/ui/button";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { completeTournament, deleteTournament, reopenTournament } from "~/app/tournaments/actions";
import { setUpAuction } from "~/app/tournaments/auction-actions";
import { markFinal } from "~/app/tournaments/bracket-actions";
import { isBracketFormat, isTournamentOver } from "~/app/tournaments/rules";
import type { TournamentViewer } from "~/app/tournaments/viewer";
import { reportTitle } from "~/lib/reports/words";
import { finalByHand } from "~/lib/tournament-scheduler";
import { AddTeamsView } from "./add-teams";
import { FixturesView, MoveView, RoundView } from "./make-matches";
import { roundTitle, teamsIn } from "./page";
import { fixturesToMake, stillToMeet } from "./rounds";
import { ScorersView } from "./scorers";
import { useSend } from "./send";
import { SendTimesView } from "./send-times";
import { shareTournament } from "./share";
import { nameOf, NO_GROUP, tablesOf } from "./table";
import { ChancesView, TablePictureView } from "./table-views";
import { TeamView } from "./team-view";
import { AgainView, LaterView, TimesView } from "./times";

/** What the sheet shows: a page of it, a team of the table, a match to be moved, or a report. */
export type SheetView = "menu" | "add" | "scorers" | "fixtures" | "round" | "times" | "later" | "again" | "send" | "close" | "delete" | "chances" | "picture" | { team: string } | { move: string } | ReportStep;

interface SheetOf {
  open: boolean;
  view: SheetView;
  onView: (view: SheetView) => void;
  onClose: () => void;
  d: TournamentPage;
  viewer: TournamentViewer;
}

/** All that opens over a tournament's page: one sheet, as a phone will not open a second while the first closes. */
export function TournamentSheet({ open, onClose, ...of }: SheetOf) {
  const { title, note, body } = shown({ ...of, onClose });
  return <Sheet open={open && body !== null} onClose={onClose} tall={of.view === "add" || of.view === "scorers"} title={title} note={note}>{body}</Sheet>;
}

/** No body: what it was about is gone, or no longer to be changed (a match that has begun). */
function shown({ view, onView, onClose, d, viewer }: Omit<SheetOf, "open">): { title: string; note?: string; body: ReactNode } {
  if (typeof view === "object" && "team" in view) {
    const table = tablesOf(d).find((t) => t.rows.some((r) => r.team_id === view.team));
    const at = table?.rows.findIndex((r) => r.team_id === view.team) ?? -1;
    const row = table?.rows[at];
    if (!table || !row) return { title: "", body: null };
    const place = table.name === NO_GROUP ? NO_GROUP : `${table.name ? `${table.name}, place` : "Place"} ${at + 1} of ${table.rows.length}`;
    return {
      title: nameOf(row),
      note: `${place} · ${row.points} ${row.points === 1 ? "point" : "points"}`,
      body: <TeamView tournamentId={d.tournament.id} row={row} matches={d.matches} organiser={viewer.organiser} onClose={onClose} />,
    };
  }
  if (typeof view === "object" && "at" in view) return reportShown(view, { kind: "tournament", id: d.tournament.id, onView, onClose });
  if (typeof view === "object") {
    const match = d.matches.find((m) => m.id === view.move && m.status === "scheduled");
    return match ? { title: stepName("when", match), note: `${match.team1.name} v ${match.team2.name}`, body: <MoveView match={match} onClose={onClose} /> } : { title: "", body: null };
  }
  switch (view) {
    case "menu": return { title: d.tournament.name, body: <Menu d={d} viewer={viewer} onView={onView} onClose={onClose} /> };
    case "add": return { title: viewer.organiser ? "Add teams" : "Register a team", body: <AddTeamsView d={d} viewer={viewer} /> };
    case "scorers": return { title: "Scorers", body: <ScorersView tournament={d.tournament} /> };
    case "fixtures": return { title: "Make the matches", body: <FixturesView d={d} onClose={onClose} /> };
    case "round": return { title: roundTitle(d), body: <RoundView d={d} onClose={onClose} onTable={() => onView("close")} /> };
    case "times": return { title: "Times", body: <TimesView onView={onView} /> };
    case "later": return { title: "Later", body: <LaterView d={d} onView={onView} /> };
    case "again": return { title: "Plan them again", body: <AgainView d={d} onView={onView} /> };
    case "send": return { title: "Send the times", body: <SendTimesView d={d} onClose={onClose} /> };
    case "chances": return { title: "Who can still qualify", body: <ChancesView d={d} /> };
    case "picture": return { title: "Share the table", body: <TablePictureView d={d} onClose={onClose} /> };
    case "close": return { title: "Close the tournament?", body: <CloseView d={d} onClose={onClose} /> };
    case "delete": return { title: "Delete the tournament?", body: <DeleteView d={d} onClose={onClose} /> };
  }
}

function Menu({ d, viewer, onView, onClose }: Omit<SheetOf, "open" | "view">) {
  const { tournament: t, matches } = d;
  const { send, busy } = useSend();
  const queries = useQueryClient();
  const navigation = useNavigation();
  const { organiser } = viewer;
  const over = isTournamentOver(t.status);
  const bracket = isBracketFormat(t.tournament_format);
  const inIt = teamsIn(d.entries).map((e) => e.team_id);
  const toMake = !bracket && fixturesToMake(inIt, matches, t).matches > 0;
  // A league can go on as well, once it has matches.
  const rounds = inIt.length > 1 && (bracket || matches.length > 0);
  const begun = bracket || matches.some((m) => m.stage === "knockout");
  const leave = (then: () => unknown) => () => { onClose(); void then(); };
  // What an iPhone shows over the app stands on this sheet, and would go with it: the sheet closes after.
  const closeAfter = (work: () => Promise<unknown>) => () => void work().then(onClose, onClose);
  const row = (icon: LucideIcon, title: string, onPress: () => void, note?: string) => <Row key={title} icon={icon} title={title} note={note} onPress={onPress} />;
  // It begins with the usual rules; its own page says what is still to do.
  const holdAuction = () => void send("auction", () => setUpAuction(t.id), (_, there) => {
    queries.setQueryData<TournamentPage | null>(tournamentKey(t.id), (was) => was && { ...was, tournament: { ...was.tournament, auction_status: "setup" } });
    if (!there || !navigation.isFocused()) return;
    onClose();
    go(`/tournaments/${t.id}/auction/run`);
  });
  // Made with New match, a league's final counts in its table until somebody says what it is.
  const final = finalByHand(t, matches);
  const markIt = () => {
    if (final) void send("final", () => markFinal(t.id, final.match.id, !final.marked), (_, there) => { toast.success(final.marked ? "The match counts in the table again" : "The table leaves the final out"); if (there) onClose(); });
  };
  const reopen = () => void send("reopen", () => reopenTournament(t.id), (_, there) => { toast.success("The tournament is open again"); if (there) onClose(); });
  return (
    <>
      {organiser && !over ? (
        <List>
          {row(Plus, "New match", leave(() => go(`/matches/create?tournamentId=${t.id}`)))}
          {row(UserPlus, "Add teams", () => onView("add"))}
          {toMake ? row(CalendarPlus, "Make the matches", () => onView("fixtures"), stillToMeet(teamsIn(d.entries), matches, t) ?? "Every team against every other") : null}
          {rounds ? row(Swords, begun ? roundTitle(d) : "Final or semi-finals", () => onView("round"), begun ? undefined : "For the first of the table") : null}
          {t.auction_status ? null : <Row testID="hold-auction" icon={Gavel} title="Hold a player auction" note={busy === "auction" ? "Setting it up" : "Teams bid for players from a purse"} disabled={busy !== null} onPress={holdAuction} />}
        </List>
      ) : null}
      <List>
        {!organiser && !over && viewer.teams.length > 0 ? row(UserPlus, "Register a team", () => onView("add")) : null}
        {row(Share2, "Share", closeAfter(() => shareTournament(t)))}
        {CALENDAR_FOLLOWS && matches.length > 0 ? row(CalendarPlus, "Add to my calendar", leave(() => addToCalendar("tournament", t.id)), "Its matches, kept up to date") : null}
        {row(Flag, reportTitle("tournament"), () => onView({ at: "report" }))}
      </List>
      {organiser ? (
        <List>
          {row(Pencil, "Edit details", leave(() => go(`/tournaments/edit?id=${t.id}`)))}
          {row(UserPen, "Scorers", () => onView("scorers"), "They score every match")}
          {row(Handshake, "Sponsors", leave(() => go(`/sponsors/tournament/${t.id}`)))}
          {final ? (
            <Row
              testID="mark-final" icon={Trophy} title={final.marked ? "This is not the final" : "This is the final"} noteLines={0} disabled={busy !== null} onPress={markIt}
              note={busy === "final" ? "Saving" : `${final.match.team1.name} v ${final.match.team2.name}. ${final.marked ? "Count it in the table again" : "Leave it out of the table"}`}
            />
          ) : null}
          {over
            ? <Row icon={RotateCcw} title="Open it again" note="For more teams and matches" disabled={busy !== null} onPress={reopen} />
            : row(CircleCheckBig, "Close the tournament", () => onView("close"))}
          <Row icon={Trash2} danger title="Delete the tournament" onPress={() => onView("delete")} />
        </List>
      ) : null}
    </>
  );
}

function CloseView({ d: { tournament: t, matches }, onClose }: { d: TournamentPage; onClose: () => void }) {
  const { send, busy } = useSend();
  const left = matches.filter((m) => m.status === "scheduled" || m.status === "live").length;
  return (
    <>
      <T c="muted">{left ? `${left} ${left === 1 ? "match is" : "matches are"} not finished. ` : ""}The tournament takes no more teams or new matches. Everything stays to be seen, and you can open it again.</T>
      <Button testID="close-tournament" wide label="Close it" busy={busy !== null} onPress={() => void send("close", () => completeTournament(t.id), (_, there) => { toast.success("The tournament is closed"); if (there) onClose(); })} />
      <Button wide look="ghost" label="Not now" onPress={onClose} />
    </>
  );
}

function DeleteView({ d: { tournament: t, matches, entries }, onClose }: { d: TournamentPage; onClose: () => void }) {
  const navigation = useNavigation();
  const { send, busy } = useSend();
  const coming = matches.filter((m) => m.status === "scheduled").length;
  const begun = matches.length - coming;
  const inIt = teamsIn(entries).length;
  const goes = [
    "the points table",
    inIt ? `the list of ${inIt} ${inIt === 1 ? "team" : "teams"}` : null,
    coming ? `${coming} ${coming === 1 ? "match" : "matches"} not yet played` : null,
    t.auction_status ? "the auction" : null,
  ].filter((x) => x !== null);
  const gone = (_: unknown, there: boolean) => {
    if (there) onClose();
    toast.success(`${t.name} is deleted`);
    // Who has opened another page meanwhile stays there.
    if (navigation.isFocused()) {
      if (router.canGoBack()) router.back();
      else router.replace("/tournaments");
    }
    // Read again before it has left, the page would say that there is no such tournament.
    return new Promise<void>((left) => setTimeout(left, 600));
  };
  return (
    <>
      <T c="muted">
        {`This removes ${t.name}: ${goes.join(", ")}.${begun ? ` ${begun === 1 ? "The match that has begun stays" : `The ${begun} matches that have begun stay`}, outside a tournament.` : ""} It cannot be undone.`}
      </T>
      <Button testID="delete-tournament" wide look="danger" label="Delete it" busy={busy !== null} onPress={() => void send("delete", () => deleteTournament(t.id), gone)} />
      <Button wide look="ghost" label="Keep it" onPress={onClose} />
    </>
  );
}
