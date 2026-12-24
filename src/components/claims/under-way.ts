"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import {
  answerClaim,
  claimPlayer,
  claimsToAnswer,
  moveClaim,
  myClaims,
  takePlayerLink,
  withdrawClaim,
} from "~/app/players/claims";
import {
  halfWay,
  rememberClaims,
  rememberedClaims,
  rememberHalfWay,
} from "~/lib/claims/on-device";
import type {
  Answer,
  ClaimState,
  ClaimToAnswer,
  MyClaim,
} from "~/lib/claims/types";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { getQueryClient } from "~/providers/query-provider";

/**
 * "This is me" at work, outside the dialogs that start it: closing one loses
 * nothing, and opened again it shows how far it is.
 */

/** What came of a yes or a no. */
export interface Answered {
  yes: boolean;
  state: ClaimState;
  /** Of the player's matches, how many have gone over. */
  moved: number;
}

interface Given extends Answered {
  /** Two may use one device. */
  by: string;
  /** The server no longer lists it. */
  claim: ClaimToAnswer;
}

interface UnderWay {
  busy: Record<string, boolean>;
  /** Why it did not work, by the same name. */
  failed: Record<string, string | null>;
  /** By question: on this visit, or a yes before it that is not through yet. */
  answered: Record<string, Given>;
}

const useUnderWay = create<UnderWay>(() => ({
  busy: {},
  failed: {},
  answered: {},
}));

/** What each is called: with the account, as two may use one device. */
export const doing = {
  say: (uid: string, playerId: string) => `${uid} say ${playerId}`,
  takeBack: (uid: string, claimId: string) => `${uid} back ${claimId}`,
  move: (uid: string, claimId: string) => `${uid} move ${claimId}`,
  answer: (uid: string, claimId: string) => `${uid} answer ${claimId}`,
};

export function useDoing(name: string) {
  const busy = useUnderWay((s) => s.busy[name] ?? false);
  const error = useUnderWay((s) => s.failed[name] ?? null);
  return { busy, error };
}

const lost = (): Answer<never> => ({
  data: null,
  error: NETWORK_ERROR_MESSAGE,
});

/** Does `work`, unless that is under way: a second tap sends nothing (null). */
async function once<T>(
  name: string,
  work: () => Promise<Answer<T>>,
): Promise<Answer<T> | null> {
  if (useUnderWay.getState().busy[name]) return null;
  const mark = (busy: boolean, error: string | null) =>
    useUnderWay.setState((s) => ({
      busy: { ...s.busy, [name]: busy },
      failed: { ...s.failed, [name]: error },
    }));
  mark(true, null);
  const answer = await work().catch(lost);
  mark(false, answer.error);
  return answer;
}

/** For React Query, which wants an error thrown: always one in words. */
export async function dataOf<T>(asked: Promise<Answer<T>>): Promise<T> {
  const answer = await asked.catch(lost);
  if (answer.error !== null) throw new Error(answer.error);
  return answer.data;
}

const mineKey = (uid: string) => ["my-claims", uid];

export const isOpen = ({ state }: MyClaim) =>
  state !== "done" && state !== "refused";

/**
 * Notes on this device which are open, so a later visit knows to ask, and
 * keeps one that has ended until that has been said. `all`: the server's
 * whole list, with those that ended before this device knew of them.
 */
function remember(uid: string, claims: readonly MyClaim[], all = false) {
  const kept = rememberedClaims(uid);
  const knew = ({ id }: MyClaim) => kept.find((k) => k.id === id);
  rememberClaims(uid, [
    ...claims
      .filter((c) => !all || isOpen(c) || knew(c))
      .map((c) => {
        const known = knew(c);
        // Asked anew, how it ended before is no news of this one.
        return known?.askedAt === c.askedAt
          ? known
          : { id: c.id, askedAt: c.askedAt };
      }),
    ...(all ? [] : kept.filter((k) => !claims.some((c) => c.id === k.id))),
  ]);
}

/** Changes what is shown of them; whether it is due to be asked for stays. */
function change(uid: string, how: (mine: MyClaim[]) => MyClaim[]) {
  const client = getQueryClient();
  client.setQueryData<MyClaim[]>(
    mineKey(uid),
    (mine) => how(mine ?? []),
    { updatedAt: client.getQueryState(mineKey(uid))?.dataUpdatedAt ?? 0 },
  );
}

function keep(uid: string, claim: MyClaim) {
  remember(uid, [claim]);
  change(uid, (mine) =>
    mine.some((c) => c.id === claim.id)
      ? mine.map((c) => (c.id === claim.id ? claim : c))
      : [claim, ...mine],
  );
}

/** Rounds in which nothing moved before it is left for later. */
const STUCK_AFTER = 5;

/**
 * Moves the matches, a batch at a time, until none is left. A batch that
 * fails leaves every match whole, and the next call goes on from there.
 */
async function carryOn(
  uid: string,
  claimId: string,
  tell: (claim: MyClaim) => void,
): Promise<MyClaim | null> {
  const answer = await once(doing.move(uid, claimId), async () => {
    let moved = -1;
    let still = 0;
    for (;;) {
      const next = await moveClaim(claimId);
      if (next.error !== null) return next;
      tell(next.data);
      if (next.data.state !== "moving") return next;
      // Another device may be at it too, so nothing new is no failure yet.
      still = next.data.moved > moved ? 0 : still + 1;
      if (still === STUCK_AFTER) {
        return { data: null, error: "Some matches are still to come. Try again." };
      }
      moved = next.data.moved;
      if (still) await new Promise((go) => setTimeout(go, 1000));
    }
  });
  return answer?.data ?? null;
}

export const moveMine = (uid: string, claimId: string) =>
  carryOn(uid, claimId, (claim) => keep(uid, claim));

/** Null: it did not work, or was under way already. */
async function say(
  uid: string,
  playerId: string,
  ask: () => Promise<Answer<MyClaim>>,
): Promise<MyClaim | null> {
  const claim = (await once(doing.say(uid, playerId), ask))?.data;
  if (!claim) return null;
  keep(uid, claim);
  return claim.state === "moving" ? moveMine(uid, claim.id) : claim;
}

/** "That's me." Answers once it is done, or waits for somebody. */
export const sayItsMe = (uid: string, playerId: string) =>
  say(uid, playerId, () => claimPlayer(playerId));

/** The same by the player's own link. */
export const takeLink = (uid: string, playerId: string, token: string) =>
  say(uid, playerId, () => takePlayerLink(token));

export async function takeBack(uid: string, claimId: string): Promise<void> {
  const answer = await once(doing.takeBack(uid, claimId), () =>
    withdrawClaim(claimId),
  );
  if (!answer) return;
  if (answer.error !== null) {
    // Answered in the meantime, perhaps: see how it stands.
    void getQueryClient().invalidateQueries({ queryKey: mineKey(uid) });
    return;
  }
  rememberClaims(uid, rememberedClaims(uid).filter((c) => c.id !== claimId));
  change(uid, (mine) => mine.filter((c) => c.id !== claimId));
}

/** They have been told how these ended. */
export function noteTold(uid: string, claimIds: readonly string[]) {
  rememberClaims(
    uid,
    rememberedClaims(uid).map((c) =>
      claimIds.includes(c.id) && !c.told ? { ...c, told: Date.now() } : c,
    ),
  );
}

/** Those whose match has been asked about on this visit: once will do. */
const askedAgain = new Set<string>();

/** What was left half way goes on, and what waited for a match may move now. */
function goOn(uid: string, claims: readonly MyClaim[], onDone: () => void) {
  for (const { id, state } of claims) {
    const again = state === "waits" && !askedAgain.has(id);
    if (state !== "moving" && !again) continue;
    askedAgain.add(id);
    void moveMine(uid, id).then((claim) => {
      if (claim?.state === "done") onDone();
    });
  }
}

const NONE: MyClaim[] = [];

/**
 * So often how it stands is asked again by itself, and for so long after
 * "That's me": whoever has to say yes may be right beside them. No longer, as
 * a look costs four reads for one team, and 121 for somebody in forty.
 */
const LOOK_EVERY_MS = 20 * 1000;
const LOOK_FOR_MS = 3 * 60 * 1000;

/** (Not by a clock that is hours behind either, which would look for as long.) */
const justAsked = ({ state, askedAt }: MyClaim) =>
  state === "asked" && Math.abs(Date.now() - Date.parse(askedAt)) < LOOK_FOR_MS;

/**
 * What this account said "That's me" to, the latest first, as far as it is
 * known here. The server is asked only while this device remembers an open
 * one, or with `ask`: a read is paid for.
 */
export function useMyClaims(
  uid: string | null | undefined,
  ask = false,
  /** Only about this one: for others that are open nothing is read again here. */
  playerId?: string,
): MyClaim[] {
  const router = useRouter();
  const wanted = (claims: MyClaim[] = NONE) =>
    playerId ? claims.filter((c) => c.player.id === playerId) : claims;
  const { data } = useQuery({
    queryKey: mineKey(uid ?? ""),
    enabled: Boolean(
      uid && (ask || rememberedClaims(uid).some((c) => !c.told)),
    ),
    queryFn: async () => {
      const claims = await dataOf(myClaims());
      remember(uid!, claims, true);
      // After these are in, which it changes.
      setTimeout(() => goOn(uid!, claims, () => router.refresh()));
      return claims;
    },
    staleTime: 2 * 60 * 1000,
    // The yes comes while they are in another app, or look at this.
    refetchOnWindowFocus: ({ state }) =>
      wanted(state.data).some(isOpen) ? "always" : true,
    refetchInterval: ({ state }) =>
      wanted(state.data).some(justAsked) ? LOOK_EVERY_MS : false,
  });
  return wanted(data);
}

/** What waits for this account's yes: of one team, or of all they run. */
export function useClaimsToAnswer(
  uid: string | null | undefined,
  teamId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ["claims-to-answer", uid ?? "", teamId],
    enabled: Boolean(uid) && enabled,
    queryFn: () => dataOf(claimsToAnswer(teamId)),
    staleTime: 5 * 60 * 1000,
    // The link for the group goes out from the team's page, and they come back to see who tapped it.
    refetchOnWindowFocus: teamId ? "always" : true,
  });
}

/** Taken back and asked again it has the same id, but is a new question. */
export const questionOf = ({ id, askedAt }: ClaimToAnswer) => `${id} ${askedAt}`;

/** What this account has answered, and what came of it. */
export function useAnswered(uid: string): Given[] {
  const answered = useUnderWay((s) => s.answered);
  return Object.values(answered).filter((a) => a.by === uid);
}

/** The questions this account is through with. */
export const answeredBefore = (uid: string): Set<string> =>
  new Set(
    Object.values(useUnderWay.getState().answered)
      .filter((a) => a.by === uid && a.state !== "moving")
      .map((a) => questionOf(a.claim)),
  );

function noteAnswer(by: string, claim: ClaimToAnswer, answer: Answered) {
  useUnderWay.setState((s) => ({
    answered: { ...s.answered, [questionOf(claim)]: { ...answer, by, claim } },
  }));
  // Whoever closes the page now goes on with it when they are back.
  rememberHalfWay(by, [
    ...halfWay(by).filter((h) => h.claim.id !== claim.id),
    ...(answer.state === "moving" ? [{ claim, moved: answer.moved }] : []),
  ]);
}

/** Moves what a yes gave away. Null: it stopped half way. */
export async function moveTheirs(
  uid: string,
  claim: ClaimToAnswer,
): Promise<ClaimState | null> {
  const end = await carryOn(uid, claim.id, ({ state, moved }) =>
    noteAnswer(uid, claim, { yes: true, state, moved }),
  );
  const why = useUnderWay.getState().failed[doing.move(uid, claim.id)];
  if (why && why !== NETWORK_ERROR_MESSAGE) {
    // Not theirs to finish any more, or not from here: the one who asked
    // goes on with it, and this is not said again at every visit.
    rememberHalfWay(uid, halfWay(uid).filter((h) => h.claim.id !== claim.id));
  }
  return end?.state ?? null;
}

/** Null: it did not work. */
export async function giveAnswer(
  uid: string,
  claim: ClaimToAnswer,
  yes: boolean,
): Promise<ClaimState | null> {
  const answer = await once(doing.answer(uid, claim.id), () =>
    answerClaim(claim.id, yes),
  );
  if (!answer?.data) return null;
  const { state } = answer.data;
  noteAnswer(uid, claim, { yes, state, moved: 0 });
  const client = getQueryClient();
  const { player } = claim;
  if (state === "refused") {
    // A link from before the no gives them nothing: the next one is new (`SendLinkDialog`).
    client.removeQueries({ queryKey: ["player-link", uid, player.id] });
  } else if (state !== "asked") {
    // One yes at a time: nobody else is asked about for that player.
    client.setQueriesData<ClaimToAnswer[]>(
      { queryKey: ["claims-to-answer", uid] },
      (list) => list?.filter((c) => c.id === claim.id || c.player.id !== player.id),
    );
  }
  return state === "moving" ? moveTheirs(uid, claim) : state;
}

/** Goes on with every yes that was left half way on an earlier visit. */
export function goOnWithAnswers(uid: string, onDone: () => void) {
  for (const { claim, moved } of halfWay(uid)) {
    if (useUnderWay.getState().answered[questionOf(claim)]) continue;
    noteAnswer(uid, claim, { yes: true, state: "moving", moved });
    void moveTheirs(uid, claim).then((state) => {
      if (state === "done") onDone();
    });
  }
}
