/**
 * Server-side dispatcher for the named procedures the app calls through
 * `client.rpc(name, args)`. Each name maps to a TypeScript port of the
 * former Postgres function.
 */

import { playersNow } from "./claim-docs";
import {
  mergePlayer,
  playerLeftover,
  previewPlayerMerge,
  removeLeftoverPlayer,
} from "./merge-player";
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { askingAgain } from "../after-save";
import type { AppUser } from "../auth-types";
import type { DataSource } from "../datasource";
import { DbQueryError } from "../query-builder";
import type * as StorageModule from "../storage";
import { parseScoreBasis } from "~/lib/score-basis";
import {
  canDeleteMatch,
  canProduceOverlay,
  isClubAdmin,
  isClubMember,
  isMatchAdmin,
  isTeamMember,
  isTournamentOrganiser,
} from "./auth-helpers";
import { deleteAuction } from "~/lib/auction/store";
import { assertMayAdd } from "~/lib/blocks/store";
import {
  changeMatchScorer,
  inviteEmail,
  invitedToMatch,
  revokeInvitation,
  takeInviteBack,
} from "./access";
import { ID_MAX, isShortText } from "../scoring/ball-docs";
import { changeMatchStreamer, inviteStreamerEmail } from "./streamers";
import {
  changeTournamentScorer,
  inviteTournamentScorer,
} from "./tournament-scorers";
import {
  answerClaim,
  claimPlayer,
  claimsAfterMatch,
  claimsToAnswer,
  findMyself,
  makePlayerLink,
  moveClaim,
  myClaims,
  playersWithoutAccount,
  readPlayerLink,
  takePlayerLink,
  withdrawClaim,
  type ClaimContext,
} from "./claims";
import { deleteMatch, deleteUnplayedFixtures } from "./delete-match";
import { deleteTeam, whyTeamStays } from "./delete-team";
import { applyMatchChange, type MatchChangeRequest } from "./match-changes";
import {
  addTeamPlayer,
  addTeamPlayers,
  checkUsernameAvailable,
  createTeamPlayer,
  ensureOwnProfile,
  updateOwnUsername,
} from "./profiles";
import { assertHasSay, playersOfOthers } from "./whose-player";
import {
  awardPenaltyRuns,
  correctOverBowler,
  drawMatch,
  endByPar,
  endInnings,
  reassignOverBowler,
  replaceBatter,
  replacePlayer,
  recomputeInningsRpc,
  recordBall,
  retireBatter,
  setCurrentBatsmen,
  setCurrentBowler,
  setFollowOn,
  settleMatchAsScorer,
  startSuperOver,
  swapBatters,
  undoLastBall,
  updateBall,
  type RecordBallArgs,
  type ScoringContext,
  type UpdateBallArgs,
} from "./scoring";
import { isAllowanceKind, spendAllowance } from "./allowance";
import { recalculateTournamentStandings } from "./standings";
import { endTurn, takeTurn } from "./turns";
import {
  bumpLiveState,
  ensureLiveState,
  liveRowOf,
  writeLiveState,
} from "../live-state";
import { ensureLiveScorecard } from "../scorecard-refresh";
import { clubMilestoneAggregates } from "../club-milestones";
import { matchBallLog } from "../match-ball-log";

export interface RpcContext {
  db: Firestore | null;
  ds: DataSource;
  uid: string | null;
  user: AppUser | null;
  /** Whether the account was disabled in Firebase Auth (server only). */
  isBlocked?: (uid: string) => Promise<boolean>;
  /** The files that were uploaded (server only). */
  storage?: typeof StorageModule.storage;
}

type Args = Record<string, unknown>;

function str(args: Args, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || !value) {
    throw new DbQueryError(`invalid_input: missing ${key}`, "22000");
  }
  return value;
}

function optStr(args: Args, key: string): string | null {
  const value = args[key];
  return typeof value === "string" && value ? value : null;
}

function strs(args: Args, key: string): string[] {
  const value = args[key];
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

function optNum(args: Args, key: string): number | null {
  const value = args[key];
  return typeof value === "number" ? value : null;
}

/** Procedures that can answer with a {@link ScoringDelta}. */
const WITH_DELTA = new Set([
  "record_ball",
  "undo_last_ball",
  "set_current_batsmen",
  "set_current_bowler",
  "retire_batter",
  "award_penalty_runs",
]);
/** So can these, taken whatever was scored since the screen was read. */
const CORRECTIONS = new Set([
  "update_ball",
  "swap_batters",
  "correct_over_bowler",
  "reassign_over_bowler",
  "replace_batter",
]);

export async function callRpc(
  name: string,
  args: Args,
  ctx: RpcContext,
  scoringContext?: ScoringContext,
): Promise<unknown> {
  if (!isShortText(args.p_client_action_id, ID_MAX)) {
    throw new DbQueryError("invalid_input", "22000");
  }
  const scoring: ScoringContext = scoringContext ?? {
    db: ctx.db,
    ds: ctx.ds,
    uid: ctx.uid,
    // Offline-queue replays: an action already applied is not applied again.
    clientActionId: optStr(args, "p_client_action_id"),
    // The score the scorer's screen showed when they made it: refused when
    // the score has moved since (another phone scored meanwhile).
    basis: parseScoreBasis(args.p_basis),
    // For live_state.last_change (who scored last), from the session.
    scorerName:
      ctx.user?.user_metadata?.full_name ?? ctx.user?.user_metadata?.name ?? null,
  };
  const claims: ClaimContext = { ...scoring, isBlocked: ctx.isBlocked };
  // `p_with_delta`: answer `{ result, delta }`, the delta being the match's
  // documents as committed (the scoring screen updates from it instead of
  // re-reading its state).
  const corrects = CORRECTIONS.has(name);
  if (args.p_with_delta === true && (corrects || WITH_DELTA.has(name))) {
    const sink = { matchId: str(args, "p_match_id"), corrects, value: null };
    const result = await callRpc(
      name,
      { ...args, p_with_delta: false },
      ctx,
      { ...scoring, delta: sink },
    );
    return { result, delta: sink.value };
  }
  switch (name) {
    case "record_ball":
      return recordBall(scoring, args as unknown as RecordBallArgs);
    case "undo_last_ball":
      return undoLastBall(scoring, str(args, "p_match_id"));
    case "update_ball":
      return updateBall(scoring, args as unknown as UpdateBallArgs);
    case "swap_batters":
      return swapBatters(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_innings_id: str(args, "p_innings_id"),
        p_from_ball_id: str(args, "p_from_ball_id"),
        p_to_ball_id: optStr(args, "p_to_ball_id"),
        p_striker_id: optStr(args, "p_striker_id"),
      });
    case "correct_over_bowler":
      return correctOverBowler(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_innings_id: str(args, "p_innings_id"),
        p_over_number: Number(args.p_over_number),
        p_bowler_id: str(args, "p_bowler_id"),
      });
    case "end_innings":
      return endInnings(
        scoring,
        str(args, "p_match_id"),
        optNum(args, "p_innings_number"),
        args.p_declared === true,
      );
    case "draw_match":
      return drawMatch(scoring, str(args, "p_match_id"));
    case "end_by_par":
      return endByPar(scoring, str(args, "p_match_id"), Number(args.p_par));
    case "set_follow_on":
      return setFollowOn(
        scoring,
        str(args, "p_match_id"),
        args.p_enforce === true,
      );
    case "start_super_over":
      return startSuperOver(scoring, str(args, "p_match_id"));
    case "recompute_innings":
      return recomputeInningsRpc(scoring, str(args, "p_innings_id"));
    case "award_penalty_runs":
      return awardPenaltyRuns(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_runs: Number(args.p_runs),
        p_type: str(args, "p_type"),
        p_reason: optStr(args, "p_reason"),
        p_team_id: optStr(args, "p_team_id"),
      });
    case "retire_batter":
      return retireBatter(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_player_id: str(args, "p_player_id"),
        p_type: str(args, "p_type"),
        p_reason: optStr(args, "p_reason"),
      });
    case "reassign_over_bowler":
      return reassignOverBowler(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_bowler_id: str(args, "p_bowler_id"),
      });
    case "replace_batter":
      return replaceBatter(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_from_id: str(args, "p_from_id"),
        p_to_id: str(args, "p_to_id"),
      });
    case "replace_player":
      return replacePlayer(scoring, {
        p_match_id: str(args, "p_match_id"),
        p_from_id: str(args, "p_from_id"),
        p_to_id: str(args, "p_to_id"),
      });
    case "player_leftover":
      return playerLeftover(ctx.ds, str(args, "p_user_id"), optStr(args, "p_match_id"));
    case "remove_leftover_player":
      return removeLeftoverPlayer(ctx.ds, ctx.uid, {
        matchId: str(args, "p_match_id"),
        teamId: str(args, "p_team_id"),
        userId: str(args, "p_user_id"),
      });
    case "preview_player_merge":
      return previewPlayerMerge(ctx.ds, ctx.uid, {
        teamId: str(args, "p_team_id"),
        from: str(args, "p_from_id"),
        to: str(args, "p_to_id"),
      });
    case "merge_player":
      return mergePlayer(scoring, {
        teamId: str(args, "p_team_id"),
        from: str(args, "p_from_id"),
        to: str(args, "p_to_id"),
      });
    case "players_now":
      return playersNow(ctx.ds, strs(args, "p_user_ids"), optStr(args, "p_match_id"));
    case "find_myself":
      return findMyself(claims);
    case "players_without_account":
      return playersWithoutAccount(ctx.ds, str(args, "p_team_id"));
    case "my_claims":
      return myClaims(claims);
    case "claim_player":
      return claimPlayer(claims, str(args, "p_player_id"));
    case "withdraw_claim":
      await withdrawClaim(claims, str(args, "p_claim_id"));
      return null;
    case "move_claim":
      return moveClaim(claims, str(args, "p_claim_id"));
    case "claims_to_answer":
      return claimsToAnswer(claims, optStr(args, "p_team_id"));
    case "answer_claim":
      return answerClaim(claims, str(args, "p_claim_id"), args.p_yes === true);
    case "claims_after_match":
      // Server-only: a match has ended.
      return claimsAfterMatch(claims, str(args, "p_match_id"));
    case "make_player_link":
      return makePlayerLink(claims, str(args, "p_team_id"), str(args, "p_player_id"));
    case "read_player_link":
      return readPlayerLink(claims, str(args, "p_token"));
    case "take_player_link":
      return takePlayerLink(claims, str(args, "p_token"));
    case "set_current_batsmen":
      return setCurrentBatsmen(
        scoring,
        str(args, "p_match_id"),
        str(args, "p_striker_id"),
        // Null: the striker bats on alone.
        args.p_non_striker_id === null ? null : str(args, "p_non_striker_id"),
      );
    case "set_current_bowler":
      return setCurrentBowler(
        scoring,
        str(args, "p_match_id"),
        str(args, "p_bowler_id"),
      );
    case "settle_match":
      // Server-only: after an action the match had already applied was sent
      // again (`settleMatch`).
      return settleMatchAsScorer(
        scoring,
        str(args, "p_match_id"),
        args.p_may_reopen === true,
      );
    case "change_match":
      // Server-only: the actions check what they send (`app/matches/input`).
      return applyMatchChange(
        scoring,
        str(args, "p_match_id"),
        args.p_change as MatchChangeRequest,
      );
    case "refresh_live_state":
      // Server-only (the browser client rejects unknown names): server
      // actions call this after changing anything the scoreboard shows.
      return writeLiveState(ctx.ds, str(args, "p_match_id"), ctx.db);
    case "bump_live_state":
      // Server-only, like refresh_live_state: a change the scoreboard does
      // not show.
      return bumpLiveState(ctx.ds, str(args, "p_match_id"), ctx.db);
    case "get_live_state": {
      // The scoreboard row from `live_state` (1 read), built once for
      // matches that predate it.
      const doc = await ensureLiveState(ctx.ds, str(args, "p_match_id"), ctx.db);
      if (!doc) return null;
      // The stream's graphics go by when it changed.
      return {
        ...liveRowOf(doc),
        updated_at: doc.updated_at,
        last_change_at: doc.last_change?.at ?? null,
      };
    }
    case "ensure_live_scorecard":
      // The match's `live_scorecard` doc, built once for matches that
      // predate it (viewers then listen to it directly).
      return ensureLiveScorecard(ctx.ds, str(args, "p_match_id"), ctx.db);
    case "match_ball_log":
      // Server-only: a match's ball log, completed innings from their
      // archives (built here the first time; see ball-log-archive.ts).
      return matchBallLog(
        { ds: ctx.ds, db: ctx.db },
        str(args, "p_match_id"),
      );
    case "club_milestones": {
      // Server-only: the club page's milestone aggregates (a few reads
      // instead of every club match).
      const live = Number(args.p_live_count ?? 0);
      return clubMilestoneAggregates(
        ctx.ds,
        str(args, "p_club_id"),
        Number.isFinite(live) && live > 0 ? Math.floor(live) : 0,
      );
    }
    case "recalculate_tournament_standings":
      await askingAgain(() =>
        recalculateTournamentStandings(ctx.ds, str(args, "p_tournament_id")),
      );
      return null;
    case "spend_allowance": {
      if (!ctx.uid) throw new DbQueryError("Authentication required", "42501");
      const kind = str(args, "p_kind");
      if (!isAllowanceKind(kind)) {
        throw new DbQueryError(`invalid_input: ${kind}`, "22000");
      }
      const count = args.p_count === undefined ? 1 : args.p_count;
      return spendAllowance(ctx, ctx.uid, kind, count as number);
    }
    case "take_turn":
      // Server-only, like end_turn: `inTurn` (`~/lib/made-once`).
      return takeTurn({ ds: ctx.ds, db: ctx.db }, str(args, "p_what"));
    case "end_turn":
      await endTurn(ctx.ds, str(args, "p_what"));
      return null;
    case "ensure_own_profile":
      return ensureOwnProfile(ctx.ds, ctx.user);
    case "invite_email":
      return inviteEmail(
        ctx.ds,
        ctx.uid,
        str(args, "p_email"),
        optStr(args, "p_match_id"),
      );
    case "invite_streamer":
      return inviteStreamerEmail(
        ctx.ds,
        ctx.uid,
        str(args, "p_email"),
        str(args, "p_match_id"),
      );
    case "change_match_scorer":
      return changeMatchScorer(
        ctx.ds,
        str(args, "p_match_id"),
        str(args, "p_user_id"),
        args.p_scores === true,
        ctx.uid,
      );
    case "change_match_streamer":
      return changeMatchStreamer(
        ctx.ds,
        str(args, "p_match_id"),
        str(args, "p_user_id"),
        args.p_streams === true,
        ctx.uid,
      );
    // The list first, then its matches: said again, these two finish what a
    // database that did not answer left.
    case "change_tournament_scorer":
      return askingAgain(() =>
        changeTournamentScorer(
          ctx.ds,
          str(args, "p_tournament_id"),
          str(args, "p_user_id"),
          args.p_scores === true,
          ctx.uid,
        ),
      );
    case "invite_tournament_scorer":
      return askingAgain(() =>
        inviteTournamentScorer(
          ctx.ds,
          ctx.uid,
          str(args, "p_email"),
          str(args, "p_tournament_id"),
        ),
      );
    case "invited_tournament_scorers":
      return invitedToMatch(
        ctx.ds,
        ctx.uid,
        str(args, "p_tournament_id"),
        "scorer_tournament_ids",
      );
    case "take_tournament_scorer_invite_back":
      await takeInviteBack(
        ctx.ds,
        ctx.uid,
        str(args, "p_invitation_id"),
        str(args, "p_tournament_id"),
        "scorer_tournament_ids",
      );
      return null;
    case "revoke_invitation":
      return revokeInvitation(ctx.ds, ctx.uid, str(args, "p_invitation_id"));
    case "invited_scorers":
    case "invited_streamers":
      return invitedToMatch(
        ctx.ds,
        ctx.uid,
        str(args, "p_match_id"),
        name === "invited_scorers" ? "scorer_match_ids" : "streamer_match_ids",
      );
    case "take_scorer_invite_back":
    case "take_streamer_invite_back":
      await takeInviteBack(
        ctx.ds,
        ctx.uid,
        str(args, "p_invitation_id"),
        str(args, "p_match_id"),
        name === "take_scorer_invite_back"
          ? "scorer_match_ids"
          : "streamer_match_ids",
      );
      return null;
    case "update_own_username":
      return updateOwnUsername(ctx.ds, ctx.uid, str(args, "p_username"));
    case "check_username_available":
      return checkUsernameAvailable(
        ctx.ds,
        optStr(args, "p_username"),
        optStr(args, "p_current_user_id") ?? ctx.uid,
      );
    case "create_team_player":
      return createTeamPlayer(
        ctx.ds,
        ctx.uid,
        str(args, "p_team_id"),
        str(args, "p_full_name"),
        typeof args.p_jersey_number === "number" ? args.p_jersey_number : null,
        optStr(args, "p_match_id"),
        optStr(args, "p_request_id"),
      );
    case "assert_has_say":
      // Server-only: for the team page's actions on a player without an
      // account (put the name right, invite them), one copy with the rpcs'.
      if (!ctx.uid) throw new DbQueryError("Authentication required", "42501");
      await assertHasSay(ctx.ds, ctx.uid, str(args, "p_user_id"), {
        every: args.p_every === true,
      });
      return null;
    case "players_of_others": {
      // Server-only: for who runs a team, the guests in it they have no say
      // over, each with the team they are from.
      if (!ctx.uid) return {};
      const others = await playersOfOthers(ctx.ds, strs(args, "p_user_ids"), { people: [ctx.uid] });
      return Object.fromEntries(
        [...others].map(([id, [from]]) => [id, { id: from!.id, name: String(from!.name ?? "") }]),
      );
    }
    case "add_team_players":
      return addTeamPlayers(
        ctx.ds,
        ctx.uid,
        str(args, "p_team_id"),
        strs(args, "p_user_ids"),
        optStr(args, "p_match_id"),
      );
    case "add_team_player":
      return addTeamPlayer(
        ctx.ds,
        ctx.uid,
        str(args, "p_team_id"),
        str(args, "p_user_id"),
        optStr(args, "p_match_id"),
        args.p_queued === true,
      );
    case "assert_may_add":
      // Server-only: for actions that add or name somebody themselves.
      if (!ctx.uid) throw new DbQueryError("Authentication required", "42501");
      await assertMayAdd(ctx.ds, ctx.uid, str(args, "p_user_id"));
      return null;
    case "delete_match":
      return deleteMatch(
        { ds: ctx.ds, db: ctx.db, uid: ctx.uid },
        str(args, "p_match_id"),
        typeof args.p_confirm_title === "string" ? args.p_confirm_title : "",
      );
    case "preview_delete_team":
      return whyTeamStays({ ds: ctx.ds, uid: ctx.uid }, str(args, "p_team_id"));
    case "delete_team":
      return deleteTeam(
        {
          ds: ctx.ds,
          db: ctx.db,
          uid: ctx.uid,
          deletePhotos: async (id) => ctx.storage?.from("team-logos").removeAll(id),
        },
        str(args, "p_team_id"),
      );
    case "delete_unplayed_fixtures":
      return deleteUnplayedFixtures(
        { ds: ctx.ds, db: ctx.db, uid: ctx.uid },
        str(args, "p_tournament_id"),
      );
    case "delete_auction": {
      // The tournament's player auction, for whoever may delete it.
      const tournamentId = str(args, "p_tournament_id");
      if (!(await isTournamentOrganiser(ctx.ds, tournamentId, ctx.uid))) {
        throw new DbQueryError(
          "not_authorized: Only the tournament's organisers can delete its auction",
          "42501",
        );
      }
      return deleteAuction(ctx.ds, tournamentId);
    }
    case "can_delete_match":
      return canDeleteMatch(
        ctx.ds,
        optStr(args, "p_match_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    case "is_match_admin":
      return isMatchAdmin(
        ctx.ds,
        optStr(args, "p_match_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    case "can_produce_overlay":
      return canProduceOverlay(
        ctx.ds,
        optStr(args, "p_match_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    case "is_club_admin":
      return isClubAdmin(
        ctx.ds,
        optStr(args, "p_club_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    case "is_club_member":
      return isClubMember(
        ctx.ds,
        optStr(args, "p_club_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    case "is_team_member":
      return isTeamMember(
        ctx.ds,
        optStr(args, "p_team_id"),
        optStr(args, "p_user_id") ?? ctx.uid,
      );
    default:
      throw new DbQueryError(`function ${name} does not exist`, "42883");
  }
}
