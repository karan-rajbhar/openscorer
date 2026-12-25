import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { toast } from "@/bridge/toast";
import { useOnline } from "@/bridge/use-online";
import { noteRuns } from "@/claims/kept";
import { requestIds } from "@/data/one-request";
import { useGoOn } from "@/data/use-making";
import { useSending } from "@/data/use-sending";
import { loadSetup, looksLikeOutsideOpponent, mayPlayForClub, onlyTeamOf, saveSetup, setupAfter, setupBlocker, sidesAfter, type MatchBefore, type SetupTeam } from "~/app/matches/create/match-setup";
import { useAlsoScoring } from "~/app/matches/create/use-also-scoring";
import { createMatch } from "~/app/matches/mutations";
import { createTeamQuick } from "~/app/teams/actions";
import { createTournamentTeam } from "~/app/tournaments/actions";
import type { ClubSide } from "~/lib/firebase/types";
import { leadsTeam } from "~/lib/firebase/who-may";
import { useClubRecordsQuery, useMatchWizardDataQuery, useMatchWizardScopeQuery, useTournamentRegistrationsQuery } from "~/lib/hooks/useMatchQueries";
import { whyNotDone } from "~/lib/network-error";
import { rememberScorer } from "~/lib/offline-match-cache";
import { distinctShortName } from "~/lib/utils";
import { lastTeams, matchToMake, NOTHING_SET, sidesToChoose, valuesOf, withTournament, type Details, type Rules, type Side } from "./setup";
import { withAdded } from "./who-can-join";

/** For the teams made here: also when the page was left after a lost answer and opened again. */
const teamRequests = requestIds();

/** Those of several lists, each once. */
const each = <V extends { id: string }>(...lists: (readonly V[] | undefined)[]): V[] =>
  [...new Map(lists.flatMap((list) => list ?? []).map((v): [string, V] => [v.id, v])).values()];

/**
 * A match being put together: what is chosen, what may be, and what is still
 * missing. It begins as the last one was, or as the one it goes by (`before`:
 * "Play again"). Everything is kept until the match is there, whatever the
 * signal does meanwhile.
 */
export function useNewMatch(uid: string, asked: { tournamentId?: string; clubId?: string }, before?: MatchBefore | null) {
  const queries = useQueryClient();
  const online = useOnline();
  const [{ recentTeamIds, lastTeam1Id, ...last }] = useState(() => setupAfter(before, loadSetup()));
  const [rules, setRules] = useState<Rules>(last);
  const [details, setDetails] = useState({ ...NOTHING_SET, venue: before?.venue ?? "" });
  const [tournamentId, setTournamentId] = useState(asked.tournamentId ?? "");
  const [askedClub, setAskedClub] = useState(asked.clubId ?? before?.club_id ?? "");
  // For a club, last time's team may be another's: it is offered, not filled in.
  const [ids, setIds] = useState<Record<Side, string>>({ 1: asked.clubId ? "" : lastTeam1Id, 2: "" });
  /** Teams made here, each with the tournament it was entered in as it was made. */
  const [made, setMade] = useState<{ team: SetupTeam; tournamentId: string }[]>([]);
  const [added, setAdded] = useState<Record<string, { id: string; name: string }[]>>({});
  const [counted, setCounted] = useState<{ pair: string; side: ClubSide } | null>(null);
  const { busy: saving, once } = useSending("new-match");
  const { made: isThere, goOn } = useGoOn();
  /** Kept with the page: the same two teams tomorrow are another match. */
  const [requests] = useState(requestIds);
  const [problem, setProblem] = useState<string | null>(null);

  const wizard = useMatchWizardDataQuery(uid, Boolean(before));
  // Read again without a signal it answers with no teams: those there stay.
  const [mine, setMine] = useState(wizard.data);
  if (wizard.data && wizard.data !== mine && !(wizard.data.error && mine)) setMine(wizard.data);
  const entered = useTournamentRegistrationsQuery(tournamentId);
  // A tournament's teams are known by name once it is known which they are.
  const scope = useMatchWizardScopeQuery({ tournamentId: entered.data && tournamentId, clubId: tournamentId ? "" : askedClub, tournamentTeamIds: [...(entered.data ?? [])] });
  const teams = each<SetupTeam>(made.map((m) => m.team), mine?.teams, scope.data?.teams).map((t) => withAdded(t, added[t.id]));
  const runs = new Set(mine?.clubAdminIds);

  const tournaments = each(mine?.tournaments, scope.data?.tournaments);
  const tournament = tournaments.find((t) => t.id === tournamentId);
  const organises = Boolean(tournament && (tournament.created_by === uid || (tournament.club_id && runs.has(tournament.club_id))));
  // Opened from a tournament: its rules, as soon as they are known.
  const [ruled, setRuled] = useState(!asked.tournamentId);
  if (!ruled && tournament) {
    setRuled(true);
    setRules(withTournament(rules, tournament));
  }

  // The club goes with your team, unless you run it.
  const first = teams.find((t) => t.id === ids[1]);
  const clubId = askedClub && !tournamentId && (!first || mayPlayForClub(askedClub, first, runs)) ? askedClub : "";
  const from = {
    teams, userId: uid, playerTeamIds: mine?.playerTeamIds ?? [], clubAdminIds: runs, tournamentId, clubId,
    tournamentTeamIds: new Set([...(entered.data ?? []), ...made.filter((m) => m.tournamentId === tournamentId).map((m) => m.team.id)]),
    isTournamentOrganizer: organises,
  };
  const choices = sidesToChoose(from);
  const may = { 1: choices[1].flatMap((g) => g.teams), 2: choices[2].flatMap((g) => g.teams) };
  // One chosen before counts only while it may be chosen.
  const sides = { 1: may[1].find((t) => t.id === ids[1]), 2: may[2].find((t) => t.id === ids[2]) };

  // Your team's own club may be neither one you run nor the one asked for.
  const ownClub = sides[1]?.club_id;
  const own = useMatchWizardScopeQuery({ clubIds: ownClub && !runs.has(ownClub) && ownClub !== askedClub ? [ownClub] : [] });
  const clubs = each(mine?.clubs, scope.data?.clubs, own.data?.clubs);

  // A club counts everyone's figures, or leaves an outside team's out.
  const [ours, theirs] = [sides[1]?.player_ids ?? [], sides[2]?.player_ids ?? []];
  const oursPlayed = useClubRecordsQuery(theirs.length ? clubId : "", ours);
  const theirsPlayed = useClubRecordsQuery(clubId, theirs);
  const outside = looksLikeOutsideOpponent({ clubId, opponentPlayerIds: theirs, yourTeamHasClubRecords: oursPlayed.data, hasClubRecords: theirsPlayed.data });
  const pair = `${clubId} ${ids[1]} ${ids[2]}`;
  const clubSide: ClubSide = counted?.pair === pair ? counted.side : outside ? "team1" : "both";
  // A quick thumb is there before the answer, and a visitor's figures would count.
  const deciding = [oursPlayed, theirsPlayed].some((q) => q.isLoading && q.failureCount === 0);

  // What could not be read is answered with nothing in it.
  const lost = Boolean(scope.data && (tournamentId
    ? !tournament || (entered.data?.size && !scope.data.teams.length)
    : askedClub && !scope.data.clubs.some((c) => c.id === askedClub)));
  const also = useAlsoScoring(uid, tournamentId, before?.id);
  const [again, setAgain] = useState(before);
  const known = Boolean(mine && !mine.error && !lost && (scope.data || !(tournamentId || (again && askedClub))));
  // Both teams of the match before, now that it is known which may still be chosen.
  if (again && known) {
    const [may1, may2] = [new Set(may[1].map((t) => t.id)), new Set(may[2].map((t) => t.id))];
    const { team1Id, team2Id, clubSide: side } = sidesAfter(again, may1, may2);
    // An opponent made on the spot is missing in the list of an earlier page: only one read since says that a team is not theirs.
    if ((team1Id && team2Id) || (wizard.isFetchedAfterMount && !wizard.error && wizard.data === mine)) {
      setAgain(null);
      setIds({ 1: team1Id, 2: team2Id });
      setCounted({ pair: `${clubId} ${team1Id} ${team2Id}`, side });
    }
  }
  const ready = known && !again;
  // Nothing remembered, chosen or made here yet (an opponent made here is one more team they run): the one team somebody runs is theirs.
  const only = ready && !lastTeam1Id && !ids[1] && !ids[2] && !made.length && onlyTeamOf(from);
  if (only) setIds({ 1: only, 2: "" });
  const retry = useCallback(() => {
    // One that is still on its way is left to arrive.
    for (const area of ["matchWizardData", "tournamentRegistrations", "matchWizardScope"]) void queries.invalidateQueries({ queryKey: [area] }, { cancelRefetch: false });
  }, [queries]);
  // Other pages try again by themselves; these answers do not count as failed.
  const failed = lost || Boolean(!ready && wizard.data?.error);
  useEffect(() => {
    if (!failed) return undefined;
    const again = setInterval(retry, 5_000);
    return () => clearInterval(again);
  }, [failed, retry]);
  const trouble = ready ? null : (wizard.error ?? entered.error ?? scope.error ?? (wizard.data?.error ? new Error(wizard.data.error) : lost || !online ? new Error("offline") : null));
  const missing = setupBlocker(valuesOf(rules, details, sides[1], sides[2]), new Set(may[1].map((t) => t.id)), new Set(may[2].map((t) => t.id)), organises);

  /** A new team, in the tournament at once. Null: it was not made, and the person was told why. */
  const makeTeam = async (name: string): Promise<SetupTeam | null> => {
    const short = distinctShortName(name, teams.map((t) => t.short_name));
    const request = `${tournamentId} ${name}`;
    const answer = await (tournamentId
      ? createTournamentTeam(tournamentId, name, short, teamRequests.of(request))
      : createTeamQuick(name, short, teamRequests.of(request)).then(({ data, error }) => ({ team: data, error }))
    ).catch((e) => ({ team: null, error: whyNotDone(e), lost: true }));
    // Known here already, so only the next page reads them again. Without an
    // answer it may be there all the same: then the list is to show it.
    for (const queryKey of [["matchWizardData"], ["tournamentRegistrations"]]) void queries.invalidateQueries({ queryKey, refetchType: "lost" in answer ? "active" : "none" });
    void queries.invalidateQueries({ queryKey: ["app"] });
    // With an error it is made, but not in the tournament: the same request again enters it.
    if (!answer.team || answer.error) {
      toast.error(answer.error ?? "The team was not made. Try again.");
      return null;
    }
    teamRequests.done(request);
    noteRuns(uid);
    const team = { ...answer.team, created_by: uid, player_count: 0 };
    setMade((all) => [{ team, tournamentId }, ...all]);
    return team;
  };

  const create = () => once("create", async () => {
    const [team1, team2] = [sides[1], sides[2]];
    if (missing || !team1 || !team2) return;
    setProblem(null);
    const match = matchToMake(rules, details, team1, team2, { tournamentId, clubId, clubSide });
    const off = also.people.filter((p) => !p.on).map((p) => p.id);
    // Sent again after no answer came it is one match; with something changed, another. "Now" is no change, nor is a scorer who came to light only since.
    const request = JSON.stringify({ ...match, scheduledAt: details.later && match.scheduledAt, off });
    const answer = await createMatch({ ...match, ...also.chosen }, requests.of(request)).catch((e) => ({ data: null, error: whyNotDone(e) }));
    const id = (answer.data as { id?: string } | null)?.id;
    if (answer.error || !id) {
      setProblem(answer.error ?? "The match was not made. Try again.");
      return;
    }
    saveSetup(rules, team1.id, team2.id);
    rememberScorer(id, uid);
    // Every list it is in now, and the page this one was opened from.
    for (const queryKey of [["matches"], ["myUpcoming"], ["app"]]) void queries.invalidateQueries({ queryKey });
    goOn("The match is made", details.later ? `/matches/${id}` : `/matches/${id}/score`);
  });

  return {
    uid, online, busy: saving !== null || isThere || deciding || also.loading, problem, forget: () => setProblem(null), create, makeTeam,
    rules, setRules,
    details, setDetails: (more: Partial<Details>) => setDetails((d) => ({ ...d, ...more })),
    /** Who scored the match before with them, and scores this one too. */
    also,
    teams, choices, sides, recentTeamIds,
    lastTime: lastTeams(recentTeamIds, choices, { 1: sides[1]?.id, 2: sides[2]?.id }),
    /** "Your team" and the opponent; two teams to who runs the tournament. */
    names: organises ? { 1: "First team", 2: "Second team" } : { 1: "Your team", 2: "Opponent" },
    choose: (side: Side, id: string) => setIds((all) => ({ ...all, [side]: id })),
    /** Into a tournament a new team comes only on its organiser's word. */
    mayMake: !tournamentId || organises,
    organises,
    mayAddTo: (team: SetupTeam) => leadsTeam(team, uid) || Boolean(team.club_id && runs.has(team.club_id)),
    joined: (teamId: string, people: { id: string; name: string }[]) => {
      setAdded((all) => ({ ...all, [teamId]: [...(all[teamId] ?? []), ...people] }));
      void queries.invalidateQueries({ queryKey: ["matchWizardData"], refetchType: "none" });
    },
    tournaments, tournament,
    playIn: (id: string) => {
      setTournamentId(id);
      setRuled(true);
      const chosen = tournaments.find((t) => t.id === id);
      if (chosen) setRules((r) => withTournament(r, chosen));
    },
    clubs: clubs.filter((c) => mayPlayForClub(c.id, sides[1], runs)), club: clubs.find((c) => c.id === clubId), setClub: setAskedClub,
    clubSide, setClubSide: (side: ClubSide) => setCounted({ pair, side }),
    missing, ready, trouble,
    /** More teams of the club are on their way, or will be with a signal. */
    loading: scope.isPending && scope.fetchStatus !== "idle",
    retry,
  };
}

export type NewMatch = ReturnType<typeof useNewMatch>;
