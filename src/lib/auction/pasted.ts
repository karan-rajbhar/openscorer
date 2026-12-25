import { normalizeText } from "~/lib/firebase/derive.mjs";
import { asFound, type MyPlayer } from "~/lib/my-players";
import {
  foundPlayerHint,
  nameSoundKey,
  sameNamePlayer,
  similarNamePlayer,
  type FoundPlayer,
} from "~/lib/player-search";
import { playersText } from "./format";

/**
 * A pasted list of names on its way into an auction or a team: whom each may
 * mean, what is still to be decided, and how those who come in are sent. A new
 * name becomes a page everybody can see, so nobody is sent before whoever
 * pasted it has said who they are. The same on the website and in the app.
 */

type Answer<T> = Promise<
  { data: T; error: null } | { data: null; error: string }
>;

/** Where a list goes, and how (`intoAuction`, `intoTeam`): each kind of player has its own request. */
export interface Into {
  /** The text is kept on the device by it (`./pasted-text`). */
  id: string;
  /** As the page calls it. The website has the auction's players in a pool. */
  place: "the auction" | "the pool" | "the team";
  /** Players who are on OpenScorer, `atOnce` at the most: who was left out, and why. */
  known: (
    ids: string[],
  ) => Answer<{ skipped: readonly { id: string; reason: string }[] }>;
  atOnce: number;
  /** New ones who are like nobody: whom the server knows somebody like. */
  fresh: (
    names: string[],
    requestId: string,
  ) => Answer<{ held: readonly { name: string; reason: string }[] }>;
  /** Somebody new in spite of the name. */
  apart: (name: string, requestId: string) => Answer<unknown>;
}

/**
 * How many go along in one request (the server takes no more, and each new
 * name is looked up there once more), and how many are looked up at a time.
 */
export const AT_ONCE = { known: 100, fresh: 25, lookUps: 5 } as const;

/** As many as the server lets one auction hold. */
const MOST = 400;
/** Why so many more cannot come in; null when they can. */
export const fullSaid = (there: number, coming: number): string | null =>
  there + coming > MOST
    ? `An auction holds up to ${MOST} players: ${there + coming - MOST} too many.`
    : null;

/** As long as a name can be. */
const MAX_NAME = 60;

/** A name of a pasted list. */
export interface Pasted {
  name: string;
  /** Whom it may mean: in the auction, among those you play with, in the club, or elsewhere on OpenScorer. */
  like: FoundPlayer[];
  /** Others of the name are being looked up: until then nobody new is made of it. */
  looking?: boolean;
  /** Why else it is asked about, or was left out. */
  why: string | null;
  /** What becomes of it: somebody new, somebody who is on OpenScorer, nobody, or somebody has to say. */
  as: "new" | "out" | "ask" | FoundPlayer;
  /** The organiser has said so. */
  said?: boolean;
  /** This list has put them in. */
  went?: boolean;
}

/** By their first name as it sounds: whoever a name may mean has the same one, so nobody else is looked at. */
export function byFirstName(players: readonly FoundPlayer[] = []) {
  const all = new Map<string, FoundPlayer[]>();
  const first = (name: string) => nameSoundKey(name).split(" ")[0]!;
  const add = (p: FoundPlayer) => {
    const key = first(p.name);
    all.set(key, [...(all.get(key) ?? []), p]);
  };
  players.forEach(add);
  return {
    add,
    of: (name: string): FoundPlayer[] => all.get(first(name)) ?? [],
  };
}

/**
 * A list of names, each with what is likely to become of it: nobody is taken
 * for somebody else unasked. In a chat a first name is enough, so it is for
 * those in the auction (`here`), the people you play with (`mine`) and those
 * in the club too. A stranger, `found` on OpenScorer, is one only by the whole
 * name.
 */
export function pastedOf(
  names: readonly string[],
  here: readonly FoundPlayer[],
  found: (name: string) => readonly FoundPlayer[],
  mine: readonly MyPlayer[] = [],
): Pasted[] {
  const inThere = byFirstName(here);
  const ids = new Set(here.map((p) => p.id));
  const regulars = byFirstName(mine.filter((p) => !ids.has(p.id)).map(asFound));
  const before = byFirstName();
  return names.map((typed) => {
    const name = typed.slice(0, MAX_NAME).trim();
    const near = (p: FoundPlayer) => similarNamePlayer(name, [], [p]) !== null;
    const known = inThere.of(name);
    const others = found(typed).filter((p) => !ids.has(p.id));
    // Looked up, they have a photo as well.
    const own: FoundPlayer[] = regulars
      .of(name)
      .filter(near)
      .map((p) => ({ ...p, ...others.find((o) => o.id === p.id) }));
    const like = [
      ...known.filter(near),
      ...own,
      ...others.filter(
        (p) =>
          own.every((o) => o.id !== p.id) &&
          (p.clubMember ? near(p) : similarNamePlayer(name, [p]) !== null),
      ),
    ];
    const twice = similarNamePlayer(name, before.of(name));
    before.add({ id: name, name });
    // Of those you play with and the club's members, the one of that very name is who the list means.
    const [ours, second] = like.filter(
      (p) => (own.includes(p) || p.clubMember) && sameNamePlayer(name, [p]),
    );
    const as =
      sameNamePlayer(name, known) ??
      (twice
        ? "ask"
        : ours && !second
          ? ours
          : like.length > 0
            ? "ask"
            : "new");
    return {
      name,
      like,
      why: twice && `${twice.name} is in your list too.`,
      as,
    };
  });
}

/**
 * Those of a list whom only the server knows. One who is there already, or whom
 * you play with, by that very name is known on the weakest line. Not where there
 * is a club: a member of it may have the same name.
 */
export function toLookUp(
  names: readonly string[],
  here: readonly FoundPlayer[],
  mine: readonly MyPlayer[],
  clubId: string | null | undefined,
): string[] {
  const lines = pastedOf(names, here, () => [], mine);
  return names.filter((_, i) => clubId || typeof lines[i]!.as !== "object");
}

/** The list was changed and looked at again: what the organiser had said of a name stays. */
export function keepSaid(
  lines: readonly Pasted[],
  before: readonly Pasted[],
): Pasted[] {
  const said = new Map(
    before.filter((line) => line.said).map((line) => [line.name, line]),
  );
  return lines.map((line) => ({
    ...line,
    ...said.get(line.name),
    like: line.like,
    why: line.why,
  }));
}

/** Somebody new who is like nobody: the server puts these in together. Of the others it wants to hear by itself that they are somebody else. */
const isAlone = ({ like, why }: Pasted): boolean =>
  like.length === 0 && why === null;

/** Who is in the auction, to look names up in. */
export const inOf = (players: readonly { id: string; name: string }[]) => ({
  ids: new Set(players.map((p) => p.id)),
  names: new Set(players.map((p) => normalizeText(p.name))),
});

/** Whether a name of the list needs nothing any more: they are in, from before or by now. */
export const isIn = (line: Pasted, there: ReturnType<typeof inOf>): boolean =>
  line.went === true ||
  (typeof line.as === "object"
    ? there.ids.has(line.as.id)
    : line.as === "new" &&
      isAlone(line) &&
      there.names.has(normalizeText(line.name)));

/** By how the server takes them: up to so many known ones and new ones at once, and one by one whoever is somebody else in spite of the name. */
export function toSend(lines: readonly Pasted[]): {
  known: { name: string; player: FoundPlayer }[];
  fresh: string[];
  apart: string[];
} {
  const fresh = lines.filter((line) => line.as === "new");
  const known = lines.flatMap(({ name, as }) =>
    typeof as === "object" ? [{ name, player: as }] : [],
  );
  return {
    known: known.filter(
      ({ player }, i) =>
        known.findIndex((k) => k.player.id === player.id) === i,
    ),
    fresh: fresh.filter(isAlone).map((line) => line.name),
    apart: fresh.filter((line) => !isAlone(line)).map((line) => line.name),
  };
}

/** Of the names the server did not take as new: whom it knows somebody like. One that is in by that very name went through before, and its answer was lost. */
export const heldBack = (
  held: readonly { name: string; reason: string }[],
): { name: string; why: string }[] =>
  held
    .filter(
      ({ name, reason }) =>
        normalizeText(reason) !==
        normalizeText(`${name} is already in the pool`),
    )
    .map(({ name, reason }) => ({
      name,
      why: `${reason.split(":")[0]!.replace("the pool", "the auction")}.`,
    }));

/** "a, b, c and 4 more". */
export const someOf = (names: readonly string[], most: number): string =>
  `${names.slice(0, most).join(", ")}${names.length > most ? ` and ${names.length - most} more` : ""}`;

/** Of a list that was pasted before. */
export const inSaid = (
  names: readonly string[],
  place: Into["place"] = "the auction",
): string =>
  `Already in ${place === "the pool" ? "the auction" : place}: ${someOf(names, 8)}`;
export const twiceSaid = (names: readonly string[]): string =>
  `Twice in your list, and added once: ${someOf(names, 8)}. If they are two people, add the other one by name.`;

/** Who was left out and why, those with the same reason together. */
export function outSaid(
  skipped: readonly { name: string; reason: string }[],
): string[] {
  const names = new Map<string, string[]>();
  for (const { name, reason } of skipped) {
    names.set(reason, [...(names.get(reason) ?? []), name]);
  }
  return [...names].map(
    ([reason, those]) => `Not added: ${those.join(", ")}. ${reason}`,
  );
}

/** A later part of many did not go through. Without a `rest` only the last answer got lost, or whoever is left is not to come. */
export const partSaid = (done: number, of: number, rest: number): string =>
  rest
    ? `${done} of ${of} are in. Go on with the rest.`
    : `${playersText(done)} added`;

/** "12 new · 3 on OpenScorer · 5 to decide". */
export function listSaid(lines: readonly Pasted[]): string {
  const count = (is: (as: Pasted["as"]) => boolean, what: string) => {
    const n = lines.filter((line) => is(line.as)).length;
    return n > 0 ? `${n} ${what}` : null;
  };
  return [
    count((as) => as === "new", "new"),
    count((as) => typeof as === "object", "on OpenScorer"),
    count((as) => as === "ask", "to decide"),
    count((as) => as === "out", "left out"),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Under a name of the list: what becomes of it. */
export function lineSaid({ name, like, why, as }: Pasted): string {
  if (typeof as === "object") {
    return [
      sameNamePlayer(name, [as]) ? null : `"${name}" in your list`,
      foundPlayerHint(as),
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (as === "new") return "New on OpenScorer";
  if (as === "out") return why ?? "Left out";
  return like.length > 1
    ? `May be one of ${like.length} players`
    : like[0]
      ? `Is this ${like[0].name}?`
      : (why ?? "Who is this?");
}
