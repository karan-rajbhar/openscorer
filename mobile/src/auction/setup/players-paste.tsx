import { ClipboardList, ClipboardPaste } from "lucide-react-native";
import { useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Clipboard, View } from "react-native";
import { toast } from "@/bridge/toast";
import { FoundRow } from "@/teams/found-players";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Chip } from "@/ui/chip";
import { Field } from "@/ui/field";
import { List, Row } from "@/ui/list";
import { T } from "@/ui/text";
import { ToTop } from "@/ui/to-top";
import { useAim } from "~/components/auction/use-aim";
import { MAX_PASTED_NAMES, namesFrom, twiceIn } from "~/lib/auction/names";
import type { Into } from "~/lib/auction/pasted";
import { keepPastedText, pastedText } from "~/lib/auction/pasted-text";
import type { MyPlayer } from "~/lib/my-players";
import { NETWORK_ERROR_MESSAGE, whyNotDone } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import { foundPlayerHint, type FoundPlayer } from "~/lib/player-search";
import { addKnown, requests, Rows, Tick, type AddOf, type Shown, type Skipped } from "./add-parts";
import { AT_ONCE, fullSaid, heldBack, inOf, inSaid, isIn, keepSaid, lineSaid, listSaid, outSaid, partSaid, pastedOf, playersSaid, toLookUp, toSend, twiceSaid, type Pasted } from "./players-words";

/** The way to a list of names, where nothing is typed. `waiting`: how many of it are not in yet. */
export const PasteRow = ({ waiting, onPress }: { waiting: number; onPress: () => void }) =>
  <Row testID="way-paste" icon={ClipboardList} title="Paste a list of names" note={waiting ? `${waiting} ${waiting === 1 ? "name is" : "names are"} waiting there` : "From WhatsApp or a note"} onPress={onPress} />;

/** What a list is given: who is there already, and how the others get there. */
interface PasteOf extends Pick<AddOf, "people" | "send" | "busy" | "went"> {
  into: Into;
  /** Its members are found first. */
  clubId: string | null | undefined;
  /** The people one plays with: the one of that very name is who the list means. */
  mine?: readonly MyPlayer[];
  /** The page is read again after it. An auction's documents, and a new match, know by themselves who came in. */
  reads?: boolean;
}

const NOBODY: readonly Skipped[] = [];

/** It stands at the top of the sheet: whoever has ticked people further down is taken there. */
function LeftOut({ skipped }: { skipped: readonly Skipped[] }) {
  const toTop = useEffectEvent(useContext(ToTop));
  useEffect(() => { if (skipped.length) toTop(); }, [skipped]);
  return outSaid(skipped).map((said) => <T key={said} v="small" c="danger" accessibilityLiveRegion="polite">{said}</T>);
}

/**
 * Who could not be added to a team, and why, for as long as its sheet is open:
 * a toast is gone before anybody notices that one of fifteen is missing. With
 * the sheet closed by then a toast says it, and the sheet when it is opened again.
 */
export function useLeftOut(open: boolean, busy: boolean): Pick<AddOf, "went"> & { leftOut: ReactNode } {
  const [skipped, setSkipped] = useState(NOBODY);
  /** What of it could be read before the sheet was closed: nothing of a list that is still going in. */
  const [read, setRead] = useState(NOBODY);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (!open) setRead(busy ? NOBODY : skipped);
    else if (!busy && skipped === read) setSkipped(NOBODY);
  }
  const up = useRef(open);
  useEffect(() => {
    up.current = open;
    return () => { up.current = false; };
  }, [open]);
  return {
    leftOut: <LeftOut skipped={skipped} />,
    went: (_names, out = []) => {
      if (!out.length) return;
      setSkipped((is) => [...is.filter((s) => out.every((again) => again.id !== s.id)), ...out]);
      if (!up.current) for (const said of outSaid(out)) toast.error(said);
    },
  };
}

/**
 * A list of names, as it goes round in a chat. Each is looked up first; who
 * may be somebody else is asked about, one after the other, and only then does
 * anybody go in. All of it is kept while the page is open, and its text on
 * the phone: the sheet may be pulled down, or the page left, by mistake.
 * `waiting`: how many names are not in yet.
 */
export function usePaste({ into, clubId, mine = [], people, send, busy, went, reads = false }: PasteOf, open: boolean, leave: () => void): Shown & { waiting: number } {
  const [text, setOwnText] = useState(() => pastedText(into.id));
  const setText = (text: string) => { setOwnText(text); keepPastedText(into.id, text); };
  /** What becomes of each name; null until they were looked up. */
  const [lines, setLines] = useState<Pasted[] | null>(null);
  /** The list is typed or changed, and not looked through. */
  const [typing, setTyping] = useState(true);
  /** Who is asked about, one after the other. */
  const [turn, setTurn] = useState<{ names: string[]; at: number } | null>(null);
  const [count, setCount] = useState({ done: 0, of: 0 });
  /** The names it set out to put in: one list, however often it has to go on after a failure. */
  const [goal, setGoal] = useState<readonly string[] | null>(null);
  const looked = useRef(new Map<string, FoundPlayer[]>());
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    // Closed is the way out of the questions too: next comes the whole list.
    if (open) setTurn(null);
  }

  const names = namesFrom(text);
  const mark = (is: (line: Pasted) => boolean, as: Partial<Pasted>) => setLines((all) => all && all.map((line) => (is(line) ? { ...line, ...as } : line)));
  const asked = turn && lines?.find((line) => line.name === turn.names[turn.at]);
  // The buttons of one question stand where those of the next will: a tap meant for the one must not answer the other.
  const aim = useAim(typing ? "the text" : asked ? `${asked.name} ${asked.like.length}` : "the list");
  /** What a tap here does was read here. */
  const goes = (go: () => void) => { if (aim.mayGo() === "go") go(); };

  const lookUp = async (name: string) => void looked.current.set(name, (await lookUpPlayers(name, { clubId })).players);
  const likeOf = (these: string[]) => pastedOf(these, people, (name) => looked.current.get(name) ?? [], mine);
  /** Five at a time. Those that have been looked up stay so: after a failure it goes on from there. */
  const check = () => {
    const left = toLookUp(names, people, mine, clubId).filter((name) => !looked.current.has(name));
    setCount({ done: names.length - left.length, of: names.length });
    void send("look up", async () => {
      let lost = 0;
      const work = async () => {
        while (left.length && lost < AT_ONCE.lookUps) {
          const name = left.shift()!;
          try {
            await lookUp(name);
            setCount(({ done, of }) => ({ done: done + 1, of }));
          } catch {
            // On a weak signal one of many gets lost, and is asked for again.
            lost += 1;
            left.push(name);
          }
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE.lookUps }, work));
      return { error: left.length ? NETWORK_ERROR_MESSAGE : null };
    }, () => {
      setLines(keepSaid(likeOf(names), lines ?? []));
      setTyping(false);
    }, true);
  };

  /** Somebody you play with was taken without a look-up: who else has the name is looked up now, as it may be them. */
  const askAgain = (name: string) => {
    const now = (as: Partial<Pasted>) => mark((line) => line.name === name, as);
    setTurn({ names: [name], at: 0 });
    if (looked.current.has(name)) return;
    now({ looking: true });
    void lookUp(name).catch((e) => toast.error(whyNotDone(e))).then(() => now({ looking: false, like: likeOf([name])[0]!.like }));
  };

  const there = inOf(people);
  const rest = (lines ?? []).filter((line) => !isIn(line, there));
  const asks = rest.filter((line) => line.as === "ask").map((line) => line.name);
  const { known, fresh, apart } = toSend(rest);
  const coming = known.length + fresh.length + apart.length;
  const full = into.place === "the team" ? null : fullSaid(people.length, coming);
  const landed = (lines ?? []).filter((line) => goal?.includes(line.name) && isIn(line, there)).length;
  const change = () => { setGoal(null); setTyping(true); };
  // Whom this list has made is on OpenScorer from now on: the next one is looked up anew.
  const finish = () => { looked.current.clear(); setText(""); setLines(null); change(); leave(); };

  const add = () => {
    let [done, held] = [landed, 0];
    const areIn = (those: string[]) => {
      done += those.length;
      went(those);
    };
    setGoal(goal ?? [...known.map((k) => k.name), ...fresh, ...apart]);
    const work = async (): Promise<{ error: string | null }> => {
      const answer = await addKnown(into, known.map((k) => k.player), (players, skipped) => {
        const ids = new Set(players.map((p) => p.id));
        const why = new Map(skipped.map((s) => [s.id, s.reason]));
        setLines((all) => all && all.map((line) => (typeof line.as !== "object" ? line : ids.has(line.as.id) ? { ...line, went: true } : why.has(line.as.id) ? { ...line, as: "out", why: why.get(line.as.id)! } : line)));
        areIn(players.map((p) => p.name));
        went([], skipped);
      });
      if (answer.error) return answer;
      for (let at = 0; at < fresh.length; at += AT_ONCE.fresh) {
        const part = fresh.slice(at, at + AT_ONCE.fresh);
        const asked = `${into.id} ${part.join()}`;
        const { data, error } = await into.fresh(part, requests.of(asked));
        if (!data) return { error };
        requests.done(asked);
        const like = new Map(heldBack(data.held).map(({ name, why }) => [name, why]));
        held += like.size;
        // Whoever it is came to OpenScorer after the list was looked up: found now, they can be tapped.
        for (const name of like.keys()) looked.current.delete(name);
        await Promise.all([...like.keys()].map(lookUp)).catch(() => undefined);
        setLines((all) => all && all.map((line) => (!part.includes(line.name) ? line : like.has(line.name) ? { ...line, like: likeOf([line.name])[0]!.like, as: "ask", said: false, why: like.get(line.name)! } : { ...line, went: true })));
        areIn(part.filter((name) => !like.has(name)));
      }
      for (const name of apart) {
        const asked = `${into.id} ${name}`;
        const { data, error } = await into.apart(name, requests.of(asked));
        if (!data) return { error };
        requests.done(asked);
        mark((line) => line.name === name, { went: true });
        areIn([name]);
      }
      return { error: null };
    };
    void send("add list", work, () => {
      if (done) toast.success(`${playersSaid(done)} added`);
      if (!held) finish();
    }, !reads);
  };

  const paste = () => void Clipboard.getString().catch(() => "").then((copied) => {
    // Where it is a picture, Android says "null".
    if (!copied.trim() || copied === "null") return void toast("Nothing to paste. Copy the names first");
    // Beside what is typed already, and a second tap adds nothing.
    if (!text.includes(copied.trim())) setText(text.trim() ? `${text.trimEnd()}\n${copied}` : copied);
  });

  const waiting = typing ? names.length : rest.length;
  if (typing) {
    const tooMany = names.length > MAX_PASTED_NAMES;
    const looks = busy === "look up";
    return {
      waiting, back: leave, title: "Paste a list of names",
      body: (
        <>
          <Button testID="paste" wide look="soft" icon={ClipboardPaste} label="Paste" disabled={looks} onPress={paste} />
          <Field
            testID="names" label="One name on each line" value={text} onChangeText={setText} editable={!looks} multiline textAlignVertical="top" autoCapitalize="words" autoCorrect={false} spellCheck={false} style={{ minHeight: 180 }}
            hint="Numbers and dots fall away. Nobody goes in before you have seen the list." error={tooMany ? `Paste up to ${MAX_PASTED_NAMES} names at a time` : null}
          />
          {/* Not beside the other one: with the keyboard up a small phone has no room for both. */}
          <Button testID="back" wide look="ghost" label="Back" onPress={leave} />
        </>
      ),
      footer: <Button testID="check-names" wide label={looks ? `Looking up ${count.done} of ${count.of}` : names.length ? `Check ${names.length} ${names.length === 1 ? "name" : "names"}` : "Check the names"} busy={looks} disabled={busy !== null || names.length === 0 || tooMany} onPress={() => goes(check)} />,
    };
  }

  if (turn && asked) {
    const say = (as: Pasted["as"]) => {
      if (aim.mayGo() !== "go") return;
      mark((line) => line.name === asked.name, { as, said: true });
      setTurn(turn.at + 1 < turn.names.length ? { ...turn, at: turn.at + 1 } : null);
    };
    return {
      waiting, back: () => setTurn(null), title: `Who is "${asked.name}"?`, note: turn.names.length > 1 ? `${turn.at + 1} of ${turn.names.length}` : undefined,
      body: (
        <>
          {asked.why ? <T c="muted">{asked.why}</T> : null}
          {asked.like.length ? (
            <>
              <T v="label" c="muted">{asked.like.length > 1 ? "Tap them if it is one of these" : "Tap them if it is this one"}</T>
              <List>
                {asked.like.slice(0, 20).map((p) => <FoundRow key={p.id} player={p} hint={[there.ids.has(p.id) ? `In ${into.place}` : null, foundPlayerHint(p)].filter(Boolean).join(" · ")} end={<View />} onPress={() => say(p)} />)}
              </List>
            </>
          ) : null}
        </>
      ),
      footer: (
        <>
          <Button testID="as-new" wide look="outline" busy={asked.looking} label={asked.like.length > 1 ? "None of them: add as new" : "Somebody else: add as new"} onPress={() => say("new")} />
          <Button testID="leave-out" wide look="ghost" label="Do not add" onPress={() => say("out")} />
        </>
      ),
    };
  }

  const works = busy === "add list";
  const inside = (lines ?? []).filter((line) => isIn(line, there)).map((line) => (typeof line.as === "object" ? line.as.name : line.name));
  const twice = twiceIn(text);
  const off = busy !== null;
  return {
    waiting, back: off ? undefined : change, title: "Who comes in?", note: listSaid(rest) || undefined,
    body: (
      <>
        {inside.length && rest.length ? <T v="small" c="muted">{inSaid(inside, into.place)}</T> : null}
        {twice.length ? <T v="small" c="muted">{twiceSaid(twice)}</T> : null}
        {rest.length ? (
          <Rows
            of={rest}
            row={(line) => {
              const who = typeof line.as === "object" ? line.as : null;
              const asksAgain = line.like.length > 0 || line.why !== null;
              return (
                <Row
                  key={line.name} testID={`line-${line.name}`} title={who?.name ?? line.name} note={lineSaid(line)} noteLines={0} lead={<Avatar name={who?.name ?? line.name} url={who?.photo} size={36} />}
                  end={line.as === "ask" ? <Chip tone="warn" label="Decide" /> : asksAgain ? undefined : <Tick on={line.as !== "out"} />} disabled={off}
                  onPress={() => goes(() => (asksAgain ? askAgain(line.name) : mark((is) => is.name === line.name, { as: line.as === "out" ? "new" : "out", said: true })))}
                />
              );
            }}
          />
        ) : <T center style={{ paddingVertical: 20 }}>{`Everybody on this list is in ${into.place}.`}</T>}
      </>
    ),
    footer: (
      <>
        {full && !works ? <T v="small" c="danger" center>{full}</T> : goal && landed && !works ? <T v="small" center accessibilityLiveRegion="polite">{partSaid(landed, goal.length, coming + asks.length)}</T> : null}
        {works ? <Button testID="add-list" wide busy label={`Adding ${landed} of ${goal?.length ?? coming}`} onPress={add} />
          : asks.length ? <Button testID="decide" wide label={`Decide ${asks.length} ${asks.length === 1 ? "name" : "names"}`} disabled={off} onPress={() => goes(() => setTurn({ names: asks, at: 0 }))} />
          : coming ? <Button testID="add-list" wide label={`Add ${playersSaid(coming)}`} disabled={off || full !== null} onPress={() => goes(add)} />
          : <Button testID="done" wide label="Done" disabled={off} onPress={() => goes(finish)} />}
        <Button testID="change-list" wide look="ghost" label="Change the list" disabled={off} onPress={() => goes(change)} />
      </>
    ),
  };
}
