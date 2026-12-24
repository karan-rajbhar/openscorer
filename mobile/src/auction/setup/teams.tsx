import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Plus, Send, UserMinus, UserPlus, UsersRound } from "lucide-react-native";
import { useState } from "react";
import { Keyboard, Share, View } from "react-native";
import { toast } from "@/bridge/toast";
import { useKeptFresh } from "@/data/in-front";
import { SLOW_MS } from "@/data/list-query";
import { LIVE_MS } from "@/data/matches";
import { useTournamentViewer, type useTournamentPage } from "@/data/tournament";
import { Ask } from "@/scoring/ask";
import { AddTeamsView } from "@/tournaments/add-teams";
import { useSend } from "@/tournaments/send";
import { Avatar, Crest } from "@/ui/avatar";
import { Button, IconButton } from "@/ui/button";
import { Dock } from "@/ui/dock";
import { Field, SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { cancelAuctionOwnerInvite, getPendingAuctionOwners, inviteAuctionOwner, removeAuctionOwner, setAuctionTeams } from "~/app/tournaments/auction-actions";
import { MAX_OWNERS } from "~/lib/auction/rules";
import type { PendingOwner } from "~/lib/auction/store";
import type { AuctionTeam } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { ownerInviteMessage } from "~/lib/invite-message";
import { typedEmail } from "~/lib/typed-email";
import { textHas } from "~/lib/utils";
import { useUnderWay } from "../../data/under-way";
import { useAsked } from "../../links/use-asked";
import { squadOf, teamsIn, waitingIn } from "../../tournaments/page";
import { ToTournament, toRun } from "../entry";
import { Tick } from "../tick";
import type { LiveAuction } from "../use-live-auction";
import { useWhen } from "../use-when";
import { purseSaid } from "../words";
import { useChanges } from "./changes";
import { askedFor, askingSaid, fixedSaid, goneSaid, lostSaid, ownersOffSaid, ownersSaid, tickedOf, withTeams, type SavedTeam, type Tapped } from "./teams-words";
import { useTournamentTeams } from "./tournament-teams";

type Page = ReturnType<typeof useTournamentPage>;
type Invites = ReturnType<typeof useInvites>;

const invitesOf = (id: string) => ["app", "auction-invites", id];

/** Whom somebody asked by email and who has not signed in yet. Read again as an owner comes in: it may be one of them. */
function useInvites({ id, auction: { rules, teams } }: LiveAuction) {
  return useQuery({
    queryKey: [...invitesOf(id), teams.flatMap((team) => team.owners.map((o) => o.id)).join()],
    queryFn: async () => {
      const { data, error } = await getPendingAuctionOwners(id);
      if (error !== null) throw new Error(error);
      return data;
    },
    enabled: rules.owner_bidding,
    placeholderData: keepPreviousData,
  });
}

/** The teams that take part, and who bids for each of them. */
export function Teams({ now: heard }: { now: LiveAuction }) {
  /** The teams saved last, and over which. */
  const [saved, setSaved] = useState<{ teams: SavedTeam[]; over: AuctionTeam[] } | null>(null);
  // Until the documents bring anything newer: with the teams of before it would look as if nothing was saved.
  const { auction, pool, busy, saveRules } = useChanges(heard);
  const now = saved?.over === auction.teams ? withTeams({ ...heard, auction, pool }, saved.teams) : { ...heard, auction, pool };
  const { id, auction: { rules, teams }, sum, status, live } = now;
  const { page, there, looked, leftOut } = useTournamentTeams(now);
  const invites = useInvites(now);
  const { refresh } = useKeptFresh([[page, SLOW_MS], [invites, LIVE_MS]]);
  const [choosing, setChoosing] = useState<Choosing>({ open: false, adds: false, query: "", changes: {}, before: null });
  const [owns, setOwns] = useState({ open: false, id: "", name: "" });

  const setup = status === "setup";
  const off = rules.owner_bidding ? null : ownersOffSaid({ status, live });

  const choose = () => {
    // While fewer than two take part nobody has chosen yet: then all of them are meant to.
    setChoosing({ open: true, adds: false, query: "", changes: {}, before: teams.length < 2 ? [] : null });
    void page.refetch();
  };
  useAsked("choose", choose);
  const ownersOf = (team: AuctionTeam) => {
    setOwns({ open: true, id: team.id, name: team.name });
    // No document says that another organiser has taken an invitation back, and its message would go out all the same.
    void invites.refetch();
  };
  return (
    <>
      <Screen refresh={() => { now.refresh(); return refresh(); }} contentContainerStyle={setup && { paddingBottom: 16 }}>
        {teams.length === 0 ? <Empty icon={UsersRound} title="No teams yet" note={setup ? "Choose from the tournament's teams, or make a new one." : undefined} /> : (
          <List>
            {sum.teams.map(({ team, standing }) => {
              const invited = invites.data && askedFor(invites.data, team.id).map((i) => i.email);
              const gone = looked && !there!.some((e) => e.team_id === team.id);
              const opens = rules.owner_bidding && (status !== "finished" || team.owners.length + (invited?.length ?? 0) > 0);
              return (
                <Row
                  key={team.id} testID={`team-${team.name}`} title={team.name} noteLines={0} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={40} />}
                  note={[purseSaid(standing, rules), opens && ownersSaid(team, invited), gone && "No longer in the tournament"].filter(Boolean).join("\n")}
                  onPress={opens ? () => ownersOf(team) : undefined}
                />
              );
            })}
          </List>
        )}
        {rules.owner_bidding && status !== "finished" && teams.length > 0 ? <T v="small" c="muted">Tap a team to say who bids for it. An owner bids from the auction&apos;s page, signed in with Google.</T> : null}
        {setup && teams.length > 1 ? <Button testID="choose-teams" wide look="outline" label="Choose the teams" onPress={choose} /> : null}
        {leftOut ? <T v="small" c="muted">{leftOut}</T> : null}
        <T v="small" c="muted">{fixedSaid(status) ?? "Once the auction starts, no team can be taken in or out."}</T>
        {off ? (
          <>
            <SectionTitle title="Owners" />
            <T c="muted">{off.text}</T>
            {off.open ? <Button testID="let-owners-bid" wide look="outline" label="Let owners bid" busy={busy === "rules"} disabled={busy !== null} onPress={() => void saveRules({ owner_bidding: true })} /> : null}
          </>
        ) : null}
        <ToTournament now={now} />
      </Screen>
      {setup ? (
        <Dock>
          {teams.length > 1 ? <Button testID="teams-done" wide label="Done" onPress={() => toRun(id)} /> : <Button testID="choose-teams" wide label="Choose the teams" onPress={choose} />}
        </Dock>
      ) : null}
      <ChooseSheet
        now={now} page={page} choosing={choosing} onChange={(more) => setChoosing((was) => ({ ...was, ...more }))}
        onSaved={(sent, put) => {
          setSaved({ teams: put, over: heard.auction.teams });
          // Not over what was ticked, or opened again, while it was on its way.
          setChoosing((was) => (was.changes === sent && !was.adds ? { ...was, open: false } : was));
        }}
      />
      <OwnersSheet now={now} invites={invites} {...owns} onClose={() => setOwns((was) => ({ ...was, open: false }))} />
    </>
  );
}

interface Choosing extends Tapped {
  open: boolean;
  /** A team is put into the tournament: the same sheet, as an iPhone opens no second one while the first closes. */
  adds: boolean;
  query: string;
}

/** The tournament's teams with ticks, saved all at once. */
function ChooseSheet({ now, page, choosing, onChange, onSaved }: { now: LiveAuction; page: Page; choosing: Choosing; onChange: (more: Partial<Choosing>) => void; onSaved: (sent: Tapped["changes"], put: SavedTeam[]) => void }) {
  const { id, auction: { teams }, sum, status } = now;
  const viewer = useTournamentViewer(id);
  const { busy, send } = useSend(`${id} teams`);
  const { open, adds, query, changes, before } = choosing;
  const close = () => onChange({ open: false });
  const begun = open && status !== "setup";
  useWhen(begun, () => {
    toast.error("The auction has started. Its teams are fixed now");
    close();
  });

  const there = page.data ? teamsIn(page.data.entries).map((e) => ({ id: e.team_id, name: e.team?.name ?? "A team", team: e.team, squad: squadOf(e) })).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const ids = there.map((t) => t.id);
  const ticked = tickedOf(ids, teams.map((t) => t.id), choosing);
  const asking = page.data ? askingSaid(waitingIn(page.data.entries).map((e) => e.team?.name ?? "A team")) : null;
  const gone = teams.filter((t) => !ids.includes(t.id)).map((t) => t.name);
  const lost = [goneSaid(gone), lostSaid(sum.teams.filter((t) => !ticked.includes(t.team.id)))].filter(Boolean).join(" ");
  // The auction keeps its own copy of a team: the same ones saved again bring it the name they go by now.
  const same = ticked.length === teams.length && teams.every((t) => ticked.includes(t.id) && there.some((e) => e.id === t.id && e.name === t.name && (e.team?.short_name || null) === t.short_name));
  const save = () => (same ? close() : void send("teams", () => setAuctionTeams(id, ticked), () => {
    toast.success(ticked.length === 1 ? "1 team takes part" : `${ticked.length} teams take part`);
    onSaved(changes, there.filter((t) => ticked.includes(t.id)).map((t) => ({ id: t.id, name: t.name, short_name: t.team?.short_name ?? null, logo_url: t.team?.logo_url ?? null, primary_color: null })));
  }, true));

  // As on the page: they may have been put in since the list was read, and saved from it they would lose their owners and players.
  const reading = page.fetchStatus !== "idle";
  // A team put into the tournament from here is in no list before its answer: saved now, the auction would go without it.
  const coming = useUnderWay((all) => Object.entries(all).some(([of, what]) => of.startsWith(`${id} `) && (what === "new" || what === "in")));
  const state = gone.length > 0 && page.isError && !reading ? "failed" : loadState(page);
  // Of one alone there is no auction: before it is worth saving comes another.
  const few = state === "ready" && there.length < 2;
  const add = () => onChange({ adds: true, before: before ?? ids });
  const tick = (of: string[], on: boolean) => onChange({ changes: { ...changes, ...Object.fromEntries(of.map((team) => [team, on])) } });
  const found = there.filter((t) => textHas(t.name, query.trim()));
  return (
    <Sheet
      open={open && !begun} onClose={close} tall
      title={adds ? "Add a team" : "Teams in the auction"} note={adds ? "It joins the tournament, and is ticked for the auction" : "Tick those that take part"}
      footer={adds ? <Button testID="added" wide label="Done" onPress={() => onChange({ adds: false, query: "" })} /> : (
        <>
          {lost && state === "ready" && !(gone.length > 0 && reading) ? <T testID="lost" v="small" c="danger" accessibilityLiveRegion="polite">{lost}</T> : null}
          {few ? <Button testID="add-team" wide icon={Plus} label="Add a team" onPress={add} /> : null}
          {few && same ? null : <Button testID="save-teams" wide look={few ? "outline" : "primary"} label={busy !== null ? "Saving" : ticked.length === 1 ? "Save 1 team" : `Save ${ticked.length} teams`} busy={busy !== null || coming || (page.isFetching && state === "ready")} disabled={state !== "ready"} onPress={save} />}
        </>
      )}
    >
      {adds && page.data ? <AddTeamsView d={page.data} viewer={viewer} />
        : state === "loading" ? <><Bone height={56} /><Bone height={56} /><Bone height={56} /></>
        : state !== "ready" ? <CouldNotLoad what="the teams" error={page.error} onRetry={() => void page.refetch()} />
        : (
          <>
            {there.length > 8 ? <SearchField value={query} onChange={(text) => onChange({ query: text })} placeholder="Find a team" /> : null}
            {there.length > 1 ? <SectionTitle title={`${ticked.length} of ${there.length} take part`} action={ticked.length < there.length ? "Tick all" : undefined} onAction={() => tick(ids, true)} /> : null}
            {found.length > 0 ? (
              <List>
                {found.map(({ id: team, name, squad, team: of }) => {
                  const on = ticked.includes(team);
                  return <Row key={team} testID={`tick-${name}`} title={name} note={squad} chosen={on} end={<Tick on={on} />} lead={<Crest name={name} short={of?.short_name} url={of?.logo_url} size={36} />} onPress={() => tick([team], !on)} />;
                })}
              </List>
            ) : <T c="muted" center style={{ padding: 16 }}>{there.length > 0 ? "No team of this name" : "No team is in the tournament yet"}</T>}
            {asking ? <List><Row testID="asking" icon={UserPlus} {...asking} noteLines={0} onPress={() => { close(); go(`/tournaments/${id}?tab=teams`); }} /></List> : null}
            {few ? <T v="small" c="muted">An auction takes at least two. Add a new one, or one you run. It joins the tournament too.</T>
              : <List><Row testID="add-team" icon={Plus} title="Add a team" note="A new one, or one you run. It joins the tournament too" noteLines={0} onPress={add} /></List>}
          </>
        )}
    </Sheet>
  );
}

/** Who bids for one team. */
function OwnersSheet({ now, invites, open, id, name, onClose }: { now: LiveAuction; invites: Invites; open: boolean; id: string; name: string; onClose: () => void }) {
  const { teams, rules } = now.auction;
  const team = teams.find((t) => t.id === id);
  const gone = !open ? null : !team ? `${name} does not take part any more` : !rules.owner_bidding ? "Owners no longer bid from their phones" : null;
  useWhen(gone !== null, () => {
    toast.error(gone!);
    onClose();
  });
  return (
    <Sheet open={open && gone === null} onClose={onClose} title={`Owners of ${team?.name ?? name}`} note="They bid for it from the auction's page, signed in with Google">
      {team ? <Owners key={team.id} now={now} team={team} invites={invites} /> : null}
    </Sheet>
  );
}

function Owners({ now: { id, auction, status }, team, invites }: { now: LiveAuction; team: AuctionTeam; invites: Invites }) {
  const { user } = useAuth();
  const queries = useQueryClient();
  const { busy, send } = useSend(`${id} owners ${team.id}`);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  /** Whom to take out. */
  const [asked, setAsked] = useState<string | null>(null);
  /** Who is out, until the documents have it too: asked about once more it would look undone. */
  const [out, setOut] = useState<string | null>(null);
  const owners = team.owners.filter((o) => o.id !== out);
  useWhen(out !== null && owners.length === team.owners.length, () => setOut(null));
  /** Whom to send the message. */
  const [to, setTo] = useState<string | null>(null);
  const waiting = askedFor(invites.data ?? [], team.id);
  const invite = waiting.find((i) => i.email === to);
  // It was in the list and is there no more: they have signed in, or it was taken back.
  useWhen(!invite, () => setTo(null));
  const full = owners.length + waiting.length >= MAX_OWNERS;

  const add = () => {
    const email = typedEmail(typed);
    if (!email) return setWrong(true);
    Keyboard.dismiss();
    // Asked before, perhaps by another organiser: all they need is the message.
    if (waiting.some((i) => i.email === email)) {
      setTyped("");
      return setTo(email);
    }
    void send("add", () => inviteAuctionOwner(id, team.id, email), async ({ data }, here) => {
      // Not what was typed since.
      setTyped((now) => (now === typed ? "" : now));
      setAsked(null);
      setOut(null);
      if (data!.status === "added_owner" || data!.status === "already_owner") return void toast.success(`${data!.name ?? email} can bid for ${team.name}`);
      setTo(email);
      if (!here) toast.message(`${email} still needs your message. Tap ${team.name} to send it`);
      await invites.refetch();
    }, true);
  };
  const remove = (owner: string, name: string) => void send("remove", () => removeAuctionOwner(id, team.id, owner), () => {
    toast.success(`${name} no longer bids for ${team.name}`);
    setAsked(null);
    setOut(owner);
  }, true);
  /** Its name while it is sent: another one can be opened meanwhile. */
  const back = `back ${to}`;
  const takeBack = (ids: string[]) => void send(back, async () => {
    const answers = await Promise.all(ids.map((invited) => cancelAuctionOwnerInvite(id, invited, team.id)));
    return answers.find((a) => a.error !== null) ?? answers[0]!;
  }, () => {
    // Gone with the answer: on a bad line the list may not come again for long. One invitation can be for two teams.
    queries.setQueriesData<PendingOwner[]>({ queryKey: invitesOf(id) }, (was) => was?.filter((i) => i.team_id !== team.id || !ids.includes(i.invite_id)));
    void invites.refetch();
    toast.success(`${to} is not invited any more`);
  }, true);
  const share = (email: string) => void Share.share({ message: ownerInviteMessage(user?.user_metadata?.full_name ?? user?.user_metadata?.name, email, team.name, { id, name: auction.name }) }).catch(() => undefined);

  return (
    <>
      {owners.length + waiting.length > 0 ? (
        <List>
          {owners.map(({ id: owner, name }) => {
            const who = name ?? "Somebody";
            return asked === owner ? (
              <View key={owner} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                <Ask id="owner" title={`Remove ${who}?`} note={`They can no longer bid for ${team.name}. The players it has stay.`} yes="Remove" busy={busy === "remove"} onKeep={() => setAsked(null)} onYes={() => remove(owner, who)} />
              </View>
            ) : (
              <Row key={owner} title={who} lead={<Avatar name={who} size={36} />} end={<IconButton icon={UserMinus} label={`Remove ${who}`} disabled={busy !== null} onPress={() => setAsked(owner)} />} />
            );
          })}
          {waiting.map(({ email }) => <Row key={email} testID={`invite-${email}`} icon={Mail} title={email} titleLines={0} note="Has not signed in yet" chosen={email === to || undefined} onPress={() => setTo(email === to ? null : email)} />)}
        </List>
      ) : invites.data ? <T c="muted">Nobody yet.</T> : null}
      {loadState(invites) === "failed" ? <CouldNotLoad what="who was invited" error={invites.error} onRetry={() => void invites.refetch()} /> : null}
      {status === "finished" ? <T c="muted">The auction is over. Nobody bids any more.</T> : to ? (
        <>
          <T accessibilityLiveRegion="polite">{`${to} is not on OpenScorer yet. No email goes out by itself: send them this message. They become an owner when they sign in with this email.`}</T>
          <Button testID="send-message" wide icon={Send} label="Send the message" onPress={() => share(to)} />
        </>
      ) : full ? <T c="muted">{`A team has ${MAX_OWNERS} owners at most, with those who were asked.`}</T> : (
        <>
          <Field
            testID="owner-email" label="Their Google email" value={typed} onChangeText={(text) => { setTyped(text); setWrong(false); }} placeholder="name@example.com"
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" returnKeyType="send" onSubmitEditing={add}
            error={wrong ? "This is not a whole email address" : null} hint="The one they sign in to Google with"
          />
          <Button testID="add-owner" wide label={busy === "add" ? "Adding" : "Add an owner"} busy={busy === "add"} disabled={busy !== null || !typed.trim()} onPress={add} />
        </>
      )}
      {to ? (
        <>
          {invite ? <Button testID="take-back" wide look="outline" label={busy === back ? "Taking it back" : "Take the invitation back"} busy={busy === back} disabled={busy !== null} onPress={() => takeBack(invite.ids)} /> : null}
          <Button wide look="ghost" label="Done" onPress={() => setTo(null)} />
        </>
      ) : null}
    </>
  );
}
