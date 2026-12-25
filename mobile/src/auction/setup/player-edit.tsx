import { ArrowRightLeft, LogOut, Tag, UserRound, UserRoundSearch, UserX } from "lucide-react-native";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { FoundRow, SearchNote } from "@/teams/found-players";
import { useSend } from "@/tournaments/send";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Choices } from "@/ui/choices";
import { Field, SearchField } from "@/ui/field";
import { go } from "@/ui/go";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { addAuctionPlayers, mergeAuctionPlayer, placeAuctionPlayer, removeAuctionPlayer, unplaceAuctionPlayer, updateAuctionPlayer } from "~/app/tournaments/auction-actions";
import { useAim } from "~/components/auction/use-aim";
import { auctionMessage, shortRefusal } from "~/lib/auction/errors";
import { amountHint, typedAmount, unitSuffix } from "~/lib/auction/format";
import { isAmount, tooDear } from "~/lib/auction/rules";
import { categoryOf, describePlayer, statsLine } from "~/lib/auction/summary";
import type { PoolPlayer } from "~/lib/auction/types";
import { usePlayerSearch } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE, whyNotDone } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import { foundPlayerHint, typedHandle, type FoundPlayer } from "~/lib/player-search";
import { placeOf } from "../board-words";
import type { LiveAuction } from "../use-live-auction";
import { amountOf, purseSaid, reachSaid } from "../words";
import { useSendPlayers, type Club } from "./add-parts";
import { mayOf, mergeSaid, placeWhy, priceSaid, usualPrice, type May } from "./players-words";

/** `keeper`: who one that was put in as new turns out to be. */
type Step = { at: "player" | "price" | "place" | "find" | "out" } | { at: "merge"; keeper: FoundPlayer };

const PLAYER: Step = { at: "player" };
const UNDO_MS = 6_000;

interface StepOf extends ReturnType<typeof useSendPlayers> {
  now: LiveAuction;
  club: Club | null | undefined;
  player: PoolPlayer;
  may: May;
  /** For what cannot be taken back: only a tap that was meant for it. */
  sure: (go: () => void) => () => void;
  onStep: (step: Step) => void;
  onClose: () => void;
}

interface EditOf extends Pick<StepOf, "now" | "club"> {
  /** Whose sheet is open. */
  id: string | null;
  /** Closes theirs, and nobody else's: a late answer may find another one open. */
  onClose: (id: string) => void;
}

/** One of the players, by their id: what they are to the auction, and what can be done about it just now. */
export function PlayerEdit({ now, club, id, onClose }: EditOf) {
  const sends = useSendPlayers(now.id);
  const { busy } = sends;
  const there = now.pool?.players.find((p) => p.id === id) ?? null;
  // On its way down it still shows whom it was about.
  const [last, setLast] = useState(there);
  if (there && there !== last) setLast(there);
  const [step, setStep] = useState(PLAYER);
  const [was, setWas] = useState(id);
  if (was !== id) {
    setWas(id);
    if (id !== null) setStep(PLAYER);
  }
  // A question comes up under the finger that asked for it: a second tap of a hasty one is no answer.
  const aim = useAim(`${id} ${step.at}`);
  const sure = (go: () => void) => () => { if (aim.mayGo() === "go") go(); };

  // Somebody else has taken them out. What this sheet did itself it says itself.
  const gone = id !== null && !there && busy !== "out" && busy !== "merge";
  const name = last?.name;
  useEffect(() => {
    if (!gone || id === null) return;
    toast(`${name ?? "This player"} is no longer in the auction`);
    onClose(id);
  }, [gone, id, name, onClose]);

  const player = there ?? last;
  // There from the start, and closed: one that is mounted open does not slide up on Android.
  if (!player) return <Sheet open={false} onClose={() => undefined} title="">{null}</Sheet>;
  const may = mayOf(now, player);
  // The auction may start, or bring them up, while this is asked: then it is no longer a question.
  const can = { player: true, price: may.price, place: may.place || busy === "place", find: may.merge, merge: may.merge || busy === "merge", out: may.out || busy === "out" };
  const close = () => onClose(player.id);
  const { title, note, tall, body } = shownOf(can[step.at] ? step : PLAYER, { ...sends, now, club, player, may, sure, onStep: setStep, onClose: close });
  return <Sheet open={id !== null && there !== null} onClose={close} title={title} note={note} tall={tall}>{body}</Sheet>;
}

function shownOf(step: Step, of: StepOf): { title: string; note?: string; tall?: boolean; body: ReactNode } {
  const { name } = of.player;
  switch (step.at) {
    case "player": return { title: name, note: placeOf(of.player, of.now).said, body: <Player {...of} /> };
    case "price": return { title: `Base price of ${name}`, note: "Where the bidding for them starts", body: <Price {...of} /> };
    case "place": return { title: `Place ${name} in a team`, note: "Without a bid: a captain, or somebody the team keeps", tall: true, body: <Place {...of} /> };
    case "find": return { title: `Who is ${name}?`, note: "They were put in as new. Find the page they have already.", tall: true, body: <Find {...of} /> };
    case "merge": return { title: `Are ${name} and ${step.keeper.name} one person?`, body: <Merge {...of} keeper={step.keeper} /> };
    case "out": return { title: `Take ${name} out?`, body: <Out {...of} /> };
  }
}

/** No category's id has a space in it. */
const NO_CATEGORY = "no category";

function Player({ now, player: stored, may, send, busy, onStep, onClose }: StepOf) {
  const colors = useColors();
  const { id, auction: { rules } } = now;
  /** Tapped, and shown until the document says something else than it did then. */
  const [tapped, setTapped] = useState<{ was: string | null; to: string | null } | null>(null);
  if (tapped && stored.category_id !== tapped.was) setTapped(null);
  const player = tapped ? { ...stored, category_id: tapped.to } : stored;
  const { name } = player;
  const { team } = may;
  const about = describePlayer(rules, player);
  const wait = (what: string) => (busy === what ? <ActivityIndicator color={colors.brand} /> : <View />);

  const intoCategory = (value: string) => {
    // A tap on the one they are in takes nothing back.
    if (!value || busy !== null) return;
    const to = value === NO_CATEGORY ? null : value;
    setTapped({ was: stored.category_id, to });
    void send("category", async () => {
      const answer = await updateAuctionPlayer(id, player.id, { category_id: to }).catch((e) => ({ error: whyNotDone(e) }));
      if (answer.error) setTapped(null);
      return answer;
    }, undefined, true);
  };
  /** Over the page for a while. By a name of its own, as it may be tapped while something else is on its way; and lost on a weak line it is offered again. */
  const { send: sendBack } = useSend(`${id} back ${stored.id}`);
  const undoOf = (work: () => Promise<{ error: string | null }>, done: string) => {
    const action = { label: "Undo", onClick: () => void sendBack("back", async () => ({ no: (await work().catch((e) => ({ error: whyNotDone(e) }))).error }), ({ no }) => {
      if (no) toast.error(no, no.endsWith(NETWORK_ERROR_MESSAGE) ? { action } : {});
      else toast.success(done);
    }, true) };
    return { duration: UNDO_MS, action };
  };
  const outOfTeam = ({ id: teamId, name: teamName, price }: NonNullable<May["team"]>) => void send("unplace", () => unplaceAuctionPlayer(id, player.id), () => {
    onClose();
    toast.success(`${name} is out of ${teamName}`, undoOf(() => placeAuctionPlayer(id, player.id, teamId, price), `${name} is back in ${teamName}`));
  }, true);
  /** As they were: added again they have no category and no price of their own. */
  const putBack = async () => {
    const { data, error } = await addAuctionPlayers(id, [player.id]);
    if (!data) return { error };
    if (data.skipped[0]) return { error: data.skipped[0].reason };
    const { category_id, base_price } = player;
    if (category_id === null && base_price === null) return { error: null };
    const { error: no } = await updateAuctionPlayer(id, player.id, { category_id, base_price }).catch((e) => ({ error: whyNotDone(e) }));
    return { error: no && `${name} is back, but without the category and price they had. ${no}` };
  };
  const takeOut = () => {
    // The mark that they are new does not come back: that is asked about first.
    if (player.added_new) return onStep({ at: "out" });
    void send("out", () => removeAuctionPlayer(id, player.id), () => {
      onClose();
      toast.success(`${name} is out of the auction`, undoOf(putBack, `${name} is back in the auction`));
    }, true);
  };

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Avatar name={name} url={player.avatar_url} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          {about ? <T>{about}</T> : null}
          <T v="small" c="muted">{statsLine(player)}</T>
        </View>
      </View>
      {rules.categories.length === 0 || !may.price ? null : may.category ? (
        <List><Row title={categoryOf(rules, player.category_id)?.name ?? "No category"} note={may.category} /></List>
      ) : (
        // Pale and at rest while something is on its way, as the rows are.
        <View pointerEvents={busy === null ? "auto" : "none"} style={{ opacity: busy === null ? 1 : 0.45 }}>
          <Choices label="Category" items={[...rules.categories.map((c) => [c.id, c.name] as const), [NO_CATEGORY, "No category"]]} value={categoryOf(rules, player.category_id)?.id ?? NO_CATEGORY} onChange={intoCategory} />
        </View>
      )}
      {rules.categories.length && may.undo ? <T v="small" c="muted">{may.undo}</T> : null}
      <List>
        {may.price ? <Row testID="edit-price" icon={Tag} title="Base price" note={priceSaid(rules, player)} noteLines={0} disabled={busy !== null} onPress={() => onStep({ at: "price" })} /> : null}
        {may.place ? <Row testID="edit-place" icon={ArrowRightLeft} title="Place in a team" note="A captain, or somebody a team keeps" noteLines={0} disabled={busy !== null} onPress={() => onStep({ at: "place" })} /> : null}
        {may.unplace && team ? <Row testID="edit-unplace" icon={LogOut} title={`Take out of ${team.name}`} note={team.price > 0 ? `The team gets ${amountOf(team.price, rules)} back` : null} end={wait("unplace")} disabled={busy !== null} onPress={() => outOfTeam(team)} /> : null}
        {may.merge ? <Row testID="edit-merge" icon={UserRoundSearch} title="Already on OpenScorer?" note="Find the page they have" disabled={busy !== null} onPress={() => onStep({ at: "find" })} /> : null}
        <Row testID="edit-page" icon={UserRound} title="Their page" onPress={() => { onClose(); go(`/players/${player.id}`); }} />
      </List>
      {may.out ? <List><Row testID="edit-out" icon={UserX} danger title="Take out of the auction" end={wait("out")} disabled={busy !== null} onPress={takeOut} /></List> : null}
      {may.first ? <T v="small" c="muted">{may.first}</T> : null}
    </>
  );
}

function Price({ now, player, send, busy, onClose }: StepOf) {
  const { rules } = now.auction;
  const [typed, setTyped] = useState(player.base_price === null ? "" : String(player.base_price));
  const usual = amountOf(usualPrice(rules, player), rules);
  const price = typed.trim() ? typedAmount(typed) : null;
  const wrong = !typed.trim() ? null : !isAmount(price) ? "Enter a whole amount above 0" : price === player.base_price ? null : tooDear(price, rules);
  const save = () => void send("price", () => updateAuctionPlayer(now.id, player.id, { base_price: price }), () => {
    onClose();
    toast.success(`${player.name} starts at ${price === null ? `the usual ${usual}` : amountOf(price, rules)}`);
  }, true);
  return (
    <>
      <Field
        testID="own-price" label={`A price of their own (${unitSuffix(rules)})`} value={typed} onChangeText={setTyped} autoFocus selectTextOnFocus keyboardType="number-pad" maxLength={14} returnKeyType="done"
        error={wrong} hint={amountHint(typed, rules) ?? `Empty: ${usual}, the usual one`}
      />
      <Button testID="save-price" wide label={busy === "price" ? "Saving" : "Save"} busy={busy === "price"} disabled={wrong !== null || busy !== null} onPress={() => (price === player.base_price ? onClose() : save())} />
    </>
  );
}

function Place({ now, player, send, busy, onClose }: StepOf) {
  const { auction: { rules }, sum } = now;
  const [teamId, setTeamId] = useState<string | null>(null);
  const [typed, setTyped] = useState("0");
  const to = sum.teams.find((t) => t.team.id === teamId);
  if (!to) {
    if (sum.teams.length === 0) return <T c="muted" center style={{ padding: 16 }}>No team is in the auction yet. They come in under Teams and owners.</T>;
    return (
      <List>
        {sum.teams.map(({ team, standing }) => {
          const no = placeWhy(now, team.id, player, 0);
          return <Row key={team.id} testID={`to-${team.name}`} title={team.name} note={no ? shortRefusal(no) : purseSaid(standing, rules)} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />} onPress={no ? undefined : () => setTeamId(team.id)} />;
        })}
      </List>
    );
  }
  const { team, standing } = to;
  const price = typedAmount(typed);
  // Once it is done the team has one more: that is no reason against it.
  const no = busy === "place" ? null : placeWhy(now, team.id, player, price);
  const place = () => void send("place", () => placeAuctionPlayer(now.id, player.id, team.id, price ?? 0), () => {
    onClose();
    toast.success(`${player.name} is in ${team.name}`);
  }, true);
  return (
    <>
      <List><Row chosen title={team.name} note="Tap to change" lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={36} />} disabled={busy !== null} onPress={() => setTeamId(null)} /></List>
      <Field
        testID="place-price" label={`Price (${unitSuffix(rules)})`} value={typed} onChangeText={setTyped} selectTextOnFocus keyboardType="number-pad" maxLength={14} returnKeyType="done"
        error={no && auctionMessage(no)} hint={amountHint(typed, rules) ?? reachSaid(standing, rules)}
      />
      <Button testID="do-place" wide label={busy === "place" ? "Placing" : price ? `Place them for ${amountOf(price, rules)}` : "Place them"} busy={busy === "place"} disabled={no !== null || busy !== null} onPress={place} />
    </>
  );
}

/** Begins with their own name: the real one usually shares it. */
function Find({ now, club, player, onStep }: StepOf) {
  const [typed, setTyped] = useState(player.name);
  const name = typed.trim().replace(/\s+/g, " ");
  const isWord = (typedHandle(name) ?? name).length > 1;
  const clubId = club?.id;
  const find = useCallback((q: string) => lookUpPlayers(q, { clubId }), [clubId]);
  const search = usePlayerSearch(isWord ? name : "", find);
  const found = search.players.filter((p) => p.id !== player.id);
  const there = new Set(now.pool?.players.map((p) => p.id));
  return (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Name or @username" />
      {found.length ? <List>{found.slice(0, 20).map((p) => <FoundRow key={p.id} player={p} hint={[there.has(p.id) ? "In the auction too" : null, foundPlayerHint(p)].filter(Boolean).join(" · ")} onPress={() => onStep({ at: "merge", keeper: p })} />)}</List> : null}
      {isWord ? <SearchNote search={search} typed={name} found={found.length} besides={found.length < search.players.length} /> : null}
    </>
  );
}

function Merge({ now, player, keeper, send, busy, sure, onStep, onClose }: StepOf & { keeper: FoundPlayer }) {
  // As it was when it was asked: once it is done, the one who stays is always there.
  const [both] = useState(() => now.pool?.players.some((p) => p.id === keeper.id) === true);
  const merge = () => void send("merge", () => mergeAuctionPlayer(now.id, player.id, keeper.id), ({ data }) => {
    onClose();
    toast.success(`${player.name} is ${data!.name} from now on`);
  }, true);
  return (
    <>
      <List><Row title={keeper.name} note={foundPlayerHint(keeper)} noteLines={0} lead={<Avatar name={keeper.name} url={keeper.photo} size={36} />} /></List>
      <T>{mergeSaid(player.name, keeper.name, both)}</T>
      <Button testID="do-merge" wide look="danger" label={busy === "merge" ? "Putting them together" : "Yes, put them together"} busy={busy === "merge"} disabled={busy !== null} onPress={sure(merge)} />
      <Button wide look="ghost" label="Choose someone else" disabled={busy !== null} onPress={() => onStep({ at: "find" })} />
    </>
  );
}

/** Asked once, as it cannot be taken back whole. */
function Out({ now, player, send, busy, sure, onStep, onClose }: StepOf) {
  const takeOut = () => void send("out", () => removeAuctionPlayer(now.id, player.id), () => {
    onClose();
    toast.success(`${player.name} is out of the auction`);
  }, true);
  return (
    <>
      <T c="muted">Their category and price go with them. The page made for them stays on OpenScorer: to have them back, find them there by name.</T>
      <Button testID="do-out" wide look="danger" label={busy === "out" ? "Taking them out" : "Take them out"} busy={busy === "out"} disabled={busy !== null} onPress={sure(takeOut)} />
      <Button wide look="ghost" label="Keep them" disabled={busy !== null} onPress={() => onStep(PLAYER)} />
    </>
  );
}
