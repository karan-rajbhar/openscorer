import { Search } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { AccessibilityInfo, useWindowDimensions, View } from "react-native";
import { toast } from "@/bridge/toast";
import { SearchNote } from "@/teams/found-players";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { SearchField } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { Sheet } from "@/ui/sheet";
import { T, useTextScale } from "@/ui/text";
import { approveAuctionRegistration, rejectAuctionRegistration } from "~/app/tournaments/auction-actions";
import { registrationDetailLine } from "~/components/auction/registration-message";
import { NAMELESS, nameless, typedName } from "~/lib/auction/setup-words";
import type { AuctionRegistration, PoolPlayer } from "~/lib/auction/types";
import { useAuth } from "~/lib/auth";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { usePlayerSearch } from "~/lib/hooks/usePlayerSearch";
import type { MyPlayer } from "~/lib/my-players";
import { typedHandle } from "~/lib/player-search";
import type { LiveAuction } from "../use-live-auction";
import { findPlayers, useDecide, useFound } from "./registration-data";
import { cameOf, FULL, likely, moreSaid, MOST, queueFrom, sentAt, twinOf, twinSaid, type Likely } from "./registration-words";

interface Turn {
  open: boolean;
  /** Who waited when the sheet was opened, as on screen, and who was tapped. */
  ids: string[];
  tapped: string;
  /** Whom it is about. What they sent in does not change. */
  at: AuctionRegistration;
  /** What it asks: who they are; that, by another name; and once more, before a second one of their name or before a no. */
  view: "who" | "look" | "second" | "no";
  /** What came of the one before. */
  said: ReturnType<typeof cameOf> | null;
}

/**
 * One after the other: once it is decided about somebody, by a tap here or by
 * another organiser, the next one who waits is there by itself. After the last
 * one the sheet closes.
 */
export function useTurns(rows: AuctionRegistration[] | undefined, uid: string, over: boolean) {
  const [turn, setTurn] = useState<Turn | null>(null);
  const [end, setEnd] = useState<{ text: string; good: boolean; description: string } | null>(null);
  const queue = turn && rows ? queueFrom(rows, turn.ids, turn.tapped) : [];
  const first = over ? undefined : queue[0];
  if (turn?.open && first?.id !== turn.at.id) {
    const said = cameOf(turn.at, rows, uid);
    // Two of one name in a row look like one the tap did nothing for.
    const again = first?.name.toLowerCase() === turn.at.name.toLowerCase();
    if (first) setTurn({ ...turn, at: first, view: "who", said: again ? { ...said, text: `${said.text}. This is another one` } : said });
    else {
      setTurn({ ...turn, open: false });
      setEnd(over ? { text: "The auction is over", good: false, description: "Nobody can be added now" } : { ...said, description: "Nobody else is waiting" });
    }
  }
  useEffect(() => {
    if (end) (end.good ? toast.success : toast.info)(end.text, { description: end.description });
  }, [end]);
  return {
    turn,
    // None is left once the sheet goes, and an iPhone's is seen going.
    more: Math.max(0, queue.length - 1),
    next: queue[1]?.name ?? "",
    begin: (waiting: AuctionRegistration[], at: AuctionRegistration) => setTurn({ open: true, ids: waiting.map((r) => r.id), tapped: at.id, at, view: "who", said: null }),
    show: (view: Turn["view"]) => setTurn((now) => now && { ...now, view }),
    close: () => setTurn((now) => now && { ...now, open: false }),
  };
}

/** A tap sooner than this was meant for who, or what, was `there` before. */
const TURN_MS = 500;
function useTooSoon(there: string): () => boolean {
  const since = useRef(0);
  useEffect(() => { since.current = Date.now(); }, [there]);
  return () => Date.now() - since.current < TURN_MS;
}
const NOBODY = { open: false, at: null, view: "who", said: null } as const;

interface SheetOf { now: LiveAuction; turns: ReturnType<typeof useTurns>; clubId: string | null }

/** Who somebody is who sent in their name: a player of OpenScorer already, a new one, or nobody for this auction. */
export function RegistrationSheet({ now: { id, pool }, turns, clubId }: SheetOf) {
  const { open, at, view, said } = turns.turn ?? NOBODY;
  const uid = useAuth().user?.id ?? "";
  const { busy, decide } = useDecide(id, uid);
  // Without the player just made of this name: that one is live, and here before the answer.
  const around = { pool: (pool?.players ?? []).filter((p) => p.id !== at?.id), mine: useMyPlayers(uid) };
  /** A number was sent in: they are looked up, and made, by the name that is typed. */
  const unnamed = at !== null && nameless(at);
  const found = useFound(at && !unnamed ? at.name : "", clubId);
  // Whom the next one may be is there when they are.
  useFound(open ? turns.next : "", clubId);
  const tooSoon = useTooSoon(`${at?.id} ${view}`);
  /** For somebody new only: until the search has answered, that key was off or said something else. */
  const justFound = useTooSoon(found.status);

  if (!at) return <Sheet open={false} onClose={turns.close} title="" tall>{null}</Sheet>;
  const all = unnamed ? [] : likely(at.name, { ...around, found: found.players });
  const twin = twinOf(at.name, all);
  // Whoever is in it already can still be chosen.
  const full = around.pool.length >= MOST;
  /** What is under way: for this one its button, or the id of the player they are said to be. */
  const doing = busy && (busy.startsWith(at.id) ? busy.slice(at.id.length + 1) : "for another");
  const show = (to: Turn["view"]) => { if (!tooSoon()) turns.show(to); };
  const them = (playerId: string) => { if (!tooSoon()) decide(at, playerId, () => approveAuctionRegistration(id, at.id, { player_id: playerId }), { status: "approved", player_id: playerId }); };
  const asNew = (name?: string) => { if (!tooSoon() && !justFound()) decide(at, "new", () => approveAuctionRegistration(id, at.id, { create: true, ...(name && { name }) }), { status: "approved", player_id: at.id }); };
  const leaveOut = () => { if (!tooSoon()) decide(at, "no", () => rejectAuctionRegistration(id, at.id), { status: "rejected", player_id: null }); };

  const asks = view === "no" ? `${at.name} is not told. They can send in their name again.` : twin && twinSaid(twin);
  const footer = view === "who" ? (
    <>
      {said ? <Said key={at.id} c={said.good ? "success" : "muted"} center aloud={`${said.text}. Next: ${at.name}`}>{said.text}</Said> : null}
      {/* Waits for the search: who is on OpenScorer already is not made a second time. */}
      <Key of="new" doing={doing} disabled={full || found.status === "searching"} look={all.length ? "outline" : "primary"} label={unnamed ? "Type their name" : newSaid(all)} onPress={unnamed ? () => show("look") : twin ? () => show("second") : () => asNew()} />
      <Key of="leave-out" doing={doing} look="ghost" label="Do not add" onPress={() => show("no")} />
    </>
  ) : (
    <>
      {asks ? <Said>{asks}</Said> : null}
      {view === "no" ? <Key of="no" doing={doing} look="danger" label="Do not add" onPress={leaveOut} /> : <Key of="new" doing={doing} disabled={full} label="Yes, add as new" onPress={() => asNew()} />}
      <Key of="go-back" doing={doing} look="ghost" label="Go back" onPress={() => show("who")} />
    </>
  );
  // While they type, the keyboard leaves no room for it.
  return (
    <Sheet open={open} onClose={view === "who" ? turns.close : () => turns.show("who")} tall title={at.name} note={full ? FULL : moreSaid(turns.more)} footer={view === "look" ? undefined : footer}>
      {view === "look" ? (
        <>
          <Look around={around} clubId={clubId} doing={doing} full={full} onThem={them} onNew={unnamed ? asNew : undefined} />
          <Key of="go-back" doing={doing} look="ghost" label="Go back" onPress={() => show("who")} />
        </>
      ) : (
        <>
          <Sent of={at} />
          {unnamed ? <T>{NAMELESS}</T> : (
            <>
              {all.length ? <T v="label" c="muted">Is it one of these?</T> : null}
              <People of={all.slice(0, LOOKED)} doing={doing} full={full} onThem={them} />
              <SearchNote search={{ ...found, more: found.more || all.length > LOOKED }} typed={at.name} found={all.length} />
              <Button testID="look" size="sm" look="ghost" icon={Search} label="Find by another name" disabled={doing !== null} onPress={() => show("look")} />
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Read out as it comes: whoever cannot see the sheet is at a key, which stays where it is and means something else by now. */
function Said({ children, aloud = children, ...look }: Pick<ComponentProps<typeof T>, "c" | "center"> & { children: string; aloud?: string }) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(aloud), [aloud]);
  return <T v="small" {...look}>{children}</T>;
}

const Key = ({ of, doing, disabled = false, ...rest }: Pick<ComponentProps<typeof Button>, "label" | "look" | "disabled" | "onPress"> & { of: string; doing: string | null }) =>
  <Button {...rest} testID={of} wide busy={doing === of} disabled={disabled || doing !== null} />;

function Sent({ of: r }: { of: AuctionRegistration }) {
  const detail = registrationDetailLine(r);
  return (
    <View style={{ gap: 4 }}>
      {detail ? <T v="label">{detail}</T> : null}
      {r.note ? <T>{`"${r.note}"`}</T> : null}
      <T v="small" c="muted">{sentAt(r.created_at, new Date())}</T>
    </View>
  );
}

interface PeopleOf { doing: string | null; full: boolean; onThem: (playerId: string) => void }

/** Each with a button of its own: a finger that only meant to scroll adds nobody. */
function Person({ of: { player: p, hint, inList }, above, doing, full, onThem }: PeopleOf & { of: Likely; above: string }) {
  const { width } = useWindowDimensions();
  // Beside it there would be no room for a name.
  const under = width / useTextScale() < 340;
  // One's own teams can be late, and then they come in above who was there.
  const tooSoon = useTooSoon(above);
  const button = <Button testID={`them-${p.name}`} size="sm" look="soft" label="It is them" accessibilityHint={p.name} busy={doing === p.id} disabled={doing !== null || (full && !inList)} onPress={() => { if (!tooSoon()) onThem(p.id); }} />;
  return (
    <View>
      <Row title={p.name} titleLines={0} note={hint} noteLines={0} lead={<Avatar name={p.name} url={p.photo} size={36} />} end={under ? undefined : button} />
      {under ? <View style={{ paddingLeft: 64, paddingBottom: 12 }}>{button}</View> : null}
    </View>
  );
}

const People = ({ of, ...rest }: PeopleOf & { of: Likely[] }) =>
  of.length ? <List>{of.map((one, i) => <Person key={one.player.id} of={one} above={of.slice(0, i).map(({ player }) => player.id).join()} {...rest} />)}</List> : null;

const newSaid = (all: Likely[]): string => (all.length ? "None of them: add as new" : "Add as new");

/** As many as one looks through; the others are found by more of the name. */
const LOOKED = 20;

/** Somebody who is called otherwise on OpenScorer: by a nickname, or by their whole name. `onNew`: whoever is not there can be made by what is typed. */
function Look({ around, clubId, onNew, ...people }: PeopleOf & { around: { pool: PoolPlayer[]; mine: MyPlayer[] }; clubId: string | null; onNew?: (name: string) => void }) {
  const [typed, setTyped] = useState("");
  const name = typed.trim().replace(/\s+/g, " ");
  const isWord = (typedHandle(name) ?? name).length > 1;
  const find = useCallback((words: string) => findPlayers(words, clubId), [clubId]);
  const search = usePlayerSearch(isWord ? name : "", find);
  const all = isWord ? likely(name, { ...around, found: search.players }, true) : [];
  const called = onNew ? typedName(name) : "";
  const justFound = useTooSoon(search.status);
  return (
    <>
      <SearchField autoFocus value={typed} onChange={setTyped} placeholder="Name or @username" />
      <People of={all.slice(0, LOOKED)} {...people} />
      {isWord ? <SearchNote search={{ ...search, more: search.more || all.length > LOOKED }} typed={name} found={all.length} /> : null}
      {called ? <Key of="new" doing={people.doing} disabled={people.full || search.status === "searching"} look={all.length ? "outline" : "primary"} label={newSaid(all)} onPress={() => { if (!justFound()) onNew?.(called); }} /> : null}
    </>
  );
}
