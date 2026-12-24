/**
 * Applies a replay batch's actions in order through the same server code the
 * scoring screen's server actions run (auth, scoring rights inside the
 * engine's transaction, cache invalidation, live-state refresh): those
 * functions are plain server functions here, called by name, so no build-
 * specific server action id is involved.
 */

import "server-only";
import {
  awardTeamPenalty,
  correctOverBowler,
  drawMatch,
  endInnings,
  reassignCurrentOverBowler,
  recordBall,
  replaceBatter,
  retirePlayer,
  setCurrentBatsmen,
  setCurrentBowler,
  setFollowOn,
  startSuperOver,
  swapBatters,
  undoLastBall,
  updateBall,
} from "~/app/matches/mutations";
import { addSquadPlayerQueued } from "~/app/teams/actions";
import type { ServerClient } from "~/lib/firebase/server";
import { isRefusal, isTryAgain } from "~/app/matches/errors";
import { parseScoreBasis, type ScoreBasis } from "~/lib/score-basis";
import { mergeScoringDeltas, type ScoringDelta } from "~/lib/scoring-delta";
import type {
  ReplayActionResult,
  ReplayBatchAction,
} from "~/lib/scoring-replay/protocol";
import {
  parseReplayAction,
  type ValidReplayAction,
} from "~/lib/scoring-replay/schemas";

/** What running one action came back with. */
interface RunOutcome {
  error: string | null;
  /** The documents it committed, when the mutation answers with them. */
  delta: ScoringDelta | null;
  /**
   * It writes no scoring document (a player put in a squad): its `delta`
   * is neither known nor needed, and the batch's is made of the others'.
   */
  offScore?: boolean;
  /** Refused by its own rules (not the engine's): final all the same. */
  refused?: boolean;
}

const withoutDelta = (res: { error: string | null }): RunOutcome => ({
  error: res.error,
  delta: null,
});

const withDelta = (res: {
  error: string | null;
  delta?: ScoringDelta | null;
}): RunOutcome => ({ error: res.error, delta: res.delta ?? null });

/**
 * Runs one action; its id goes to the engine as the idempotency key
 * (`p_client_action_id`), so an action it has already applied is not
 * applied again. `basis`: the score it was entered against, for the
 * actions the scoring screen predicts (the engine refuses them once the
 * score has moved on); corrections name their balls and need none.
 */
async function run(
  matchId: string,
  action: ValidReplayAction,
  basis: ScoreBasis | null,
): Promise<RunOutcome> {
  const id = action.id;
  switch (action.type) {
    case "recordBall": {
      const { bowlerId, batsmanId, nonStrikerId, event } = action.payload;
      return withDelta(
        await recordBall({
          matchId,
          bowlerId,
          batsmanId,
          nonStrikerId,
          event,
          clientActionId: id,
          basis,
        }),
      );
    }
    case "undoLastBall":
      return withDelta(await undoLastBall(matchId, id, basis));
    case "endInnings":
      return withoutDelta(
        await endInnings(
          matchId,
          id,
          action.payload.inningsNumber ?? null,
          action.payload.declared === true,
        ),
      );
    case "setFollowOn":
      return withoutDelta(
        await setFollowOn(matchId, action.payload.enforce, id),
      );
    case "drawMatch":
      return withoutDelta(await drawMatch(matchId, id));
    case "startSuperOver":
      return withoutDelta(await startSuperOver(matchId, id));
    case "setBatsmen":
      return withDelta(
        await setCurrentBatsmen(
          matchId,
          action.payload.strikerId,
          action.payload.nonStrikerId,
          id,
          basis,
        ),
      );
    case "setBowler":
      return withDelta(
        await setCurrentBowler(matchId, action.payload.bowlerId, id, basis),
      );
    case "retireBatter":
      return withDelta(
        await retirePlayer(matchId, {
          ...action.payload,
          clientActionId: id,
          basis,
        }),
      );
    case "awardPenalty":
      return withDelta(
        await awardTeamPenalty(matchId, {
          ...action.payload,
          clientActionId: id,
          basis,
        }),
      );
    case "reassignOverBowler":
      return withoutDelta(
        await reassignCurrentOverBowler(matchId, action.payload.bowlerId, id),
      );
    case "replaceBatter":
      return withoutDelta(
        await replaceBatter(
          matchId,
          action.payload.fromId,
          action.payload.toId,
          id,
        ),
      );
    case "updateBall":
      return withoutDelta(
        await updateBall({ matchId, ...action.payload, clientActionId: id }),
      );
    case "swapBatters":
      return withoutDelta(
        await swapBatters({ matchId, ...action.payload, clientActionId: id }),
      );
    case "correctOverBowler":
      return withoutDelta(
        await correctOverBowler({
          matchId,
          ...action.payload,
          clientActionId: id,
        }),
      );
    case "addSquadPlayer": {
      // Its own id is what a new player's profile id is worked out from:
      // sent again, it names the same player.
      const added = await addSquadPlayerQueued(matchId, action.payload, id);
      return {
        error: added.error,
        delta: null,
        offScore: true,
        refused: added.refused,
      };
    }
  }
}

type ActionMemory = {
  recent_client_actions?: string[] | null;
  current_innings?: number | null;
};

/**
 * Client action ids the match has already applied (the engine's own
 * memory: `recent_client_actions` on the match and on its current innings),
 * to report a replay as "duplicate". The engine still refuses a duplicate
 * on its own; these reads only label it.
 */
async function appliedActionIds(
  db: ServerClient,
  matchId: string,
): Promise<Set<string>> {
  const { data } = await db
    .from("matches")
    .select("recent_client_actions, current_innings")
    .eq("id", matchId)
    .maybeSingle();
  const match = data as ActionMemory | null;
  const { data: innings } = await db
    .from("innings")
    .select("recent_client_actions")
    .eq("match_id", matchId)
    .eq("innings_number", match?.current_innings ?? 1)
    .maybeSingle();
  const ids = [
    ...(match?.recent_client_actions ?? []),
    ...((innings as ActionMemory | null)?.recent_client_actions ?? []),
  ];
  return new Set(ids);
}

/**
 * An action the server code answered with `error`. A refusal by the
 * engine's rules is final (`action_refused`): the client gives up on it,
 * and on what it queued after it, and re-reads, instead of sending it again
 * while the scorer waits.
 */
function failureOf(
  id: string,
  error: string,
  refused = false,
): ReplayActionResult {
  return {
    id,
    status: "failed",
    code: refused || isRefusal(error) ? "action_refused" : "action_failed",
    error,
  };
}

/**
 * An action sent again because its reply was lost: what follows its save
 * (the points table, the scoreboard) may have been lost with it.
 */
async function settleRepeated(
  db: ServerClient,
  matchId: string,
  mayReopen: boolean,
) {
  const { error } = await db.rpc("settle_match", {
    p_match_id: matchId,
    p_may_reopen: mayReopen,
  });
  if (error) console.error("replay: settle_match failed:", error);
}

/** Actions that can take back a finished match's result. */
const REOPENING = new Set([
  "undoLastBall",
  "updateBall",
  "startSuperOver",
  "awardPenalty",
]);

/** The ids in a payload that are no player's. */
const NO_PLAYER = ["matchId", "teamId", "inningsId", "ballId", "fromBallId", "toBallId"];

/**
 * A player whose id changed before the phone heard of it (a merge by hand,
 * "This is me", an invited player's first sign-in) is still named by the one
 * they had. The rules refuse that one everywhere, and the phone gives up on
 * what is refused and on every ball behind it. So after a refusal everybody
 * gets the id they have in this match now; the same `actions` when nobody's
 * has changed, null when the database did not say. It is a read for each
 * player named, and none for what is not refused.
 */
async function withIdsOfNow(
  db: ServerClient,
  matchId: string,
  actions: ReplayBatchAction[],
): Promise<ReplayBatchAction[] | null> {
  const ids = new Set<string>();
  JSON.stringify(actions.map((a) => a.payload), (key, value: unknown) => {
    const isPlayer = key.endsWith("Id") && !NO_PLAYER.includes(key);
    if (isPlayer && typeof value === "string") ids.add(value);
    return value;
  });
  const { data, error } = await db.rpc<Record<string, string>>("players_now", {
    p_match_id: matchId,
    p_user_ids: [...ids],
  });
  if (error && isTryAgain(error.message)) return null;
  const now = new Map(Object.entries(data ?? {}));
  if (!now.size) return actions;
  return actions.map((action) => {
    const payload = JSON.parse(
      JSON.stringify(action.payload ?? {}),
      (_, value: unknown) => (typeof value === "string" && now.get(value)) || value,
    ) as { userId?: string; isNew?: boolean };
    // A player who was new then is there by now: not to be made once more.
    if (now.has((action.payload as typeof payload | null)?.userId ?? "")) payload.isNew = false;
    return { ...action, payload };
  });
}

const samePayload = (a: ReplayBatchAction, b: ReplayBatchAction) =>
  JSON.stringify(a.payload ?? {}) === JSON.stringify(b.payload ?? {});

/** What {@link replayActions} did. */
export interface Replayed {
  results: ReplayActionResult[];
  delta: ScoringDelta | null;
  /**
   * The database did not answer for the action after `results`: nothing was
   * decided about it, so it has no result, and the client keeps it (and
   * what follows) to be sent again.
   */
  unanswered: boolean;
}

/**
 * Applies `actions` in order and stops at the first failure: the actions
 * after it are not attempted (and get no result), so the client keeps them
 * queued in order behind the failed one. `delta`: the documents the applied
 * actions committed (see `ReplayResponse.delta`).
 */
export async function replayActions(
  db: ServerClient,
  matchId: string,
  actions: ReplayBatchAction[],
): Promise<Replayed> {
  // Only an action sent before can have been applied already.
  const seen = actions.some((a) => a.resent)
    ? await appliedActionIds(db, matchId)
    : new Set<string>();
  const results: ReplayActionResult[] = [];
  const deltas: Array<ScoringDelta | null> = [];
  let unanswered = false;
  // With the ids of now, once a refusal had them looked up.
  let named = actions;
  for (let i = 0; i < actions.length; i += 1) {
    const raw = named[i]!;
    const parsed = parseReplayAction(matchId, raw);
    if (!parsed.ok) {
      results.push({
        id: raw.id,
        status: "failed",
        code: parsed.code,
        error: parsed.error,
      });
      break;
    }
    if (seen.has(raw.id)) {
      results.push({ id: raw.id, status: "duplicate" });
      continue;
    }
    let outcome: RunOutcome;
    try {
      outcome = await run(matchId, parsed.action, parseScoreBasis(raw.basis));
    } catch (err) {
      console.error(`replay: ${raw.type} failed:`, err);
      outcome = {
        error: err instanceof Error ? err.message : String(err),
        delta: null,
      };
    }
    if (outcome.error && !outcome.refused && isTryAgain(outcome.error)) {
      unanswered = true;
      break;
    }
    if (outcome.error) {
      const failed = failureOf(raw.id, outcome.error, outcome.refused);
      if (failed.code === "action_refused") {
        // Each time: another may have changed since the last look.
        const now = await withIdsOfNow(db, matchId, actions);
        if (now && !samePayload(now[i]!, raw)) {
          // The same one again, by the ids they have now.
          named = now;
          i -= 1;
          continue;
        }
        unanswered = !now;
      }
      if (!unanswered) results.push(failed);
      break;
    }
    seen.add(raw.id);
    if (!outcome.offScore) deltas.push(outcome.delta);
    results.push({ id: raw.id, status: "applied" });
  }
  // A duplicate wrote nothing this time, so its documents are unknown.
  const duplicates = new Set(
    results.filter((r) => r.status === "duplicate").map((r) => r.id),
  );
  const repeated = duplicates.size > 0;
  if (repeated) {
    const mayReopen = actions.some(
      (a) => duplicates.has(a.id) && REOPENING.has(a.type),
    );
    await settleRepeated(db, matchId, mayReopen);
  }
  const delta = repeated ? null : mergeScoringDeltas(deltas);
  return { results, delta, unanswered };
}
