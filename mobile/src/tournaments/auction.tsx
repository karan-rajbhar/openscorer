import { ChevronDown, ChevronUp, Gavel } from "lucide-react-native";
import { Fragment, useState } from "react";
import { Platform, View } from "react-native";
import { SITE_URL } from "@/bridge/env";
import type { TournamentPage } from "@/data/tournament";
import { openSitePage } from "@/links/site-page";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card, Divider } from "@/ui/card";
import { Chip } from "@/ui/chip";
import { go } from "@/ui/go";
import { List, Row, SectionTitle } from "@/ui/list";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { radius, useColors } from "@/ui/theme";
import { useAuction, type AuctionSnapshot } from "~/components/auction/use-auction";
import { formatAmount } from "~/lib/auction/format";
import { categoryOf, describePlayer, summarise, type SquadPlayer, type TeamSummary } from "~/lib/auction/summary";
import type { AuctionDoc, AuctionRules, AuctionStatus, LiveLot, PoolPlayer } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { countsOf, lastSaid, priceOf } from "./auction-words";
import { tournamentUrl } from "./share";

/** The player auction as anybody follows it. It is set up and run on the website. */
export function Auction({ d, organiser, refetch }: { d: TournamentPage; organiser: boolean; refetch: () => Promise<unknown> }) {
  const { id, auction_status } = d.tournament;
  // On an iPhone the site lies over the app, which does not come back from anywhere when it closes.
  const openSite = (url: string) => void openSitePage(url).then(() => (Platform.OS === "ios" ? refetch() : undefined));
  if (auction_status) return <Following id={id} organiser={organiser} openSite={openSite} />;
  return (
    <Empty
      icon={Gavel} title="No auction yet" note="Every team gets the same money and bids for players. You set it up and run it on the website; everyone follows it here."
      action="Set it up on the website" onAction={() => openSite(tournamentUrl(id, "auction"))}
    />
  );
}

const NOTHING = { auction: null, pool: null, results: null, live: null };

interface FollowingOf {
  id: string;
  organiser: boolean;
  openSite: (url: string) => void;
}

function Following(of: FollowingOf) {
  const now = useAuction(of.id, NOTHING);
  if (now.auction) return <Standing {...of} auction={now.auction} now={now} />;
  // The tournament has one: without a signal it was the phone's own store that answered, which is empty.
  if (now.status === "error" || now.loaded) return <CouldNotLoad what="the auction" error={new Error("offline")} onRetry={now.refresh} />;
  return <><Bone height={28} width="70%" /><Bone height={150} round={radius.lg} /><Bone height={260} round={radius.lg} /></>;
}

const STATE: Record<AuctionStatus, { label: string; tone: "live" | "warn" | "neutral" }> = {
  setup: { label: "Not started", tone: "neutral" },
  live: { label: "Live", tone: "live" },
  paused: { label: "Paused", tone: "warn" },
  finished: { label: "Finished", tone: "neutral" },
};

function Standing({ id, organiser, openSite, auction, now: { pool, results, live, status: line } }: FollowingOf & { auction: AuctionDoc; now: AuctionSnapshot }) {
  const { user } = useAuth();
  const [open, setOpen] = useState<string | null>(null);
  const { rules, teams } = auction;
  const sum = summarise(auction, pool, results, live);
  // Written with each bid, so it knows first.
  const status = live?.status ?? auction.status;
  const over = status === "finished";
  const mayBid = (status === "live" || status === "paused") && rules.owner_bidding && teams.some((t) => t.owners.some((o) => o.id === user?.id));
  const runs = organiser && !over;
  const openTab = () => openSite(tournamentUrl(id, "auction"));
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <Chip {...STATE[status]} />
        <T v="small" c="muted" figures style={{ flexShrink: 1 }}>{countsOf(sum, status)}</T>
      </View>
      {line === "error" ? <T v="small" c="warning">No connection just now: this may be a moment old.</T> : null}
      {live?.lot && !over ? <UpNow lot={live.lot} player={sum.on_block} auction={auction} />
        : live?.last && !over ? <Card style={{ padding: 16 }}><T v="strong" accessibilityLiveRegion="polite">{lastSaid(live.last, teams, rules)}</T></Card> : null}
      {mayBid ? <Button wide icon={Gavel} label="Bid on the website" onPress={() => openSite(`${SITE_URL}/tournaments/${id}/auction`)} /> : null}
      {runs ? <Button wide look={mayBid ? "outline" : "primary"} label="Run it on the website" onPress={openTab} /> : null}
      <SectionTitle title="Teams" />
      <List>
        {sum.teams.map((of) => <Squad key={of.team.id} of={of} rules={rules} open={open === of.team.id} onToggle={() => setOpen(open === of.team.id ? null : of.team.id)} />)}
      </List>
      {sum.top_buys.length > 0 ? (
        <>
          <SectionTitle title="Top buys" />
          <List>{sum.top_buys.map((buy) => <Player key={buy.id} of={buy} rules={rules} note={buy.team.name} />)}</List>
        </>
      ) : null}
      {runs ? null : <Button wide look="outline" label="Rules and more on the website" onPress={openTab} />}
    </>
  );
}

/** Who is up now, the bid, and whose it is. */
function UpNow({ lot, player, auction }: { lot: LiveLot; player: PoolPlayer | null; auction: AuctionDoc }) {
  const { rules, teams } = auction;
  const holds = teams.find((t) => t.id === lot.team_id);
  const words = describePlayer(rules, player);
  const amount = formatAmount(lot.amount ?? lot.base, rules);
  return (
    <Card onPress={() => go(`/players/${lot.player_id}`)} label={`Up now: ${lot.name}. ${holds ? `${amount} by ${holds.name}` : `Starts at ${amount}`}`} style={{ padding: 16, gap: 12 }}>
      <T v="small" c="muted" numberOfLines={1}>{["Up now", categoryOf(rules, lot.category_id)?.name].filter(Boolean).join(" · ")}</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={lot.name} url={player?.avatar_url} size={56} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="heading" numberOfLines={2}>{lot.name}</T>
          {words ? <T v="small" c="muted" numberOfLines={2}>{words}</T> : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <T v="title" figures accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{amount}</T>
        {holds ? (
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Crest name={holds.name} short={holds.short_name} url={holds.logo_url} size={26} />
            <T v="label" numberOfLines={2} style={{ flex: 1 }}>{holds.name}</T>
          </View>
        ) : <T v="small" c="muted" style={{ flex: 1 }}>to start with</T>}
      </View>
    </Card>
  );
}

function Player({ of, rules, note }: { of: SquadPlayer; rules: AuctionRules; note?: string }) {
  return (
    <Row
      title={of.name} note={note ?? describePlayer(rules, of.player)} lead={<Avatar name={of.name} url={of.player?.avatar_url} size={36} />}
      end={<T v="label" figures>{priceOf(of, rules)}</T>} onPress={() => go(`/players/${of.id}`)}
    />
  );
}

/** What a team has left to spend; opened, whom it has and for how much. */
function Squad({ of: { team, players, standing }, rules, open, onToggle }: { of: TeamSummary; rules: AuctionRules; open: boolean; onToggle: () => void }) {
  const colors = useColors();
  const Arrow = open ? ChevronUp : ChevronDown;
  return (
    <>
      <Row
        testID={`squad-${team.name}`} title={team.name} note={`${players.length} of ${rules.max_squad} players · ${formatAmount(standing.left, rules)} left`}
        lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={40} />} end={<Arrow size={20} color={colors.mutedText} />} onPress={onToggle}
      />
      {open ? (
        <View style={{ paddingLeft: 12, backgroundColor: colors.muted }}>
          {players.length ? players.map((p, i) => <Fragment key={p.id}>{i ? <Divider inset={16} /> : null}<Player of={p} rules={rules} /></Fragment>) : <T v="small" c="muted" style={{ padding: 16 }}>Nobody yet.</T>}
        </View>
      ) : null}
    </>
  );
}
