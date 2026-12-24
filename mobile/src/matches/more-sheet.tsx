import { useQuery, useQueryClient, type Query } from "@tanstack/react-query";
import { router, useNavigationContainerRef, type Href } from "expo-router";
import { CalendarClock, Ellipsis, FileText, MessageCircle, Share2, Shield, Trash2, UserCog, UserPen, Video, Wrench } from "lucide-react-native";
import { useState } from "react";
import { Share, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import { toast } from "@/bridge/toast";
import { useOnline } from "@/bridge/use-online";
import { useFileWaits } from "@/data/unsent";
import { matchReport } from "@/files/app-files";
import { FileList } from "@/files/file-list";
import { FollowButton } from "@/follow/follow-button";
import { canFollowMatch } from "@/follow/follow-words";
import { ScorersSheet } from "@/scoring/scorers-sheet";
import { forgetScoring } from "@/shortcuts/scoring-now";
import { Avatar } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Bone } from "@/ui/states";
import { T } from "@/ui/text";
import { radius } from "@/ui/theme";
import { setMatchClub } from "~/app/matches/club";
import { guessClubSide, type MyClub } from "~/app/matches/club-data";
import { deleteMatch, getMatchScorers } from "~/app/matches/mutations";
import { rescheduleMatch } from "~/app/matches/reschedule";
import { useAuth } from "~/lib/auth";
import { clubSideOptions } from "~/lib/club-side-text";
import type { ClubSide } from "~/lib/firebase/types";
import { useCanDeleteMatchQuery, useCanProduceOverlayQuery, useClubRecordsQuery, useMatchAdminQuery, useMatchClubChoices, useMyClubsQuery } from "~/lib/hooks/useMatchQueries";
import { afterDeleteHref, deleteConfirmName } from "~/lib/match-delete";
import type { Match, MatchTeam } from "~/lib/match-types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { clearMatchCache } from "~/lib/offline-match-cache";
import { clearAllPending } from "~/lib/offline-queue";
import { ballFile } from "./ball-file";
import { clubAnswered } from "./club-asked";
import { closeMatchSheet, leaveMatchSheet, openMore, openScorers, openShare, showStep, useMatchSheet } from "./match-sheet-store";
import { clubChangeOf, hasEnded, lostWith, mistakeMessage, moreOf, NO_CLUB, offersMore, pagesOnTop, type MoreItem, type Step } from "./more";
import { MoveForm } from "./move-form";
import { replacePath } from "./replace";

/** On top of a match's page: the star while it is not over, Share, and "⋯" for who finds something there. */
export function MatchButtons({ match }: { match: Match }) {
  const { user } = useAuth();
  // The page asks this too, for its scoring button: no read more.
  const { data: scorer } = useMatchAdminQuery(match.id, user?.id);
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {canFollowMatch(match.status, false) ? <FollowButton kind="match" id={match.id} name={`${match.team1.name} v ${match.team2.name}`} /> : null}
      <IconButton icon={Share2} label="Share the match" onPress={() => openShare(match)} />
      {offersMore(match, scorer === true) ? <IconButton icon={Ellipsis} label="More for this match" onPress={() => openMore(match)} /> : null}
    </View>
  );
}

/** The scoring page's own sheet: before the match, that page asks for the toss first. */
export function MatchScorers({ match }: { match: Match }) {
  const { user } = useAuth();
  const isOffline = !useOnline();
  const open = useMatchSheet((s) => s.scorers === match.id);
  return <ScorersSheet s={{ matchId: match.id, match, user, isOffline }} open={open} onClose={() => useMatchSheet.setState({ scorers: null })} />;
}

const ICON = { report: FileText, wrong: MessageCircle, fix: Wrench, replace: UserCog, stream: Video, scorers: UserPen, when: CalendarClock, club: Shield, delete: Trash2 };

const leaveFor = (path: string) => {
  closeMatchSheet();
  go(path);
};

/** What "⋯" offers. Who may do what is asked here, so only once it is open. */
export function More({ match }: { match: Match }) {
  const { user } = useAuth();
  const { data: admin } = useMatchAdminQuery(match.id, user?.id);
  const scorer = admin === true;
  // Until the end everybody has the way to the stream.
  const streamer = useCanProduceOverlayQuery(match.id, user?.id, hasEnded(match) && admin === false).data === true;
  const may = useCanDeleteMatchQuery(match.id, user?.id, scorer);
  const clubs = useMatchClubChoices(match, user?.id, scorer, true);
  // Who made it may for certain; for the others it is looked up.
  const organiser = may.data === true || (scorer && match.created_by === user?.id);
  const asking = scorer && !organiser && may.isLoading;
  const groups = moreOf(match, {
    scorer,
    streamer,
    organiser: organiser || asking,
    // There while their clubs load: a row that comes later moves the others from under the finger.
    club: clubs.offer || ((organiser || asking) && clubs.loading && !match.tournament_id),
  });
  const choose = ({ key }: MoreItem) => {
    if (key === "fix") leaveFor(`/matches/${match.id}/score`);
    else if (key === "replace") leaveFor(replacePath(match.id));
    else if (key === "scorers") openScorers(match);
    else if (key === "stream") leaveFor(`/matches/${match.id}/stream`);
    else showStep(key);
  };
  return (
    <>
      {groups.map((items) =>
        asking && items.at(-1)!.key === "delete" ? <Bone key="asking" height={items.length * 57} round={radius.lg} /> : (
          <List key={items[0]!.key}>
            {items.map((item) => <Row key={item.key} testID={`more-${item.key}`} icon={ICON[item.key]} title={item.title} note={item.note} danger={item.key === "delete"} onPress={() => choose(item)} />)}
          </List>
        ))}
      {groups.length === 0 ? <T c="muted">Who made the match, or runs its club or tournament, can move or delete it.</T> : null}
    </>
  );
}

/** What a row of "⋯" leads to, in the same sheet. */
export function StepView({ step, match }: { step: Step; match: Match }) {
  switch (step) {
    case "report": return <Files match={match} />;
    case "wrong": return <Wrong match={match} />;
    case "when": return <Move match={match} />;
    case "club": return <Club match={match} />;
    case "delete": return <Delete match={match} />;
  }
}

/** The report, and once the match is over its balls for whoever works with them. */
function Files({ match }: { match: Match }) {
  const balls = ballFile(match);
  const waits = useFileWaits(match.id);
  return (
    <>
      <FileList file={matchReport(match)} waits={waits} onDone={closeMatchSheet} />
      {balls ? <FileList file={balls} waits={waits} onDone={closeMatchSheet} /> : null}
      <Back />
    </>
  );
}

function Back({ label = "Back" }: { label?: string }) {
  const busy = useMatchSheet((s) => s.busy);
  return <Button wide look="ghost" label={label} disabled={busy} onPress={leaveMatchSheet} />;
}

/** Sends one change with the sheet open. Once it is made, every list and page is asked again. */
function useSend() {
  const queries = useQueryClient();
  const busy = useMatchSheet((s) => s.busy);
  const send = async (work: () => Promise<{ error: string | null }>, done: string, then: () => void = () => void queries.invalidateQueries()) => {
    if (useMatchSheet.getState().busy) return;
    useMatchSheet.setState({ busy: true });
    const { error } = await work().catch(() => ({ error: NETWORK_ERROR_MESSAGE }));
    useMatchSheet.setState({ busy: false });
    if (error) {
      toast.error(error);
      return;
    }
    closeMatchSheet();
    toast.success(done);
    then();
  };
  return { busy, send };
}

/** For who cannot correct a finished match: who can, and what to send them. The phone's own sheet picks the chat: we show nobody's number. */
function Wrong({ match }: { match: Match }) {
  const found = useQuery({
    queryKey: ["app", "matchScorers", match.id],
    queryFn: async () => {
      const { data, error } = await getMatchScorers(match.id);
      if (!data) throw new Error(error ?? "Not found");
      return data;
    },
  });
  const scorers = found.data ? [found.data.createdBy, ...found.data.matchAdmins].filter((s) => s !== null) : [];
  return (
    <>
      <T c="muted">Only its scorers can put it right. Tell them which ball or player.</T>
      {loadState(found) === "loading" ? <Bone height={57} round={radius.lg} /> : scorers.length > 0 ? (
        <List>
          {scorers.map((s) => <Row key={s.id} lead={<Avatar name={s.full_name} url={s.avatar_url} size={36} />} title={s.full_name} onPress={() => leaveFor(`/players/${s.id}`)} />)}
        </List>
      ) : null}
      <Button testID="write-scorer" wide icon={MessageCircle} label="Write to a scorer" onPress={() => void Share.share({ message: mistakeMessage(match, SITE_URL) }).then(closeMatchSheet, () => undefined)} />
      <Back />
    </>
  );
}

function Move({ match }: { match: Match }) {
  const { busy, send } = useSend();
  return (
    <>
      <MoveForm match={match} busy={busy} onSave={(move) => void send(() => rescheduleMatch(match.id, move), "Saved")} />
      <Back />
    </>
  );
}

function Club({ match }: { match: Match }) {
  const { user } = useAuth();
  // Not by `useMatchClubChoices`: it takes a failed look at who may for a no, and then never reads them.
  const { data: clubs } = useMyClubsQuery(user?.id, true);
  if (!clubs) return <><Bone height={160} round={radius.lg} /><Back /></>;
  if (clubs.length > 0 || match.club_id) return <ClubForm match={match} clubs={clubs} />;
  return (
    <>
      <T c="muted">Only members of a club can add matches to it. Join yours from its page, or ask one of its admins to add this match.</T>
      <Button wide label="Find your club" onPress={() => leaveFor("/clubs")} />
      <Back />
    </>
  );
}

const playersOf = (team: MatchTeam) => (team.team_players ?? []).map((p) => p.user_id);

function ClubForm({ match, clubs }: { match: Match; clubs: readonly MyClub[] }) {
  const { busy, send } = useSend();
  const now = match.club_id ?? "";
  const suggested = useMatchSheet((s) => s.club);
  const [club, setClub] = useState(now || suggested || (clubs.length === 1 ? clubs[0]!.id : ""));
  const [picked, setPicked] = useState<ClubSide | null>(null);
  const chosen = club === NO_CLUB ? "" : club;
  // Who has played for a club before is most likely who plays for it here.
  const asked = chosen === now ? "" : chosen;
  const [ids1, ids2] = [playersOf(match.team1), playersOf(match.team2)];
  const known1 = useClubRecordsQuery(asked, ids1).data;
  const known2 = useClubRecordsQuery(asked, ids2).data;
  const likely = asked ? guessClubSide(ids1.length ? known1 : false, ids2.length ? known2 : false) : (match.club_side ?? "both");
  const side = picked ?? likely;
  const { change, button, done, note } = clubChangeOf(match, clubs, club, side);
  const items = [...clubs.map((c) => [c.id, c.name] as const), ...(now ? [[NO_CLUB, "No club"] as const] : [])];
  // Chosen here, it is not asked about any more: not once it is taken out again either.
  const save = async (to: NonNullable<typeof change>) => {
    const res = await setMatchClub(match.id, to.club, to.side);
    if (!res.error) clubAnswered(match.id);
    return res;
  };
  return (
    <>
      {/* With one club, and the match in none, there is nothing to choose. */}
      {items.length > 1 ? <Choices label="Which club is it for?" items={items} value={club} onChange={(id) => { setClub(id); setPicked(null); }} /> : null}
      {chosen ? <Choices label={`Whose stats count for ${clubs.find((c) => c.id === chosen)?.name ?? "the club"}?`} items={clubSideOptions(match.team1.name, match.team2.name).map((o) => [o.value, o.label] as const)} value={side ?? ""} onChange={(v) => setPicked((v || null) as ClubSide | null)} /> : null}
      {note ? <T v="small" c="muted">{note}</T> : null}
      <Button testID="save-club" wide label={button} disabled={!change} busy={busy} onPress={() => change && void send(() => save(change), done)} />
      <Back label={suggested ? "Not now" : undefined} />
    </>
  );
}

/** Longer than a page takes to slide away. */
const GONE_MS = 1000;

function Delete({ match }: { match: Match }) {
  const queries = useQueryClient();
  const pages = useNavigationContainerRef();
  const { busy, send } = useSend();
  const gone = () => {
    const ofIt = ({ queryKey }: Query) => queryKey.includes(match.id);
    // Balls of it that still wait on this phone would come back as "not saved".
    clearAllPending(match.id);
    forgetScoring(match.id);
    // Without a signal it would open from this, and be scored on.
    void clearMatchCache(match.id);
    // Back to where they came from, past its scoring page too: that would go on scoring a match that is gone.
    const open = pages.getRootState()?.routes[0]?.state?.routes ?? [];
    const own = pagesOnTop(match, open);
    if (own < open.length) router.dismiss(own);
    else router.replace(afterDeleteHref(match) as Href);
    void queries.invalidateQueries({ predicate: (q) => !ofIt(q) });
    // Not at once: its page would lose what it shows while it slides away.
    setTimeout(() => queries.removeQueries({ predicate: ofIt }), GONE_MS);
  };
  return (
    <>
      <T c="muted">{lostWith(match)}</T>
      <Button testID="delete-match" wide look="danger" label="Delete it" busy={busy} onPress={() => void send(() => deleteMatch(match.id, deleteConfirmName(match.title)), "The match is deleted", gone)} />
      <Back label="Keep it" />
    </>
  );
}
