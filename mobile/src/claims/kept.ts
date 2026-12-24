import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ClaimState, MyClaim, NamedPlayer } from "~/lib/claims/types";

/**
 * What this phone remembers of "That's me", for each person who signs in on
 * it: so that the server is asked only while something is open, what was cut
 * off goes on, and how it ended is said once. No phone code: tested in
 * `src/lib/app-claims`.
 */
export interface Kept {
  /** One's own that are open, and those that are over until that was read. `trouble`: why the rest could not be moved just now. */
  mine: (MyClaim & { trouble?: string })[];
  /** Somebody else's one said yes to, until all of it is moved. */
  others: { id: string; state: ClaimState }[];
  /** Who is called like them, and when the server was asked that (0: never). */
  found: NamedPlayer[];
  foundAt: number;
  /** "None of these is me." */
  notMe: string[];
  /** They run a team: Home asks who waits for their answer, though they may be in no squad. */
  runs?: boolean;
}

const NOTHING: Kept = { mine: [], others: [], found: [], foundAt: 0, notMe: [] };

const useStore = create<Record<string, Kept>>()(
  persist((): Record<string, Kept> => ({}), { name: "openscorer-this-is-me", storage: createJSONStorage(() => localStorage) }),
);

export const useKept = (uid: string): Kept => useStore((all) => all[uid] ?? NOTHING);
export const keptOf = (uid: string): Kept => useStore.getState()[uid] ?? NOTHING;

const change = (uid: string, to: (kept: Kept) => Partial<Kept>): void => {
  useStore.setState((all) => {
    const kept = all[uid] ?? NOTHING;
    return { [uid]: { ...kept, ...to(kept) } };
  });
};

export const isOver = ({ state }: { state: ClaimState }): boolean => state === "done" || state === "refused";

/** Once it is over that player is gone, or somebody else: not one to be found any more. */
const stillThere = (found: NamedPlayer[], claims: readonly MyClaim[]) =>
  found.filter((p) => !claims.some((c) => isOver(c) && c.player.id === p.id));

/** How one of theirs stands now. */
export const keep = (uid: string, claim: MyClaim): void =>
  change(uid, ({ mine, found }) => ({
    mine: mine.some((c) => c.id === claim.id) ? mine.map((c) => (c.id === claim.id ? claim : c)) : [claim, ...mine],
    found: stillThere(found, [claim]),
  }));

/**
 * All of theirs, as the server has them. One that is over is news only if it
 * was open here. `asked`: those known when the question was sent, as one made
 * since is not in the answer. True when one has become theirs: what the pages
 * show is from before.
 */
export const keepAll = (uid: string, said: readonly MyClaim[], asked: readonly string[]): boolean => {
  const open = keptOf(uid).mine.filter((c) => !isOver(c));
  change(uid, ({ mine, found }) => ({
    mine: [
      ...mine.filter((c) => !said.some((s) => s.id === c.id) && (isOver(c) || !asked.includes(c.id))),
      ...said.filter((s) => !isOver(s) || mine.some((c) => c.id === s.id)),
    ],
    found: stillThere(found, said),
  }));
  return said.some((s) => s.state === "done" && open.some((c) => c.id === s.id));
};

/** The server would not move the rest. Gone with its next answer. */
export const keepTrouble = (uid: string, claimId: string, trouble: string): void =>
  change(uid, ({ mine }) => ({ mine: mine.map((c) => (c.id === claimId ? { ...c, trouble } : c)) }));

/** It is over and they have read it, or they took it back. */
export const drop = (uid: string, claimId: string): void => change(uid, ({ mine }) => ({ mine: mine.filter((c) => c.id !== claimId) }));

/** They have seen what is theirs now. */
export const dropDone = (uid: string): void => change(uid, ({ mine }) => ({ mine: mine.filter((c) => c.state !== "done") }));

/** What became of a yes to somebody else. Null, or over: nothing more to do. */
export const keepYes = (uid: string, id: string, state: ClaimState | null): void =>
  change(uid, ({ others }) => {
    const rest = others.filter((c) => c.id !== id);
    return { others: state === "moving" || state === "waits" ? [...rest, { id, state }] : rest };
  });

/** They made a team here, or its page says that they run it. */
export const noteRuns = (uid: string): void => {
  if (keptOf(uid).runs) return;
  try {
    change(uid, () => ({ runs: true }));
  } catch {
    // The phone is full: known until the app is closed.
  }
};

export const keepFound = (uid: string, found: NamedPlayer[], foundAt = Date.now()): void => change(uid, () => ({ found, foundAt }));

export const notThese = (uid: string, players: readonly NamedPlayer[]): void =>
  change(uid, ({ notMe }) => ({ notMe: [...new Set([...notMe, ...players.map((p) => p.id)])] }));

/** Those they have not said "That's me" to. */
export const unsaid = (players: readonly NamedPlayer[], mine: readonly MyClaim[]): NamedPlayer[] =>
  players.filter((p) => !mine.some((c) => c.player.id === p.id));

/** Who they may be, asked by itself: nobody they said they are not. Somebody added later is asked about again. */
export const offered = ({ found, mine, notMe }: Kept): NamedPlayer[] => unsaid(found, mine).filter((p) => !notMe.includes(p.id));
