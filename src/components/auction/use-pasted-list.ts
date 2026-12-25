"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { playersText } from "~/lib/auction/format";
import { namesFrom } from "~/lib/auction/names";
import { keepPastedText, pastedText } from "~/lib/auction/pasted-text";
import {
  AT_ONCE,
  heldBack,
  inOf,
  isIn,
  keepSaid,
  pastedOf,
  toLookUp,
  toSend,
  type Into,
  type Pasted,
} from "~/lib/auction/pasted";
import type { MyPlayer } from "~/lib/my-players";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import type { FoundPlayer } from "~/lib/player-search";
import { attempt, type Result } from "./attempt";
import { newRequestId } from "./send-command";

/**
 * A pasted list of names from the text to an auction's pool or a team: each
 * name is looked up, whoever may be somebody known is asked about, and only
 * then does anybody go in, as a new name becomes a page everybody can see.
 * Kept while the page is open, and its text on the device: a dialog or a page
 * is soon left by mistake.
 */
export function usePastedList({
  into,
  clubId,
  mine = [],
  people,
  onBusy,
  onDone,
}: {
  into: Into;
  clubId: string | null;
  /** The people the user plays with: the one of that very name is who the list means. */
  mine?: readonly MyPlayer[];
  /** Who is there already. */
  people: readonly FoundPlayer[];
  onBusy: (busy: string | null) => void;
  /** All of it is in, and what was typed is gone. */
  onDone: () => void;
}) {
  // Drawn in an open dialog alone, never on the server.
  const [text, setOwnText] = useState(() => pastedText(into.id));
  const setText = (text: string) => {
    setOwnText(text);
    keepPastedText(into.id, text);
  };
  /** What becomes of each name; null until they were looked up. */
  const [lines, setLines] = useState<Pasted[] | null>(null);
  /** The list is typed or changed, and not looked through. */
  const [typing, setTyping] = useState(true);
  /** The name that is asked about. */
  const [asking, setAsking] = useState<string | null>(null);
  const [lookedUp, setLookedUp] = useState(0);
  /** The names it set out to put in: one list, however often it goes on. */
  const [goal, setGoal] = useState<readonly string[] | null>(null);
  const found = useRef(new Map<string, FoundPlayer[]>());
  /** One id for what is sent, until it is answered: a second try is no second player. */
  const requests = useRef(new Map<string, string>());

  const names = namesFrom(text);
  const there = useMemo(() => inOf(people), [people]);
  const rest = (lines ?? []).filter((line) => !isIn(line, there));
  const undecided = rest.filter((line) => line.as === "ask");
  const { known, fresh, apart } = toSend(rest);

  const mark = (
    which: (line: Pasted) => boolean,
    as: (line: Pasted) => Partial<Pasted>,
  ) =>
    setLines(
      (all) =>
        all &&
        all.map((line) => (which(line) ? { ...line, ...as(line) } : line)),
    );

  const lookUp = async (name: string) => {
    const { players } = await lookUpPlayers(
      name,
      clubId ? { clubId } : undefined,
    );
    found.current.set(name, players);
  };
  const likely = (some: string[]) =>
    pastedOf(some, people, (name) => found.current.get(name) ?? [], mine);

  /** A few at a time. Who has been looked up stays so: a second try goes on. */
  const check = async () => {
    const left = toLookUp(names, people, mine, clubId).filter(
      (name) => !found.current.has(name),
    );
    let lost = 0;
    onBusy("look up");
    setLookedUp(names.length - left.length);
    const work = async () => {
      while (left.length > 0 && lost < AT_ONCE.lookUps) {
        const name = left.shift()!;
        try {
          await lookUp(name);
          setLookedUp((n) => n + 1);
        } catch {
          // On a weak line one of many gets lost, and is asked for again.
          lost += 1;
          left.push(name);
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE.lookUps }, work));
    onBusy(null);
    if (left.length > 0) {
      toast.error(NETWORK_ERROR_MESSAGE);
      return;
    }
    setLines(keepSaid(likely(names), lines ?? []));
    setTyping(false);
  };

  /**
   * Asks who a name is. Somebody the user plays with was taken without a
   * look-up: who else has the name is looked up now, as it may be them.
   */
  const ask = (name: string | null) => {
    setAsking(name);
    if (name === null || found.current.has(name)) return;
    const now = (as: Partial<Pasted>) =>
      mark(
        (line) => line.name === name,
        () => as,
      );
    now({ looking: true });
    void lookUp(name)
      .catch(() => toast.error(NETWORK_ERROR_MESSAGE))
      .then(() => now({ looking: false, like: likely([name])[0]!.like }));
  };

  /** Says who the name asked about is, and asks about the next one. */
  const say = (as: Pasted["as"]) => {
    mark(
      (line) => line.name === asking,
      () => ({ as, said: true }),
    );
    setAsking(undecided.find((line) => line.name !== asking)?.name ?? null);
  };

  const change = () => {
    setGoal(null);
    setTyping(true);
  };
  const finish = () => {
    // Whoever was made from it is on OpenScorer from now on: the same name in
    // the next list is looked up anew.
    found.current.clear();
    setText("");
    setLines(null);
    change();
    onDone();
  };

  const inside = (lines ?? []).filter((line) => isIn(line, there));
  const landed = inside.filter((line) => goal?.includes(line.name)).length;

  const asOne = async <T>(
    what: string,
    work: (requestId: string) => Promise<Result<T>>,
  ): Promise<T | null> => {
    const id = requests.current.get(what) ?? newRequestId();
    requests.current.set(what, id);
    const result = await attempt(() => work(id));
    if (result) requests.current.delete(what);
    return result;
  };

  /** Sends all that is decided, as the server takes it. False: it stopped. */
  const send = async (
    went: (count: number) => void,
    stays: (count: number) => void,
  ): Promise<boolean> => {
    for (let at = 0; at < known.length; at += into.atOnce) {
      const ids = known.slice(at, at + into.atOnce).map((k) => k.player.id);
      const result = await attempt(() => into.known(ids));
      if (!result) return false;
      const why = new Map(result.skipped.map((s) => [s.id, s.reason]));
      for (const id of ids) {
        const reason = why.get(id);
        mark(
          ({ as }) => typeof as === "object" && as.id === id,
          () => (reason ? { as: "out", why: reason } : { went: true }),
        );
      }
      went(ids.length - why.size);
      stays(why.size);
    }
    for (let at = 0; at < fresh.length; at += AT_ONCE.fresh) {
      const part = fresh.slice(at, at + AT_ONCE.fresh);
      const result = await asOne(part.join(), (id) => into.fresh(part, id));
      if (!result) return false;
      const held = new Map(heldBack(result.held).map((h) => [h.name, h.why]));
      // Whoever it is came to OpenScorer after the list was looked up.
      for (const name of held.keys()) found.current.delete(name);
      await Promise.all([...held.keys()].map(lookUp)).catch(() => undefined);
      mark(
        (line) => part.includes(line.name),
        ({ name }) =>
          held.has(name)
            ? {
                like: likely([name])[0]!.like,
                as: "ask",
                said: false,
                why: held.get(name)!,
              }
            : { went: true },
      );
      went(part.length - held.size);
      stays(held.size);
    }
    for (const name of apart) {
      const result = await asOne(name, (id) => into.apart(name, id));
      if (!result) return false;
      mark(
        (line) => line.name === name,
        () => ({ went: true }),
      );
      went(1);
    }
    return true;
  };

  const add = async () => {
    onBusy("add list");
    setGoal(goal ?? [...known.map((k) => k.name), ...fresh, ...apart]);
    let done = landed;
    let left = 0;
    const all = await send(
      (count) => (done += count),
      (count) => (left += count),
    );
    onBusy(null);
    if (!all) return;
    if (done > 0) toast.success(`${playersText(done)} added to ${into.place}`);
    // Whoever did not come in stays, with why.
    if (left === 0) finish();
  };

  return {
    place: into.place,
    text,
    setText,
    names,
    typing,
    check,
    lookedUp,
    /** Those of the list who are not in yet. */
    rest,
    undecided,
    coming: known.length + fresh.length + apart.length,
    inside: inside.map(({ name, as }) =>
      typeof as === "object" ? as.name : name,
    ),
    asked: rest.find((line) => line.name === asking) ?? null,
    ask,
    say,
    /** Leaves somebody new out, or takes them in again. */
    turn: (name: string) =>
      mark(
        (line) => line.name === name,
        ({ as }) => ({ as: as === "out" ? "new" : "out", said: true }),
      ),
    change,
    add,
    landed,
    goal: goal?.length ?? 0,
    finish,
    /** How many names wait in it, looked at or not. */
    waiting: typing ? names.length : rest.length,
  };
}

export type PastedList = ReturnType<typeof usePastedList>;
