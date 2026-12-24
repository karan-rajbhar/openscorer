import { ArrowLeftRight } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { toast } from "@/bridge/toast";
import { requestIds } from "@/data/one-request";
import { useSend } from "@/tournaments/send";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Dock } from "@/ui/dock";
import { Field, SearchField } from "@/ui/field";
import { List, Row, SectionTitle } from "@/ui/list";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { recordAuctionTrade } from "~/app/tournaments/auction-actions";
import { auctionMessage } from "~/lib/auction/errors";
import { amountHint, typedAmount, unitSuffix } from "~/lib/auction/format";
import { isAmount } from "~/lib/auction/rules";
import { describePlayer, shortSquads, summarise, type TeamSummary } from "~/lib/auction/summary";
import { MAX_TRADE_NOTE } from "~/lib/auction/trade";
import type { AuctionRules, ResultsDoc } from "~/lib/auction/types";
import { textHas } from "~/lib/utils";
import { undoEnds } from "./sheet-words";
import { Squads } from "./squads";
import { Tick } from "./tick";
import { dealKey, dealOf, tradesSoFar, tradeWaits, type Deal, type Trading } from "./trade-words";
import type { LiveAuction } from "./use-live-auction";
import { useWhen } from "./use-when";
import { priceOf, purseSaid } from "./words";

/** Outside the page: opened again after a lost answer, it asks for the same trade and not for a second one. */
const requests = requestIds();

type Chosen = Omit<Trading, "a" | "b">;
const NOTHING: Chosen = { out: {}, payer: "", typed: "", note: "" };

/** The trade as it was read back, until the next one. */
interface Asked {
  open: boolean;
  key: string;
  /** Its id for the server. Empty: it is done. */
  request: string;
  deal: Deal;
  /** What it was made of. */
  chosen: Chosen;
}

/** Two teams exchange players, once the bidding is over or between two players of it: whom for whom, and what one pays on top. */
export function Trade({ now: heard }: { now: LiveAuction }) {
  /** The results with the last trade in them, and those it was made of. */
  const [own, setOwn] = useState<{ results: ResultsDoc; of: ResultsDoc | null } | null>(null);
  // Until the documents bring anything newer: whoever does not see it among the trades so far makes it again.
  const now = own?.of === heard.results ? { ...heard, results: own.results, sum: summarise(heard.auction, heard.pool, own.results, heard.live) } : heard;
  const { id, sum, status, live, results, auction: { rules } } = now;
  const { busy, send } = useSend(`${id} trade`);
  const [two, setTwo] = useState<readonly string[]>([]);
  const [chosen, setChosen] = useState(NOTHING);
  const [asked, setAsked] = useState<Asked | null>(null);

  // In the auction's order, whichever was tapped first: asked for again after a lost answer it is the same trade.
  const [one, other] = sum.teams.length === 2 ? sum.teams : sum.teams.filter((t) => two.includes(t.team.id));
  const deal = one && other ? dealOf(now, { ...chosen, a: one.team.id, b: other.team.id }) : null;
  const key = deal && dealKey(id, deal.input);
  const waits = tradeWaits(now);

  // Until its answer is there it stays as it is: "recorded" would be read of whatever it was changed to.
  const close = () => { if (busy === null) setAsked((was) => was && { ...was, open: false }); };
  const made = (sent: string, said = "The trade is recorded") => {
    requests.done(sent);
    toast.success(said);
    setAsked((was) => was && { ...was, open: false, request: "" });
    setTwo([]);
    setChosen(NOTHING);
  };
  // Its answer got lost, and it is there all the same.
  const there = busy === null && asked !== null && results?.trades.some((t) => t.id === asked.request) === true;
  useWhen(there, () => { if (asked) made(asked.key, chosen === asked.chosen ? undefined : "The trade is recorded as you first sent it, without your change"); });
  // Another organiser has moved one of them.
  const changed = busy === null && !there && asked?.open === true && key !== asked.key;
  useWhen(changed, () => {
    toast.error("The squads have changed. Look at the trade again");
    close();
  });

  // As it is now, and as it was read while it is on its way: by then the players have moved.
  const shown = busy === null && key === asked?.key ? deal : asked?.deal;
  const record = ({ key: sent, request, deal: { input } }: Asked) => void send("trade", () => recordAuctionTrade(id, input, request), () => {
    setOwn({ results: shown!.next!, of: heard.results });
    made(sent);
  }, true);
  const short = status === "finished" && shown?.after ? shortSquads(shown.after.teams, rules) : null;
  const why = waits ?? shown?.no.join("\n") ?? "";
  return (
    <>
      <Screen key={deal ? "trade" : "teams"} contentContainerStyle={{ paddingBottom: 16 }}>
        {one && other ? (
          <>
            {sum.teams.length > 2 ? <List><Row testID="other-teams" icon={ArrowLeftRight} title={`${one.team.name} and ${other.team.name}`} titleLines={0} note="Tap for other teams" onPress={() => { setTwo([]); setChosen({ ...chosen, payer: "", typed: "" }); }} /></List> : null}
            <WhomForWhom teams={[one, other]} rules={rules} chosen={chosen} onChange={(more) => setChosen({ ...chosen, ...more })} />
          </>
        ) : <WhichTeams teams={sum.teams} rules={rules} two={two} onTwo={setTwo} />}
        <SoFar now={now} />
      </Screen>
      {deal ? (
        <Dock problem={deal.no.join("\n")}>
          {waits ? <T v="small" c="muted" center>{waits}</T> : null}
          <Button testID="look-over" wide label={deal.missing ?? "Look it over"} disabled={waits !== null || deal.missing !== null || deal.no.length > 0} onPress={() => setAsked({ open: true, key: key!, request: requests.of(key!), deal, chosen })} />
        </Dock>
      ) : null}
      <Sheet
        open={asked?.open === true && !changed && !there} onClose={close} title="Record this trade?"
        footer={
          <>
            {why ? <T v="small" c="danger" accessibilityLiveRegion="polite">{why}</T> : null}
            <Button testID="record-trade" wide label={busy === null ? "Record it" : "Recording"} busy={busy !== null} disabled={why !== ""} onPress={() => asked && record(asked)} />
            <Button wide look="ghost" label="Change it" disabled={busy !== null} onPress={close} />
          </>
        }
      >
        <View style={{ gap: 4 }}>{shown?.lines.map((line) => <T key={line}>{line}</T>)}</View>
        {shown?.after ? <><T v="label">After it</T><Squads sum={shown.after} rules={rules} status="finished" /></> : null}
        <T v="small" c="muted">{[short, undoEnds(live), "A trade cannot be undone, only traded back."].filter(Boolean).join(" ")}</T>
      </Sheet>
    </>
  );
}

function WhichTeams({ teams, rules, two, onTwo }: { teams: TeamSummary[]; rules: AuctionRules; two: readonly string[]; onTwo: (two: readonly string[]) => void }) {
  return (
    <>
      <SectionTitle title="Which two teams?" />
      <List>
        {teams.map(({ team, standing }) => {
          const on = two.includes(team.id);
          return (
            <Row
              key={team.id} testID={`team-${team.name}`} title={team.name} note={purseSaid(standing, rules)} chosen={on} end={<Tick on={on} />}
              lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />} onPress={() => onTwo(on ? two.filter((t) => t !== team.id) : [...two, team.id])}
            />
          );
        })}
      </List>
    </>
  );
}

function WhomForWhom({ teams, rules, chosen, onChange }: { teams: [TeamSummary, TeamSummary]; rules: AuctionRules; chosen: Chosen; onChange: (more: Partial<Chosen>) => void }) {
  const { out, payer, typed, note } = chosen;
  const [query, setQuery] = useState("");
  const pays = teams.find((t) => t.team.id === payer);
  return (
    <>
      {teams.some((t) => t.players.length > 8) ? <SearchField value={query} onChange={setQuery} placeholder="Find a player" /> : null}
      {teams.map(({ team, players }) => {
        const goes = out[team.id] ?? [];
        // Who is ticked stays in sight.
        const found = players.filter((p) => goes.includes(p.id) || textHas(p.name, query.trim()));
        const tick = (p: string) => onChange({ out: { ...out, [team.id]: goes.includes(p) ? goes.filter((g) => g !== p) : [...goes, p] } });
        return (
          <View key={team.id} style={{ gap: 10 }}>
            <SectionTitle title={`${team.name} gives`} />
            {found.length === 0 ? <T c="muted">{players.length ? "Nobody of this name" : "It has no players"}</T> : (
              <List>
                {found.map((p) => (
                  <Row
                    key={p.id} testID={`give-${p.name}`} title={p.name} note={[priceOf(p, rules), describePlayer(rules, p.player)].filter(Boolean).join(" · ")} chosen={goes.includes(p.id)} end={<Tick on={goes.includes(p.id)} />}
                    lead={<Avatar name={p.name} url={p.player?.avatar_url} size={36} />} onPress={() => tick(p.id)}
                  />
                ))}
              </List>
            )}
          </View>
        );
      })}
      <Choices label={rules.unit === "money" ? "Money on top" : "Points on top"} items={teams.map(({ team }) => [team.id, `${team.name} pays`] as const)} value={payer} onChange={(team) => onChange({ payer: team })} />
      {pays ? (
        <Field
          testID="trade-amount" label={`How much (${unitSuffix(rules)})`} value={typed} onChangeText={(text) => onChange({ typed: text })} selectTextOnFocus keyboardType="number-pad" maxLength={14} returnKeyType="done"
          error={typed.trim() && !isAmount(typedAmount(typed)) ? auctionMessage("bad_amount") : null} hint={amountHint(typed, rules)}
        />
      ) : null}
      <Field testID="trade-note" label="A note, if you like" value={note} onChangeText={(text) => onChange({ note: text })} maxLength={MAX_TRADE_NOTE} returnKeyType="done" />
    </>
  );
}

/** Nobody can take one back: what was recorded stays to be read, also after an answer that got lost. */
function SoFar({ now }: { now: LiveAuction }) {
  const trades = tradesSoFar(now);
  return trades.length > 0 ? (
    <>
      <SectionTitle title="Trades so far" />
      <List>{trades.map((t) => <Row key={t.id} title={t.title} titleLines={0} note={t.note} noteLines={0} />)}</List>
    </>
  ) : null;
}
