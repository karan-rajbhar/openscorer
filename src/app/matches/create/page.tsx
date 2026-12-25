"use client";

import { ScreenBar } from "~/components/ds/screen";
import { CouldNotLoad } from "~/components/ui/could-not-load";
import { SignInRequired } from "~/components/ui/sign-in-required";
import {
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  Suspense,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, Loader2, RotateCcw } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { segmentedItem, segmentedTrack } from "~/components/ui/segmented";
import { ClubSideChoice } from "~/components/matches/club-side-choice";
import type { ClubSide } from "~/lib/firebase/types";
import { ListCard, ListRow, RowTick } from "~/components/ds/list";
import { PageContainer } from "~/components/layout/page";
import { useAuth } from "~/lib/auth";
import {
  useClubRecordsQuery,
  useMatchBeforeQuery,
  useMatchWizardDataQuery,
  useMatchWizardScopeQuery,
  useTournamentRegistrationsQuery,
} from "~/lib/hooks/useMatchQueries";
import { useMyPlayers } from "~/lib/hooks/useMyPlayers";
import { rememberScorer } from "~/lib/offline-match-cache";
import { cn } from "~/lib/utils";
import { createMatch } from "../mutations";
import { createTeamQuick } from "../../teams/actions";
import { useTournamentTeam } from "~/components/teams/use-tournament-team";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { teammatesOf } from "~/lib/player-search";
import type { MatchFormat } from "../types";
import {
  beforeWords,
  defaultTitle,
  fieldError,
  FORMAT_PRESETS,
  formatForOvers,
  LIMITS,
  loadSetup,
  looksLikeOutsideOpponent,
  mayPlayForClub,
  onlyTeamOf,
  saveSetup,
  setupAfter,
  setupBlocker,
  sidesAfter,
  teamGroups,
  TEST_DAYS_DEFAULT,
  tournamentRules,
  type MatchBefore,
  type SetupTeam,
  type TournamentRulesSource,
} from "./match-setup";
import { followOnLeadFor, MATCH_DAYS } from "~/lib/multi-innings";
import { TeamPicker, type CreateTeamResult } from "./team-picker";
import { useAlsoScoring } from "./use-also-scoring";
import { QuickPlayers } from "./quick-players";

interface TournamentOption extends TournamentRulesSource {
  id: string;
  name: string;
  created_by?: string | null;
  club_id?: string | null;
}

interface ClubOption {
  id: string;
  name: string;
  owner_id?: string | null;
}

/** `before`: the match this one goes by ("Play again"), if any. */
function MatchSetupForm({
  userId,
  before,
}: {
  userId: string;
  before?: MatchBefore | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTournamentId = searchParams.get("tournamentId") ?? "";
  const urlClubId = searchParams.get("clubId") ?? "";
  const queryClient = useQueryClient();
  const ids = {
    overs: useId(),
    wickets: useId(),
    balls: useId(),
    when: useId(),
    datetime: useId(),
    title: useId(),
    venue: useId(),
    tournament: useId(),
    club: useId(),
    umpire1: useId(),
    umpire2: useId(),
    more: useId(),
    blocker: useId(),
  };

  // Mounted only on the client (after auth resolves), so reading
  // localStorage in the initializer cannot cause a hydration mismatch.
  const [stored] = useState(() => setupAfter(before, loadSetup()));
  const [team1Id, setTeam1Id] = useState(stored.lastTeam1Id);
  const [team2Id, setTeam2Id] = useState("");
  const [matchFormat, setMatchFormat] = useState<MatchFormat>(
    stored.matchFormat,
  );
  const [overs, setOvers] = useState(String(stored.oversPerInnings));
  // Custom matches may give each side two innings; a Test always does.
  const [customInnings, setCustomInnings] = useState<1 | 2>(
    stored.inningsPerSide,
  );
  const [days, setDays] = useState(stored.days);
  const [wickets, setWickets] = useState(String(stored.wicketsPerInnings));
  const [lastManStands, setLastManStands] = useState(stored.lastManStands);
  const [ballsPerOver, setBallsPerOver] = useState(String(stored.ballsPerOver));
  const [wideCountsAsBallFaced, setWideCountsAsBallFaced] = useState(
    stored.wideCountsAsBallFaced,
  );
  const [wideRunsToBatsman, setWideRunsToBatsman] = useState(
    stored.wideRunsToBatsman,
  );
  const [noballExtrasToBatsman, setNoballExtrasToBatsman] = useState(
    stored.noballExtrasToBatsman,
  );
  const [when, setWhen] = useState<"now" | "later">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState(before?.venue ?? "");
  const [umpire1, setUmpire1] = useState("");
  const [umpire2, setUmpire2] = useState("");
  const [tournamentId, setTournamentId] = useState(urlTournamentId);
  const [clubId, setClubId] = useState(urlClubId || (before?.club_id ?? ""));
  const [moreOpen, setMoreOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdTeams, setCreatedTeams] = useState<SetupTeam[]>([]);
  // Players added inline, per team (their count and ids join the team's).
  const [addedPlayers, setAddedPlayers] = useState<Record<string, string[]>>(
    {},
  );
  const addPlayer = (teamId: string) => (player: { id: string }) =>
    setAddedPlayers((p) => ({ ...p, [teamId]: [...(p[teamId] ?? []), player.id] }));
  // "Whose stats count" as answered for one club and pair of teams;
  // otherwise the guess (`looksLikeOutsideOpponent`) applies.
  const [sideChoice, setSideChoice] = useState<{
    key: string;
    side: ClubSide;
  } | null>(null);

  const {
    data: wizardData,
    isLoading: wizardLoading,
    isFetchedAfterMount: readSince,
    error: wizardQueryError,
    refetch,
  } = useMatchWizardDataQuery(userId, Boolean(before));
  const { data: registeredSet } = useTournamentRegistrationsQuery(tournamentId);
  /** Teams made here for a tournament, by its id: they are in it. */
  const [enteredTeams, setEnteredTeams] = useState<Record<string, string[]>>(
    {},
  );
  const tournamentTeamIds = useMemo(
    () => new Set([...(registeredSet ?? []), ...(enteredTeams[tournamentId] ?? [])]),
    [registeredSet, enteredTeams, tournamentId],
  );

  // The selected tournament's and club's teams, and those documents.
  const { data: scopeData, isLoading: scopeLoading } = useMatchWizardScopeQuery({
    tournamentId,
    clubId,
    tournamentTeamIds: [...tournamentTeamIds],
  });

  const teams = useMemo(() => {
    const created = new Set(createdTeams.map((t) => t.id));
    return uniqueById([
      ...createdTeams,
      ...((wizardData?.teams ?? []) as SetupTeam[]).filter(
        (t) => !created.has(t.id),
      ),
      ...((scopeData?.teams ?? []) as SetupTeam[]).filter(
        (t) => !created.has(t.id),
      ),
    ]).map((t) => {
      // Read again meanwhile, the team has them itself.
      const added = addedPlayers[t.id]?.filter(
        (id) => !t.player_ids?.includes(id),
      );
      if (!added?.length) return t;
      return {
        ...t,
        player_count: (t.player_count ?? 0) + added.length,
        player_ids: [...(t.player_ids ?? []), ...added],
      };
    });
  }, [createdTeams, wizardData?.teams, scopeData?.teams, addedPlayers]);
  // The people on the user's teams: offered first when adding by name.
  const teammates = useMemo(() => teammatesOf(teams), [teams]);
  // And the regulars among them, kept on the device: ticked off a list to
  // fill a side made for the day.
  const myPlayers = useMyPlayers(userId);
  const tournaments = uniqueById([
    ...((wizardData?.tournaments ?? []) as TournamentOption[]),
    ...((scopeData?.tournaments ?? []) as TournamentOption[]),
  ]);
  const scopedClubs = uniqueById([
    ...((wizardData?.clubs ?? []) as ClubOption[]),
    ...((scopeData?.clubs ?? []) as ClubOption[]),
  ]);
  const clubAdminIds = useMemo(
    () => new Set<string>(wizardData?.clubAdminIds ?? []),
    [wizardData?.clubAdminIds],
  );

  /** The tournament's own format, overs and wickets, where it sets them. */
  const applyTournamentRules = (t: TournamentOption) => {
    const rules = tournamentRules(t);
    if (rules.format === "Test") {
      setMatchFormat("Test");
      if (rules.days) setDays(rules.days);
    } else if (rules.format && rules.overs) {
      setMatchFormat(rules.format);
      setOvers(String(rules.overs));
    }
    if (rules.wickets) setWickets(String(rules.wickets));
    setLastManStands(Boolean(t.last_man_stands));
  };

  // A tournament link sets the rules once its list has loaded.
  const [appliedTournament, setAppliedTournament] = useState("");
  if (urlTournamentId && appliedTournament !== urlTournamentId) {
    const t = tournaments.find((x) => x.id === urlTournamentId);
    if (t) {
      setAppliedTournament(urlTournamentId);
      applyTournamentRules(t);
    }
  }

  const pickTournament = (id: string) => {
    setTournamentId(id);
    const t = tournaments.find((x) => x.id === id);
    if (t) applyTournamentRules(t);
  };

  const selectedTournament = tournaments.find((t) => t.id === tournamentId);
  const selectedClub = scopedClubs.find((c) => c.id === clubId);
  const isTournamentOrganizer = Boolean(
    selectedTournament &&
      (selectedTournament.created_by === userId ||
        (selectedTournament.club_id &&
          clubAdminIds.has(selectedTournament.club_id))),
  );

  const groups = useMemo(
    () =>
      teamGroups({
        teams,
        userId,
        playerTeamIds: wizardData?.playerTeamIds ?? [],
        clubAdminIds,
        tournamentId,
        clubId,
        tournamentTeamIds,
        isTournamentOrganizer,
      }),
    [
      teams,
      userId,
      wizardData?.playerTeamIds,
      clubAdminIds,
      tournamentId,
      clubId,
      tournamentTeamIds,
      isTournamentOrganizer,
    ],
  );
  const [again, setAgain] = useState(before);
  // Nothing remembered, chosen or made here yet (an opponent made here is one
  // more team they run): the one team somebody runs is theirs.
  const only =
    !again &&
    !stored.lastTeam1Id &&
    !team1Id &&
    !team2Id &&
    createdTeams.length === 0 &&
    // Known by now which clubs they run, and whether the tournament is theirs.
    wizardData &&
    !wizardData.error &&
    (!tournamentId || selectedTournament) &&
    onlyTeamOf({ teams, userId, clubAdminIds, clubId, isTournamentOrganizer });
  if (only) setTeam1Id(only);
  const eligible1 = new Set(groups.team1.flatMap((g) => g.teams.map((t) => t.id)));
  const eligible2 = new Set(groups.team2.flatMap((g) => g.teams.map((t) => t.id)));
  const also = useAlsoScoring(userId, tournamentId, before?.id);
  // The match before: both its teams, once it is known which may be chosen,
  // and its club only for someone who may put a match in it. An opponent made
  // meanwhile is missing in the list of an earlier page: only one read since
  // says that a team is not theirs.
  const sides =
    again && wizardData && !wizardData.error && !scopeLoading
      ? sidesAfter(again, eligible1, eligible2)
      : null;
  if (
    sides &&
    ((sides.team1Id && sides.team2Id) || (readSince && !wizardQueryError))
  ) {
    const first = teams.find((t) => t.id === sides.team1Id);
    if (clubId && !mayPlayForClub(clubId, first, clubAdminIds)) {
      // Asked once more, now that other teams may be chosen.
      setClubId("");
    } else {
      setAgain(null);
      setTeam1Id(sides.team1Id);
      setTeam2Id(sides.team2Id);
      setSideChoice({
        key: `${clubId}:${sides.team1Id}:${sides.team2Id}`,
        side: sides.clubSide,
      });
    }
  }
  // A remembered team only counts while it is still eligible.
  const effectiveTeam1 = eligible1.has(team1Id) ? team1Id : "";
  const team1 = teams.find((t) => t.id === effectiveTeam1);
  const team2 = teams.find((t) => t.id === team2Id);
  const without = (exclude: string) => (g: { label: string; teams: SetupTeam[] }) => ({
    ...g,
    teams: g.teams.filter((t) => t.id !== exclude),
  });
  const team1Options = groups.team1.map(without(team2Id)).filter((g) => g.teams.length);
  const team2Options = groups.team2.map(without(effectiveTeam1)).filter((g) => g.teams.length);

  const selectableTournaments = tournaments.filter(
    (t) =>
      t.id === urlTournamentId ||
      t.id === tournamentId ||
      t.created_by === userId ||
      (t.club_id && clubAdminIds.has(t.club_id)),
  );
  // The picked teams' clubs may be offered as the match's club too.
  const { data: teamClubs } = useMatchWizardScopeQuery({
    clubIds: [team1?.club_id, team2?.club_id].filter(
      (id): id is string => !!id && !scopedClubs.some((c) => c.id === id),
    ),
  });
  const clubs = uniqueById([
    ...scopedClubs,
    ...((teamClubs?.clubs ?? []) as ClubOption[]),
  ]);
  const selectableClubs = clubs.filter(
    (c) =>
      c.id === urlClubId ||
      c.id === clubId ||
      clubAdminIds.has(c.id) ||
      team1?.club_id === c.id ||
      team2?.club_id === c.id,
  );
  const clubName = clubs.find((c) => c.id === clubId)?.name ?? "the club";

  // A club match against an outside team counts only your side for the club.
  const { data: yourTeamHasClubRecords } = useClubRecordsQuery(
    team2?.player_ids?.length ? clubId : "",
    team1?.player_ids ?? [],
  );
  const { data: opponentHasClubRecords } = useClubRecordsQuery(
    clubId,
    team2?.player_ids ?? [],
  );
  const sideKey = `${clubId}:${effectiveTeam1}:${team2Id}`;
  const guessedSide: ClubSide = looksLikeOutsideOpponent({
    clubId,
    opponentPlayerIds: team2?.player_ids,
    yourTeamHasClubRecords,
    hasClubRecords: opponentHasClubRecords,
  })
    ? "team1"
    : "both";
  const clubSide: ClubSide =
    sideChoice?.key === sideKey ? sideChoice.side : guessedSide;

  // A Test: two innings a side, no overs limit; Custom may have two too.
  const isTest = matchFormat === "Test";
  const inningsPerSide: 1 | 2 =
    isTest ? 2 : matchFormat === "Custom" ? customInnings : 1;
  const twoInnings = inningsPerSide === 2;
  const oversNum = Number(overs);
  /** Null: no overs limit (a Test). */
  const oversLimit = isTest ? null : oversNum;
  const wicketsNum = Number(wickets);
  const ballsNum = Number(ballsPerOver);
  const teamsLoading = (wizardLoading && teams.length === 0) || Boolean(again);
  const loadError =
    (wizardQueryError instanceof Error ? wizardQueryError.message : null) ||
    wizardData?.error ||
    null;

  let blocker = teamsLoading
    ? "Loading teams"
    : setupBlocker(
        {
          team1Id: effectiveTeam1,
          team2Id,
          oversPerInnings: oversLimit,
          inningsPerSide,
          days,
          wicketsPerInnings: wicketsNum,
          ballsPerOver: ballsNum,
          when,
          scheduledAt,
        },
        eligible1,
        eligible2,
        isTournamentOrganizer,
      );
  if (
    !blocker &&
    tournamentId &&
    tournamentTeamIds.size > 0 &&
    !tournamentTeamIds.has(effectiveTeam1)
  ) {
    blocker = `Your team is not registered in ${selectedTournament?.name ?? "this tournament"}`;
  }
  if (!blocker && also.loading) blocker = "Loading the other scorers";

  const pickFormat = (format: MatchFormat) => {
    setMatchFormat(format);
    const preset = FORMAT_PRESETS.find((p) => p.format === format);
    if (preset?.overs) setOvers(String(preset.overs));
    // A Test is played over days: five unless chosen before.
    if (format === "Test" && !twoInnings) setDays(TEST_DAYS_DEFAULT);
  };

  const changeOvers = (value: string) => {
    setOvers(value);
    const n = Number(value);
    // A two-innings Custom match keeps its name whatever its overs.
    if (Number.isInteger(n) && n > 0 && !twoInnings) {
      setMatchFormat(formatForOvers(n));
    }
  };

  const pickTeam = (side: 1 | 2, id: string) => {
    if (side === 1) {
      setTeam1Id(id);
      if (id === team2Id) setTeam2Id("");
    } else {
      setTeam2Id(id);
      if (id === effectiveTeam1) setTeam1Id("");
    }
  };

  const makeTournamentTeam = useTournamentTeam();
  const createTeam = async (
    name: string,
    shortName: string,
  ): Promise<CreateTeamResult> => {
    let made: { id: string; name: string; short_name: string | null; club_id?: string | null };
    try {
      if (tournamentId) {
        // For a tournament's match the new team is entered in it too.
        const res = await makeTournamentTeam(tournamentId, name, shortName);
        if (!res.team) return res;
        made = res.team;
        const id = made.id;
        setEnteredTeams((all) => ({
          ...all,
          [tournamentId]: [...(all[tournamentId] ?? []), id],
        }));
      } else {
        const res = await createTeamQuick(name, shortName);
        if (res.error || !res.data) {
          return { team: null, error: res.error ?? "The team could not be created" };
        }
        made = res.data;
      }
    } catch {
      return { team: null, error: NETWORK_ERROR_MESSAGE };
    }
    const team: SetupTeam = {
      id: made.id,
      name: made.name,
      short_name: made.short_name,
      club_id: made.club_id ?? null,
      created_by: userId,
      player_count: 0,
    };
    setCreatedTeams((prev) => [team, ...prev]);
    void queryClient.invalidateQueries({ queryKey: ["matchWizardData"] });
    if (tournamentId) {
      void queryClient.invalidateQueries({
        queryKey: ["tournamentRegistrations", tournamentId],
      });
    }
    return { team, error: null };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blocker || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    let result: Awaited<ReturnType<typeof createMatch>>;
    try {
      result = await createMatch({
        title: title.trim() || defaultTitle(team1, team2),
        matchFormat,
        oversPerInnings: oversLimit,
        inningsPerSide,
        ...(twoInnings ? { days } : {}),
        wicketsPerInnings: wicketsNum,
        lastManStands,
        ballsPerOver: ballsNum,
        wideCountsAsBallFaced,
        wideRunsToBatsman,
        noballExtrasToBatsman,
        // No fields here: as the match before had them, if there is one.
        goldenBall: stored.goldenBall,
        maxBallsPerOver: stored.maxBallsPerOver,
        freeHit: stored.freeHit,
        noBallCountsAsBallFaced: stored.noBallCountsAsBallFaced,
        team1Id: effectiveTeam1,
        team2Id,
        venue: venue.trim() || undefined,
        scheduledAt:
          when === "now"
            ? new Date().toISOString()
            : new Date(scheduledAt).toISOString(),
        umpire1Name: umpire1.trim() || undefined,
        umpire2Name: umpire2.trim() || undefined,
        tournamentId: tournamentId || undefined,
        clubId: clubId || undefined,
        clubSide: clubId ? clubSide : undefined,
        ...also.chosen,
      });
    } catch {
      setSubmitError(NETWORK_ERROR_MESSAGE);
      setSubmitting(false);
      return;
    }
    if (result.error || !result.data) {
      setSubmitError(result.error ?? "The match could not be created");
      setSubmitting(false);
      return;
    }
    saveSetup(
      {
        matchFormat,
        // A Test sends no overs: keep the last figure for the next match.
        oversPerInnings: isTest ? stored.oversPerInnings : oversNum,
        inningsPerSide: customInnings,
        days,
        wicketsPerInnings: wicketsNum,
        lastManStands,
        ballsPerOver: ballsNum,
        wideCountsAsBallFaced,
        wideRunsToBatsman,
        noballExtrasToBatsman,
      },
      effectiveTeam1,
      team2Id,
    );
    rememberScorer(String(result.data.id), userId);
    // Start now: straight to scoring, where the toss opens first.
    router.push(
      when === "now"
        ? `/matches/${result.data.id}/score`
        : `/matches/${result.data.id}`,
    );
  };

  const backHref = selectedTournament
    ? `/tournaments/${selectedTournament.id}?tab=fixtures`
    : selectedClub || urlClubId
      ? `/clubs/${selectedClub?.id || urlClubId}?tab=matches`
      : "/matches";
  const context = selectedTournament?.name ?? selectedClub?.name;
  const rulesSummary = `${wicketsNum || "–"} wickets${lastManStands ? ", the last batter bats on" : ""} · ${ballsNum || "–"}-ball overs`;
  // In a tournament a new team joins at once only on its organiser's word.
  const mayCreateTeam = !tournamentId || isTournamentOrganizer;
  const opponentEmpty = tournamentId
    ? "No other teams are registered in this tournament."
    : "No opponent teams yet. Create one to continue.";
  // A friendly offers only the user's own teams: say so, or people create
  // a copy of a team that already exists.
  const opponentHint =
    tournamentId || clubId
      ? undefined
      : "A friendly lists only your own teams: ones you created, captain, play for or run as a club admin. To play a club or tournament side, choose the club or tournament under More options first.";

  return (
    <PageContainer size="form" stack={false}>
      {/* The round Back of every screen, and the page's heading, as the
          other create forms (F3, F6). */}
      <ScreenBar backHref={backHref} title="New match" />
      {context && (
        <p className="mt-2 text-center text-sm text-muted-foreground">
          For {context}
        </p>
      )}
      {before && !again && (
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {beforeWords(before, [effectiveTeam1, team2Id])}
        </p>
      )}

      <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
        <Card>
          <CardContent className="space-y-4 p-4 sm:p-6">
            <h2 className="font-semibold">Teams</h2>
            {loadError ? (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-destructive/30 p-4 text-sm"
              >
                <p className="flex items-center gap-2 text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Teams could not be loaded. {loadError}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Try again
                </Button>
              </div>
            ) : teamsLoading ? (
              <p
                role="status"
                className="flex items-center gap-2 py-4 text-sm text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                Loading teams
              </p>
            ) : (
              <>
                <div>
                  <TeamPicker
                    label={isTournamentOrganizer ? "First team" : "Your team"}
                    title={
                      isTournamentOrganizer
                        ? "Choose the first team"
                        : "Choose your team"
                    }
                    value={effectiveTeam1}
                    selected={team1}
                    groups={team1Options}
                    recentIds={stored.recentTeamIds}
                    onChange={(id) => pickTeam(1, id)}
                    onCreate={mayCreateTeam ? createTeam : undefined}
                    emptyMessage="You can host matches for teams you created, captain, play for or manage. Create one to continue."
                  />
                  {team1 && (
                    <QuickPlayers
                      key={team1.id}
                      teamId={team1.id}
                      clubId={clubId || team1.club_id}
                      teamName={team1.name}
                      playerCount={team1.player_count}
                      existingIds={team1.player_ids}
                      elsewhereIds={team2?.player_ids}
                      regulars={myPlayers}
                      teammates={teammates}
                      onAdded={addPlayer(team1.id)}
                    />
                  )}
                </div>
                <p className="text-center text-xs text-muted-foreground" aria-hidden="true">
                  vs
                </p>
                <div>
                  <TeamPicker
                    label={isTournamentOrganizer ? "Second team" : "Opponent"}
                    title={
                      isTournamentOrganizer
                        ? "Choose the second team"
                        : "Choose the opponent"
                    }
                    value={team2Id}
                    selected={team2}
                    groups={team2Options}
                    recentIds={stored.recentTeamIds}
                    onChange={(id) => pickTeam(2, id)}
                    onCreate={mayCreateTeam ? createTeam : undefined}
                    emptyMessage={opponentEmpty}
                    hint={opponentHint}
                  />
                  {team2 && (
                    <QuickPlayers
                      key={team2.id}
                      teamId={team2.id}
                      clubId={clubId || team2.club_id}
                      teamName={team2.name}
                      playerCount={team2.player_count}
                      existingIds={team2.player_ids}
                      elsewhereIds={team1?.player_ids}
                      regulars={myPlayers}
                      teammates={teammates}
                      onAdded={addPlayer(team2.id)}
                    />
                  )}
                  {clubId && team1 && team2 && (
                    <ClubSideChoice
                      className="mt-4"
                      clubName={clubName}
                      team1Name={team1.name}
                      team2Name={team2.name}
                      value={clubSide}
                      onChange={(side) => setSideChoice({ key: sideKey, side })}
                    />
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Not under More options: whoever makes the match sees who may
            score it before it is there. */}
        {also.people.length > 0 && (
          <ListCard>
            {also.people.map((p) => (
              <ListRow
                key={p.id}
                onClick={() => also.toggle(p.id)}
                selected={p.on}
                pressed={p.on}
                leading={<RowTick on={p.on} />}
                title={
                  <span className="whitespace-normal wrap-anywhere">
                    Also scores: {p.name}
                  </span>
                }
              />
            ))}
          </ListCard>
        )}

        <Card>
          <CardContent className="space-y-4 p-4 sm:p-6">
            <h2 id={`${ids.overs}-heading`} className="font-semibold">
              Format
            </h2>
            <div
              role="radiogroup"
              aria-labelledby={`${ids.overs}-heading`}
              className={cn(segmentedTrack, "sm:flex sm:w-full")}
            >
              {FORMAT_PRESETS.map((p) => (
                <button
                  key={p.format}
                  type="button"
                  role="radio"
                  aria-checked={matchFormat === p.format}
                  onClick={() => pickFormat(p.format)}
                  className={segmentedItem(
                    matchFormat === p.format,
                    "min-h-11 sm:min-h-10 sm:flex-1",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {matchFormat === "Custom" && (
              <SegmentedChoice
                label="Innings per side"
                value={customInnings}
                options={[
                  [1, "One"],
                  [2, "Two"],
                ]}
                onChange={setCustomInnings}
              />
            )}
            {twoInnings && (
              <SegmentedChoice
                label="Days"
                value={days}
                options={Array.from(
                  { length: MATCH_DAYS.max - MATCH_DAYS.min + 1 },
                  (_, i) => [MATCH_DAYS.min + i, String(MATCH_DAYS.min + i)] as const,
                )}
                onChange={setDays}
              />
            )}
            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              {!isTest && (
                <NumberField
                  id={ids.overs}
                  label={twoInnings ? "Overs per innings" : "Overs per side"}
                  field={twoInnings ? "inningsOvers" : "overs"}
                  value={overs}
                  onChange={changeOvers}
                />
              )}
              <p className="pb-2 text-sm text-muted-foreground">
                {twoInnings
                  ? `Two innings a side${isTest ? ", no overs limit" : ""} · follow-on at ${followOnLeadFor(days)} · ${rulesSummary}`
                  : rulesSummary}
                <span className="sr-only">. Change these under more options.</span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-4 sm:p-6">
            <h2 id={ids.when} className="font-semibold">
              When
            </h2>
            <div role="radiogroup" aria-labelledby={ids.when} className={cn(segmentedTrack, "sm:flex sm:w-full")}>
              {(
                [
                  ["now", "Start now"],
                  ["later", "Schedule"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={when === value}
                  onClick={() => setWhen(value)}
                  className={segmentedItem(when === value, "min-h-11 sm:min-h-10 sm:flex-1")}
                >
                  {label}
                </button>
              ))}
            </div>
            {when === "later" ? (
              <div>
                <Label htmlFor={ids.datetime}>Date and time</Label>
                <Input
                  id={ids.datetime}
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="mt-1.5"
                  required
                />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                The scoring screen opens next, starting with the toss.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0">
            <button
              type="button"
              onClick={() => setMoreOpen((o) => !o)}
              aria-expanded={moreOpen}
              aria-controls={ids.more}
              className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left sm:px-6"
            >
              <span>
                <span className="block font-semibold">More options</span>
                <span className="block text-xs text-muted-foreground">
                  Title, venue, tournament, club, wickets, extras, umpires
                </span>
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                  moreOpen && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
            <div
              id={ids.more}
              hidden={!moreOpen}
              className="space-y-4 border-t px-4 pb-5 pt-4 sm:px-6"
            >
              <div>
                {/* Optional fields say so, as the design system's Field
                    does; required ones carry no mark (F4). */}
                <Label htmlFor={ids.title}>
                  Match title{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={ids.title}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={defaultTitle(team1, team2) || "Team A vs Team B"}
                  className="mt-1.5"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Leave empty to use the team names.
                </p>
              </div>
              <div>
                <Label htmlFor={ids.venue}>
                  Venue{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={ids.venue}
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="e.g. Central Park ground"
                  className="mt-1.5"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor={ids.tournament}>Tournament</Label>
                  <Select
                    value={tournamentId || "none"}
                    onValueChange={(v) => pickTournament(v === "none" ? "" : v)}
                  >
                    <SelectTrigger id={ids.tournament} className="mt-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None (friendly)</SelectItem>
                      {selectableTournaments.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor={ids.club}>Club</Label>
                  <Select
                    value={clubId || "none"}
                    onValueChange={(v) => setClubId(v === "none" ? "" : v)}
                  >
                    <SelectTrigger id={ids.club} className="mt-1.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {selectableClubs.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex flex-wrap gap-4">
                <NumberField
                  id={ids.wickets}
                  label="Wickets per side"
                  field="wickets"
                  value={wickets}
                  onChange={setWickets}
                />
                <NumberField
                  id={ids.balls}
                  label="Balls per over"
                  field="ballsPerOver"
                  value={ballsPerOver}
                  onChange={setBallsPerOver}
                />
              </div>
              {!tournamentId && (
                <label className="flex min-h-9 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={lastManStands}
                    onChange={(e) => setLastManStands(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  The last batter bats on alone
                </label>
              )}
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Extras</legend>
                {(
                  [
                    [wideCountsAsBallFaced, setWideCountsAsBallFaced, "A wide counts as a ball faced"],
                    [wideRunsToBatsman, setWideRunsToBatsman, "Runs off a wide go to the batter"],
                    [noballExtrasToBatsman, setNoballExtrasToBatsman, "No-ball extras go to the batter"],
                  ] as const
                ).map(([checked, set, label]) => (
                  <label key={label} className="flex min-h-9 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => set(e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor={ids.umpire1}>Umpire 1</Label>
                  <Input
                    id={ids.umpire1}
                    value={umpire1}
                    onChange={(e) => setUmpire1(e.target.value)}
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <Label htmlFor={ids.umpire2}>Umpire 2</Label>
                  <Input
                    id={ids.umpire2}
                    value={umpire2}
                    onChange={(e) => setUmpire2(e.target.value)}
                    className="mt-1.5"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Phones: sticks just above the floating tab bar (MobileTabBar:
            a 4.25rem bar over max(0.75rem, safe area)), never under it. */}
        {/* No tab bar under it on this task screen (F2): it sits at the
            bottom edge, above the home indicator. */}
        <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
          {submitError && (
            <p
              role="alert"
              className="mb-2 flex items-start gap-2 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {submitError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p
              id={ids.blocker}
              className="text-center text-xs text-muted-foreground sm:text-left"
              aria-live="polite"
            >
              {blocker ??
                (when === "now"
                  ? "Next: the toss, then the opening batters and bowler."
                  : "The match will appear in the fixtures list.")}
            </p>
            <Button
              type="submit"
              disabled={Boolean(blocker) || submitting}
              aria-describedby={ids.blocker}
              className="h-12 w-full sm:h-11 sm:w-auto sm:px-8"
            >
              {submitting && (
                <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              )}
              {when === "now" ? "Start match" : "Schedule match"}
            </Button>
          </div>
        </div>
      </form>
    </PageContainer>
  );
}

/** A labelled row of choices (a radio group), as the format's. */
function SegmentedChoice<T extends number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <p id={id} className="text-sm font-medium">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={cn(segmentedTrack, "sm:flex sm:w-full")}
      >
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={segmentedItem(value === v, "min-h-11 sm:min-h-10 sm:flex-1")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Number input with its range error shown as soon as it is out of range. */
function NumberField({
  id,
  label,
  field,
  value,
  onChange,
}: {
  id: string;
  label: string;
  field: keyof typeof LIMITS;
  value: string;
  onChange: (value: string) => void;
}) {
  const error = value === "" ? null : fieldError(field, Number(value));
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={LIMITS[field].min}
        max={LIMITS[field].max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="mt-1.5 w-24 tabular-nums"
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Never changes: the form only asks whether it runs in the browser. */
const subscribeNever = () => () => {};

function CreateMatchGate() {
  const { user, loading } = useAuth();
  const before = useMatchBeforeQuery(useSearchParams().get("again"));
  // The form reads the last setup from localStorage as it mounts, so it is
  // drawn in the browser only: a signed-in visitor's page is rendered on the
  // server too, which knows no last setup (a Test there would not match).
  const inBrowser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (loading || (user && (!inBrowser || before.isLoading))) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <Loader2 className="h-8 w-8 shrink-0 animate-spin text-link" aria-hidden="true" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }
  if (!user) {
    return (
      <SignInRequired
        title="Sign in to start a match"
        allows="Start a match to score it ball by ball and share it live."
      />
    );
  }
  if (before.error) {
    return (
      <PageContainer size="form" stack={false}>
        <ScreenBar backHref="/matches" title="New match" />
        <CouldNotLoad
          what="the last match"
          onRetry={() => void before.refetch()}
          className="mt-5"
        />
      </PageContainer>
    );
  }
  // By the match it goes by: without a signal that comes later than the form.
  return (
    <MatchSetupForm
      key={before.data?.id}
      userId={user.id}
      before={before.data}
    />
  );
}

/** Each id once, the first copy kept. */
function uniqueById<T extends { id: string }>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

export default function CreateMatchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 shrink-0 animate-spin text-link" />
        </div>
      }
    >
      <CreateMatchGate />
    </Suspense>
  );
}
