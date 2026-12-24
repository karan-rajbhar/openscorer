import { useQueryClient } from "@tanstack/react-query";
import { router, useNavigation } from "expo-router";
import { ArrowLeftRight, Eye, Flag, Gavel, ListRestart, MonitorPlay, Pause, Play, RotateCcw, ScrollText, Share2, Trash2, Undo2, UserPlus, UsersRound, type LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Share } from "react-native";
import { toast } from "@/bridge/toast";
import { tournamentKey, type TournamentPage } from "@/data/tournament";
import { useSend } from "@/tournaments/send";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Field, SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { copyAuctionSquads, removeAuction, resetAuctionBidding } from "~/app/tournaments/auction-actions";
import { auctionMessage, shortRefusal } from "~/lib/auction/errors";
import { amountHint, typedAmount, unitSuffix } from "~/lib/auction/format";
import { describePlayer, shortSquads } from "~/lib/auction/summary";
import type { AuctionAction, AuctionScreen, PoolPlayer, Sale } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import { toTournament } from "./entry";
import { bidFor } from "./entry-words";
import { auctionUrl, bigScreenUrl } from "./links";
import { copiedSaid, finishSaid, overSaid, placeRefusal, putBackSaid, removeSaid, undoEnds, waitsFor } from "./sheet-words";
import { tradeWaits } from "./trade-words";
import type { LiveAuction } from "./use-live-auction";
import { useWhen } from "./use-when";
import { amountOf, priceOf, purseSaid, reachSaid } from "./words";

/** What the ⋯ of the auctioneer's page opens: one sheet whose content changes, as an iPhone opens no second one while the first closes. */
export type RunView = "menu" | "place" | "putBack" | "screen" | "finish" | "remove" | "squads" | "over";

interface PageOf {
  now: LiveAuction;
  onView: (view: RunView) => void;
  onClose: () => void;
}

const PAGES: Record<RunView, { title?: string; note?: string; tall?: boolean; Page: (of: PageOf) => ReactNode }> = {
  menu: { Page: Menu },
  place: { title: "Place a player in a team", note: "Without a bid: a captain, or somebody picked up later", tall: true, Page: Place },
  putBack: { title: "Put a player back", tall: true, Page: PutBack },
  screen: { title: "Big screen", note: "For a projector or a stream", Page: BigScreen },
  finish: { title: "Finish the auction?", Page: Finish },
  remove: { title: "Remove the auction?", Page: Remove },
  squads: { title: "Put the squads into the teams?", Page: CopySquads },
  over: { title: "Start the bidding over?", Page: StartOver },
};

export function RunSheet({ open, view, ...of }: PageOf & { open: boolean; view: RunView }) {
  const { title = of.now.auction.name, note, tall, Page } = PAGES[view];
  return <Sheet open={open} onClose={of.onClose} title={title} note={note} tall={tall}><Page {...of} /></Sheet>;
}

function Menu({ now, onView, onClose }: PageOf) {
  const { status, sum } = now;
  const { ask, said } = useAsk(now, onClose);
  const bid = status === "finished" ? null : bidFor(now.auction, now.mine);
  const waits = waitsFor(now);
  const trade = tradeWaits(now);
  const off = now.busy !== null || now.line === "none";
  // An iPhone's share sheet stands on this one, and would go with it.
  const sendLink = () => Share.share({ message: `${now.auction.name}, the player auction\n${auctionUrl(now.id)}` });
  const sends = (type: "pause" | "resume" | "reopen", icon: LucideIcon, title: string, note?: string) => (
    <Row testID={`auction-${type}`} icon={icon} title={title} note={now.busy === type ? "Sending" : note} disabled={off} onPress={() => ask({ type })} />
  );
  return (
    <>
      <Said of={said} />
      {status === "setup" ? null : (
        <List>
          {status === "live" ? sends("pause", Pause, "Pause", "Nobody can bid until you go on")
            : status === "paused" ? sends("resume", Play, "Go on")
            : sends("reopen", RotateCcw, "Open it again", "It is paused until you go on")}
        </List>
      )}
      <List>
        <Row testID="auction-screen" icon={MonitorPlay} title="Big screen" note="Its link, and what it shows" onPress={() => onView("screen")} />
        {status === "finished" ? null : <Row testID="auction-rules" icon={ScrollText} title="Rules, teams and players" onPress={() => { onClose(); go(`/tournaments/${now.id}/auction/setup`); }} />}
        <Row testID="auction-board" icon={bid ? Gavel : Eye} title={bid ?? "What everybody sees"} onPress={() => { onClose(); router.replace(`/tournaments/${now.id}/auction`); }} />
        <Row testID="auction-link" icon={Share2} title="Send the link" note="To the page that everybody sees" onPress={() => void sendLink().then(onClose, onClose)} />
      </List>
      {status === "live" || status === "paused" ? (
        <>
          {waits ? <T v="small" c="muted">{waits}</T> : null}
          <List>
            <Row testID="auction-place" icon={UserPlus} title="Place a player in a team" note="Without a bid" disabled={waits !== null} onPress={() => onView("place")} />
            <Row testID="auction-put-back" icon={Undo2} title="Put a player back" note="Out of a team, to come up again" disabled={waits !== null} onPress={() => onView("putBack")} />
            <Row testID="auction-squads" icon={UsersRound} title="Put the squads into the teams" note={waits === null ? trade : null} disabled={waits !== null || sum.sold === 0} onPress={() => onView("squads")} />
            <Row testID="auction-finish" icon={Flag} title="Finish the auction" disabled={waits !== null} onPress={() => onView("finish")} />
          </List>
        </>
      ) : null}
      {status === "setup" ? null : (
        <>
          <List><Row testID="auction-trade" icon={ArrowLeftRight} title="Trade players" note={trade ?? "Between two teams"} noteLines={0} disabled={trade !== null} onPress={() => { onClose(); go(`/tournaments/${now.id}/auction/trade`); }} /></List>
          <List><Row testID="auction-over" icon={ListRestart} danger title="Start the bidding over" note="Back to before the start" onPress={() => onView("over")} /></List>
        </>
      )}
      {status === "setup" ? <List><Row testID="auction-remove" icon={Trash2} danger title="Remove the auction" onPress={() => onView("remove")} /></List> : null}
    </>
  );
}

/** Sends what is asked for here: `done` once the server has said yes, a no is `said` here. */
function useAsk(now: LiveAuction, done?: () => void) {
  const there = useRef(false);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    there.current = true;
    return () => { there.current = false; };
  }, []);
  const ask = async (action: AuctionAction) => {
    setAsked(true);
    if ((await now.send(action)) && there.current) done?.();
  };
  return { ask: (action: AuctionAction) => void ask(action), said: asked ? now.notice : null };
}

const Said = ({ of }: { of: LiveAuction["notice"] }) =>
  of && <T v="small" c={of.tone === "error" ? "danger" : "muted"} accessibilityLiveRegion="polite">{of.text}</T>;

interface KeyOf {
  now: LiveAuction;
  label: string;
  /** What it says while this is on its way. */
  doing: string;
  sends: AuctionAction["type"];
  said: LiveAuction["notice"];
  disabled?: boolean;
  onPress: () => void;
}

function Key({ now, label, doing, sends, said, disabled = false, onPress }: KeyOf) {
  const waits = waitsFor(now);
  const busy = now.busy === sends;
  return (
    <>
      <Said of={waits && !busy ? { tone: "slow", text: waits } : said} />
      <Button testID={`do-${sends}`} wide label={busy ? doing : label} busy={busy} disabled={disabled || waits !== null || now.busy !== null} onPress={onPress} />
    </>
  );
}

/** As many as one looks through; the others are found by their name. */
const SHOWN = 40;

/** Whom to choose from, up to four hundred. */
function Names<P extends { id: string; name: string }>({ of, none, row }: { of: P[]; none: string; row: (player: P) => ReactNode }) {
  const [typed, setTyped] = useState("");
  const found = of.filter((p) => textHas(p.name, typed.trim()));
  return (
    <>
      {of.length > 8 ? <SearchField value={typed} onChange={setTyped} placeholder="Find a player" /> : null}
      {found.length > 0 ? <List>{found.slice(0, SHOWN).map(row)}</List> : <T c="muted" center style={{ padding: 16 }}>{of.length > 0 ? "Nobody of this name" : none}</T>}
      {found.length > SHOWN ? <T v="small" c="muted" center>{`${found.length - SHOWN} more: type a name`}</T> : null}
    </>
  );
}

function Place({ now, onClose }: PageOf) {
  const { auction: { rules }, sum, live } = now;
  const { ask, said } = useAsk(now, onClose);
  const [player, setPlayer] = useState<PoolPlayer | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [typed, setTyped] = useState("0");
  if (!player) {
    const unsold = sum.unsold.map((u) => u.player);
    return (
      <Names
        of={[...sum.waiting, ...unsold]} none="Everybody is in a team"
        row={(p) => <Row key={p.id} testID={`place-${p.name}`} title={p.name} note={[unsold.includes(p) && "Unsold", describePlayer(rules, p)].filter(Boolean).join(" · ")} lead={<Avatar name={p.name} url={p.avatar_url} size={36} />} onPress={() => setPlayer(p)} />}
      />
    );
  }
  const who = <Row chosen title={player.name} note="Tap to change" lead={<Avatar name={player.name} url={player.avatar_url} size={36} />} onPress={() => setPlayer(null)} />;
  const to = sum.teams.find((t) => t.team.id === teamId);
  if (!to) {
    return (
      <>
        <List>{who}</List>
        <T v="label">To which team?</T>
        <List>
          {sum.teams.map(({ team, standing }) => {
            const no = placeRefusal(now, team.id, player, 0);
            return <Row key={team.id} testID={`to-${team.name}`} title={team.name} note={no ? shortRefusal(no) : purseSaid(standing, rules)} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />} onPress={no ? undefined : () => setTeamId(team.id)} />;
          })}
        </List>
      </>
    );
  }
  const price = typedAmount(typed);
  // Once it is done the team has one more: that is no reason against it.
  const no = now.busy === "assign" ? null : placeRefusal(now, to.team.id, player, price);
  const ends = undoEnds(live);
  return (
    <>
      <List>
        {who}
        <Row chosen title={to.team.name} note="Tap to change" lead={<Crest name={to.team.name} short={to.team.short_name} url={to.team.logo_url} size={36} />} onPress={() => setTeamId(null)} />
      </List>
      <Field
        testID="place-price" label={`Price (${unitSuffix(rules)})`} value={typed} onChangeText={setTyped} selectTextOnFocus keyboardType="number-pad" maxLength={14} returnKeyType="done"
        error={no && auctionMessage(no)} hint={amountHint(typed, rules) ?? reachSaid(to.standing, rules)}
      />
      {ends ? <T v="small" c="muted">{ends}</T> : null}
      <Key now={now} sends="assign" said={said} label={price ? `Place them for ${amountOf(price, rules)}` : "Place them"} doing="Placing" disabled={no !== null} onPress={() => ask({ type: "assign", player_id: player.id, team_id: to.team.id, price: price ?? 0 })} />
    </>
  );
}

function PutBack({ now, onClose }: PageOf) {
  const { auction: { rules, teams, squads_synced_at }, pool, results, live } = now;
  const { ask, said } = useAsk(now, onClose);
  const [sale, setSale] = useState<Sale | null>(null);
  const teamOf = ({ team_id }: Sale) => teams.find((t) => t.id === team_id)?.name ?? "their team";
  if (!sale) {
    return (
      <Names
        // Who was sold last is the likeliest.
        of={(results?.sales ?? []).map((s) => ({ ...s, id: s.player_id })).reverse()} none="Nobody is in a team yet"
        row={(s) => <Row key={s.id} testID={`back-${s.name}`} title={s.name} note={`${teamOf(s)} · ${priceOf(s, rules)}`} lead={<Avatar name={s.name} url={pool?.players.find((p) => p.id === s.id)?.avatar_url} size={36} />} onPress={() => setSale(s)} />}
      />
    );
  }
  const ends = undoEnds(live, sale.player_id);
  return (
    <>
      <T v="heading">{sale.name}</T>
      <T c="muted">{putBackSaid(sale, teamOf(sale), rules, squads_synced_at !== null)}</T>
      {ends ? <T c="muted">{ends}</T> : null}
      <Key now={now} sends="release" said={said} label="Put them back" doing="Putting them back" onPress={() => ask({ type: "release", player_id: sale.player_id })} />
      <Button wide look="ghost" label="Somebody else" onPress={() => setSale(null)} />
    </>
  );
}

const SCREENS: readonly (readonly [AuctionScreen, string])[] = [["auto", "Follow the auction"], ["lot", "The player"], ["purses", "What each team has left"], ["squads", "The squads"]];

function BigScreen({ now }: PageOf) {
  const { live, busy, line } = now;
  const { ask, said } = useAsk(now);
  const link = bigScreenUrl(now.id);
  return (
    <>
      <List><Row testID="screen-link" icon={Share2} title="Send its link" note={link.replace(/^https?:\/\//, "")} onPress={() => void Share.share({ message: link }).catch(() => undefined)} /></List>
      {live ? (
        <>
          <T v="label">What it shows</T>
          <List>
            {SCREENS.map(([screen, title]) => <Row key={screen} testID={`screen-${screen}`} title={title} chosen={live.screen === screen} disabled={busy !== null || line === "none"} onPress={() => ask({ type: "screen", screen })} />)}
          </List>
          <Said of={said} />
        </>
      ) : null}
    </>
  );
}

function Finish({ now, onClose }: PageOf) {
  const { ask, said } = useAsk(now, onClose);
  return (
    <>
      <T c="muted">{finishSaid(now.sum.waiting.length, shortSquads(now.sum.teams, now.auction.rules))}</T>
      <Key now={now} sends="finish" said={said} label="Finish it" doing="Finishing" onPress={() => ask({ type: "finish" })} />
      <Button wide look="ghost" label="Not yet" onPress={onClose} />
    </>
  );
}

function Remove({ now: { id, pool }, onClose }: PageOf) {
  const queries = useQueryClient();
  const navigation = useNavigation();
  const { send, busy } = useSend();
  const gone = () => {
    toast.success("The auction is removed");
    // The way here goes at once, and one can be held again.
    queries.setQueryData<TournamentPage | null>(tournamentKey(id), (d) => d && { ...d, tournament: { ...d.tournament, auction_status: null } });
    if (navigation.isFocused()) toTournament(id);
  };
  return (
    <>
      <T c="muted">{removeSaid(pool?.players.length ?? 0)}</T>
      <Button testID="remove-auction" wide look="danger" label={busy === "remove" ? "Removing" : "Remove it"} busy={busy === "remove"} disabled={busy !== null} onPress={() => void send("remove", () => removeAuction(id), gone)} />
      <Button wide look="ghost" label="Keep it" onPress={onClose} />
    </>
  );
}

/** For a practice round or a false start. Done, the auctioneer's page is the one before the start, and this sheet is gone with the other. */
function StartOver({ now, onClose }: PageOf) {
  const { send, busy } = useSend();
  const over = (_: unknown, there: boolean) => {
    toast.success("The auction is as it was before the start");
    if (there) onClose();
  };
  // Its answer got lost, or another organiser did it: there is nothing left to ask.
  useWhen(now.status === "setup", onClose);
  return (
    <>
      {overSaid(now).map((line) => <T key={line} c="muted">{line}</T>)}
      <Button testID="start-over" wide look="danger" label={busy === "over" ? "Starting over" : "Start over"} busy={busy === "over"} disabled={busy !== null} onPress={() => void send("over", () => resetAuctionBidding(now.id), over)} />
      <Button wide look="ghost" label="Keep it" onPress={onClose} />
    </>
  );
}

/** What did not go in stays to be read; all of it in, the sheet is done. */
function CopySquads({ now, onClose }: PageOf) {
  const { send, busy } = useSend();
  const [left, setLeft] = useState<string[]>([]);
  // The server asks the same of it as of a trade.
  const waits = tradeWaits(now);
  const copied = ({ data }: Awaited<ReturnType<typeof copyAuctionSquads>>, there: boolean) => {
    const said = copiedSaid(data!);
    if (said.done) toast.success(said.done);
    setLeft(said.left);
    if (there && said.left.length === 0) onClose();
    if (!there && said.left.length > 0) toast.error(said.left.join(" "));
  };
  return (
    <>
      <T c="muted">Everybody the auction gave a team joins its squad. Nobody else in a squad is touched, and you can do it again after a change.</T>
      {left.map((l) => <T key={l} c="danger" accessibilityLiveRegion="polite">{l}</T>)}
      {waits && busy !== "squads" ? <T v="small" c="muted" accessibilityLiveRegion="polite">{waits}</T> : null}
      <Button testID="copy-squads" wide label={busy === "squads" ? "Putting them in" : "Put them in"} busy={busy === "squads"} disabled={waits !== null || busy !== null} onPress={() => void send("squads", () => copyAuctionSquads(now.id), copied)} />
      <Button wide look="ghost" label={left.length ? "Close" : "Not now"} onPress={onClose} />
    </>
  );
}
