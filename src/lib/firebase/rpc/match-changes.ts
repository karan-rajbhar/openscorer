/**
 * Changes to a match other than a delivery that touch more than one record
 * (its settings, a revised target, ending it early) or go by what it is at
 * that moment (who goes on from it), each in one transaction: all of it is
 * saved or none of it is, so an action that failed can simply be tried again.
 */

import type {
  AbandonParams,
  MatchSettingsUpdate,
  PlannedChange,
  PutThroughParams,
  TargetRevision,
} from "~/lib/match-changes";
import {
  dlsChange,
  endEarlyChange,
  putThroughChange,
  settingsChange,
  targetRevisionChange,
} from "~/lib/match-changes";
import type { InningsRow, MatchesRow } from "../types";
import type { WithId } from "../scoring/tx";
import { changeMatch, type ScoringContext } from "./scoring";

/** Why the match may not be changed that way; null when it was. */
export interface MatchChangeReply {
  refused: string | null;
}

/** An action as sent: what to do, and what it needs. */
export type MatchChangeRequest =
  | { kind: "settings"; settings: MatchSettingsUpdate }
  | { kind: "target"; revision: TargetRevision }
  | { kind: "dls"; inningsId: string; targetRuns: number; overs: number }
  | { kind: "end_early"; params: AbandonParams }
  | ({ kind: "put_through" } & PutThroughParams);

function planOf(
  request: MatchChangeRequest,
  match: MatchesRow,
  innings: WithId<InningsRow>[],
  now: string,
): PlannedChange {
  switch (request.kind) {
    case "settings":
      return settingsChange(match, innings, request.settings);
    case "target":
      return targetRevisionChange(match, innings, request.revision);
    case "dls":
      return dlsChange(match, innings, request);
    case "end_early":
      return endEarlyChange(match, innings, request.params, now);
    case "put_through":
      return putThroughChange(match, request);
  }
}

export async function applyMatchChange(
  ctx: ScoringContext,
  matchId: string,
  request: MatchChangeRequest,
): Promise<MatchChangeReply> {
  const refused = await changeMatch(ctx, matchId, (match, innings, now) =>
    planOf(request, match, innings, now),
  );
  return { refused };
}
