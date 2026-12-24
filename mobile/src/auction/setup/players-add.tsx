import { useQuery } from "@tanstack/react-query";
import { ClipboardList, UserPlus, UsersRound } from "lucide-react-native";
import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ActivityIndicator, View } from "react-native";
import { toast } from "@/bridge/toast";
import { FoundRow, SearchNote } from "@/teams/found-players";
import { Avatar, Crest } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { SearchField } from "@/ui/field";
import { List, Row, SectionTitle } from "@/ui/list";
import { loadState } from "@/ui/load-state";
import { Sheet } from "@/ui/sheet";
import { Bone, CouldNotLoad, Empty } from "@/ui/states";
import { T } from "@/ui/text";
import { useColors } from "@/ui/theme";
import { addAuctionPlayers, addNewAuctionPlayer, getAuctionPoolCandidates } from "~/app/tournaments/auction-actions";
import { useAim } from "~/components/auction/use-aim";
import { withoutContact } from "~/lib/auction/names";
import type { PoolSource } from "~/lib/auction/store";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { lookUpPlayers } from "~/lib/player-lookup";
import { foundPlayerHint, SUGGESTIONS_SHOWN, typedHandle, type FoundPlayer } from "~/lib/player-search";
import { textHas } from "~/lib/utils";
import { FEW } from "../board-words";
import { entryKey } from "../entry";
import { addKnown, requests, Rows, Tick, useSendPlayers, type AddOf, type Shown, type Skipped } from "./add-parts";
import { usePaste } from "./players-paste";
import { addedSaid, byFirstName, fullSaid, outSaid, partSaid, playersSaid } from "./players-words";

/** The ways in: one after the other, a list of names, or everybody of a club or a squad. */
type Way = { at: "find" | "paste" } | { at: "many"; from: PoolSource; name: string };

const FIND: Way = { at: "find" };
const NOTHING: { names: string[]; skipped: Skipped[] } = { names: [], skipped: [] };

/** Puts players in, and stays open from one to the next. */
export function AddSheet({ now, club, open, onClose }: Pick<AddOf, "now" | "club"> & { open: boolean; onClose: () => void }) {
  const sends = useSendPlayers(now.id);
  const [way, setWay] = useState<Way>(FIND);
  const [done, setDone] = useState(NOTHING);
  /** What of it was there to read when the sheet was closed. */
  const [seen, setSeen] = useState(NOTHING);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (!open) setSeen(done);
    // One that is still at work is found as it was left. What it did in the meantime nobody has read yet.
    else if (sends.busy === null) { setWay(FIND); if (done === seen) setDone(NOTHING); }
  }
  const people = (now.pool?.players ?? []).map((p): FoundPlayer => ({ id: p.id, name: p.name, username: p.username, photo: p.avatar_url, matches: p.stats?.matches }));
  const of: AddOf = {
    ...sends, now, club, people,
    went: (names, skipped = []) => setDone((is) => ({ names: [...is.names, ...names], skipped: [...is.skipped.filter((s) => skipped.every((again) => again.id !== s.id)), ...skipped] })),
  };
  const paste = usePaste(of, open, () => setWay((is) => (is.at === "paste" ? FIND : is)));
  const find = useFind(of, { done, waiting: paste.waiting, onWay: setWay, onClose });
  const many = useMany(of, way, setWay);
  const { title, note, body, footer, back } = way.at === "paste" ? paste : way.at === "many" ? many : find;

  const over = now.status === "finished";
  useEffect(() => {
    if (!open || !over) return;
    toast("The auction is over. Nobody can be added any more");
    onClose();
  }, [open, over, onClose]);
  return <Sheet open={open && !over} onClose={onClose} onBack={back} tall title={title} note={note} footer={footer}>{body}</Sheet>;
}

interface FindOf { done: typeof NOTHING; waiting: number; onWay: (way: Way) => void; onClose: () => void }

/** By name, so that nobody is there twice: whoever has a page is found first, and somebody new is made from the name typed. */
function useFind({ now, club, people, send, busy, went }: AddOf, { done, waiting, onWay, onClose }: FindOf): Shown {
  const colors = useColors();
  const [typed, setTyped] = useState("");
  const text = typed.trim().replace(/\s+/g, " ");
  const handle = typedHandle(text);
  /** Whom to add as new. A name is soon pasted with their phone number, and it stands on a public page. */
  const bare = handle === null ? withoutContact(text) : "";
  const name = bare || text;
  const isWord = (handle ?? name).length > 1;
  const clubId = club?.id;
  const find = useCallback((q: string) => lookUpPlayers(q, { clubId }), [clubId]);
  const search = usePlayerSearch(isWord ? name : "", find);

  const there = new Set(people.map((p) => p.id));
  // Those in the auction are seen at once, before anybody is looked up.
  const here = isWord ? people.filter((p) => (handle === null ? textHas(p.name, name) : textHas(p.username, handle))) : [];
  const found = search.players.filter((p) => !here.some((h) => h.id === p.id));
  const others = found.filter((p) => !there.has(p.id));
  const rows = [...[...here, ...found.filter((p) => there.has(p.id))].slice(0, 3), ...others.slice(0, SUGGESTIONS_SHOWN)];
  const twins = useSameNameCheck(name, search.players, byFirstName(people).of(name));

  // What was typed meanwhile is the next one.
  const clear = () => setTyped((is) => (is === typed ? "" : is));
  const add = (p: FoundPlayer) => void send(`add ${p.id}`, () => addAuctionPlayers(now.id, [p.id]), ({ data }) => {
    const [no] = data!.skipped;
    if (no) return void toast.error(`${p.name} cannot be added. ${no.reason}`);
    went([p.name]);
    clear();
  }, true);
  // Without an answer the same one is asked for again, until the auction shows one more of that name: the next is somebody else.
  const asked = `${name} ${people.filter((p) => p.name === name).length}`;
  const addNew = () => void send("add new", () => addNewAuctionPlayer(now.id, name, requests.of(asked)), () => {
    requests.done(asked);
    went([name]);
    clear();
  }, true);

  const twin = twins.asking ? twins.twin : null;
  const isIn = twin !== null && there.has(twin.id);
  const body = (
    <>
      <SearchField value={typed} onChange={setTyped} placeholder="Name or @username" />
      {done.names.length ? <T v="small" c="success" accessibilityLiveRegion="polite">{addedSaid(done.names)}</T> : null}
      {outSaid(done.skipped).map((said) => <T key={said} v="small" c="danger" accessibilityLiveRegion="polite">{said}</T>)}
      {name ? null : (
        <>
          <T v="small" c="muted">Type a name. Who is not on OpenScorer yet is added by it too.</T>
          <List>
            <Row testID="way-paste" icon={ClipboardList} title="Paste a list of names" note={waiting ? `${waiting} ${waiting === 1 ? "name is" : "names are"} waiting there` : "From WhatsApp or a note"} onPress={() => onWay({ at: "paste" })} />
            {club ? <Row testID="way-club" icon={UsersRound} title={`Everybody of ${club.name}`} titleLines={0} onPress={() => onWay({ at: "many", from: { kind: "club" }, name: `Everybody of ${club.name}` })} /> : null}
            {now.auction.teams.map((team) => (
              <Row
                key={team.id} testID={`way-${team.name}`} title={`The squad of ${team.name}`} titleLines={0} lead={<Crest name={team.name} short={team.short_name} url={team.logo_url} size={28} />}
                onPress={() => onWay({ at: "many", from: { kind: "team", team_id: team.id }, name: `The squad of ${team.name}` })}
              />
            ))}
          </List>
        </>
      )}
      {rows.length ? (
        <List>
          {rows.map((p) => (
            <FoundRow
              key={p.id} player={p} hint={foundPlayerHint(p)} why={there.has(p.id) ? "Already in the auction" : null} disabled={busy !== null}
              end={busy === `add ${p.id}` ? <ActivityIndicator color={colors.brand} /> : <UserPlus size={20} color={colors.onSoft} />} onPress={() => add(p)}
            />
          ))}
        </List>
      ) : null}
      {isWord ? <SearchNote search={{ ...search, more: search.more || others.length > SUGGESTIONS_SHOWN }} typed={name} found={rows.length} /> : null}
      {/* Only once the search has answered: who has a page already is added with it, and not made a second time. */}
      {!isWord || !bare || search.status === "searching" ? null : twin ? (
        <Card style={{ padding: 16, gap: 10 }}>
          <T v="strong">{`Is this ${twin.name}?`}</T>
          <T v="small" c="muted">{`${twin.name} is ${isIn ? "in the auction" : "on OpenScorer"} already${isIn ? "" : ` (${foundPlayerHint(twin)})`}. The same person twice splits their runs and wickets.`}</T>
          <Button testID="same-player" wide label={`Yes, it is ${twin.name}`} busy={busy === `add ${twin.id}`} disabled={busy !== null} onPress={() => (isIn ? setTyped("") : add(twin))} />
          <Button testID="other-player" wide look="outline" label="No, somebody else" busy={busy === "add new"} disabled={busy !== null} onPress={addNew} />
        </Card>
      ) : (
        <List>
          <Row
            testID="new-player" icon={UserPlus} title={`Add "${name}" as a new player`} titleLines={0} note={rows.length ? "Only if none of the people above is them" : null} noteLines={0}
            end={busy === "add new" ? <ActivityIndicator color={colors.brand} /> : <View />} disabled={busy !== null} onPress={() => { if (twins.allow()) addNew(); }}
          />
        </List>
      )}
    </>
  );
  // Not while a name is typed: with the keyboard up a small phone needs the room for who is found.
  const footer = done.names.length > 0 && !text ? <Button testID="adding-done" wide label="Done" onPress={onClose} /> : undefined;
  return { title: "Add players", note: `${playersSaid(people.length)} in the auction`, body, footer };
}

const NONE: ReadonlySet<string> = new Set();

/** Everybody of a club or a squad: all are ticked, and whoever stays out is taken off before anybody goes in. */
function useMany({ now, people, send, busy, went }: AddOf, way: Way, onWay: Dispatch<SetStateAction<Way>>): Shown {
  const from = way.at === "many" ? way.from : null;
  const source = JSON.stringify(from);
  const query = useQuery({
    queryKey: [...entryKey(now.id), "candidates", from],
    queryFn: async () => {
      const { data, error } = await getAuctionPoolCandidates(now.id, from!);
      if (!data) throw new Error(error);
      return data;
    },
    enabled: from !== null,
    staleTime: 0,
  });
  /** Whoever stays out of these. Kept while the page is open: a sheet is soon pulled down by mistake. */
  const [picked, setPicked] = useState({ of: source, out: NONE });
  const out = picked.of === source ? picked.out : NONE;
  const pick = (ids: ReadonlySet<string>) => setPicked({ of: source, out: ids });
  /** Of this way in: another one begins anew. */
  const [search, setSearch] = useState({ of: way, typed: "" });
  const typed = search.of === way ? search.typed : "";
  /** Whom it set out to put in, also when it has to go on after a failure. */
  const [set, setGoal] = useState<{ of: Way; ids: string[] } | null>(null);
  const goal = set?.of === way ? set.ids : null;

  const there = new Set(people.map((p) => p.id));
  const all = (query.data ?? []).filter((p) => !there.has(p.id));
  const coming = all.filter((p) => !out.has(p.id));
  const landed = goal?.filter((id) => there.has(id)).length ?? 0;
  const full = fullSaid(people.length, coming.length);
  const works = busy === "add many";
  const add = () => {
    let done = landed;
    setGoal({ of: way, ids: goal ?? coming.map((p) => p.id) });
    void send("add many", () => addKnown(now.id, coming, (players, skipped) => {
      done += players.length;
      went(players.map((p) => p.name), skipped);
    }), () => {
      if (done) toast.success(`${playersSaid(done)} added`);
      pick(NONE);
      onWay((is) => (is === way ? FIND : is));
    }, true);
  };

  const shown = all.filter((p) => textHas(p.name, typed.trim()));

  const state = loadState(query);
  // They come up where the way to them was tapped: a second tap of a hasty finger takes nobody off.
  const aim = useAim(`${source} ${state}`);
  const body =
    state === "loading" ? <><Bone height={24} width="40%" />{[1, 2, 3, 4].map((n) => <Bone key={n} height={56} />)}</>
    : state === "failed" ? <CouldNotLoad what="the players" error={query.error} onRetry={() => void query.refetch()} />
    : all.length === 0 ? <Empty icon={UsersRound} title="Nobody to add" note="They are all in the auction, or nobody has joined yet." />
    : (
      <>
        {all.length > FEW ? <SearchField value={typed} onChange={(text) => setSearch({ of: way, typed: text })} placeholder="Find a player" /> : null}
        {/* Not in a search: it would turn those it hides as well. */}
        <SectionTitle title={`${coming.length} of ${all.length}`} action={typed.trim() ? undefined : coming.length ? "Untick all" : "Tick all"} onAction={() => pick(coming.length ? new Set(all.map((p) => p.id)) : NONE)} />
        {shown.length ? (
          <Rows
            of={shown}
            row={(p) => {
              const on = !out.has(p.id);
              const turn = () => { if (aim.mayGo() === "go") pick(new Set(on ? [...out, p.id] : [...out].filter((id) => id !== p.id))); };
              return <Row key={p.id} testID={`pick-${p.name}`} title={p.name} lead={<Avatar name={p.name} size={36} />} end={<Tick on={on} />} chosen={on} disabled={busy !== null} onPress={turn} />;
            }}
          />
        ) : <T c="muted" center style={{ padding: 16 }}>Nobody of this name</T>}
      </>
    );
  const back = () => onWay(FIND);
  const footer = (
    <>
      {full && !works ? <T v="small" c="danger" center>{full}</T> : goal && landed && !works ? <T v="small" center accessibilityLiveRegion="polite">{partSaid(landed, goal.length, coming.length)}</T> : null}
      {all.length ? <Button testID="add-many" wide label={works ? `Adding ${landed} of ${goal?.length ?? coming.length}` : coming.length ? `Add ${playersSaid(coming.length)}` : "Nobody is ticked"} busy={works} disabled={busy !== null || coming.length === 0 || full !== null} onPress={add} /> : null}
      <Button testID="back" wide look="ghost" label="Back" onPress={back} />
    </>
  );
  return { title: way.at === "many" ? way.name : "", note: all.length ? "Tap whoever stays out" : undefined, body, footer, back };
}
