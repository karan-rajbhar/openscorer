"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  createTournamentTeam,
  getRegistrableTeams,
  registerTeamForTournament,
} from "~/app/tournaments/actions";
import { TeamCrest } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { SearchField } from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import { NewTeamForm } from "~/components/teams/new-team-form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";

interface TeamOption {
  id: string;
  name: string;
  short_name: string | null;
  /** Squad size, when known: shown when two teams read the same. */
  players?: number;
}

/** "Karan (KAR)", with "· 12 players" when another team reads the same. */
export function teamLabels(
  teams: readonly TeamOption[],
): Map<string, string> {
  const base = (t: TeamOption) =>
    t.short_name ? `${t.name} (${t.short_name})` : t.name;
  const count = new Map<string, number>();
  for (const t of teams) count.set(base(t), (count.get(base(t)) ?? 0) + 1);
  return new Map(
    teams.map((t) => [
      t.id,
      (count.get(base(t)) ?? 0) > 1 && t.players !== undefined
        ? `${base(t)} · ${t.players} ${t.players === 1 ? "player" : "players"}`
        : base(t),
    ]),
  );
}

interface RegisterTeamDialogProps {
  tournamentId: string;
  /** Said on the button where a page lists several tournaments. */
  tournamentName?: string;
  /**
   * The teams the user may register. Left out for organisers: the dialog
   * reads their list when it opens.
   */
  availableTeams?: TeamOption[];
  /** Teams in it already, where the page knows them. */
  registeredTeamIds?: string[];
  /** Short names in use in the tournament: a new team gets another. */
  takenShortNames?: readonly (string | null | undefined)[];
  /** Organisers add teams directly; anyone else sends a request. */
  isOrganiser?: boolean;
  /** "outline" beside another primary action (one primary per header). */
  variant?: "primary" | "outline";
}

/** More teams than this get a search box. */
const SEARCH_FROM = 8;

/**
 * The teams to offer: those given, or (organisers) the ones they may add,
 * read each time the dialog opens (`reload`): teams entered since are in
 * the tournament, and a read that failed is tried again.
 */
function useRegistrableTeams(
  tournamentId: string,
  open: boolean,
  given: TeamOption[] | undefined,
) {
  const [loaded, setLoaded] = useState<{
    teams: TeamOption[];
    registered: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loads = !given;
  useEffect(() => {
    if (!open || !loads || loaded) return;
    let cancelled = false;
    getRegistrableTeams(tournamentId)
      .then((res) => {
        if (cancelled) return;
        if (res.error) setError(res.error);
        else setLoaded({ teams: res.data, registered: res.registered });
      })
      .catch(() => {
        if (!cancelled) setError(NETWORK_ERROR_MESSAGE);
      });
    return () => {
      cancelled = true;
    };
  }, [open, loads, loaded, tournamentId]);
  const reload = () => {
    setLoaded(null);
    setError(null);
  };
  return {
    reload,
    teams: given ?? loaded?.teams ?? [],
    registered: loaded?.registered ?? [],
    loading: loads && !loaded && !error,
    error,
  };
}

function LoadStatus({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="py-3 text-sm text-destructive">
      {error}
    </p>
  ) : (
    <p
      role="status"
      className="flex items-center gap-2 py-3 text-sm text-muted-foreground"
    >
      <Loader2
        className="h-4 w-4 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      Loading teams…
    </p>
  );
}

/**
 * Puts teams in a tournament: one tap each, as many as needed before it is
 * closed, and a team that is not on OpenScorer yet is made right here.
 */
export function RegisterTeamDialog({
  tournamentId,
  tournamentName,
  availableTeams: givenTeams,
  registeredTeamIds = [],
  takenShortNames = [],
  isOrganiser = false,
  variant = "primary",
}: RegisterTeamDialogProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"list" | "create">("list");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** Teams made in this dialog, newest first. */
  const [made, setMade] = useState<TeamOption[]>([]);
  /** Teams entered from this dialog: they stay listed, ticked. */
  const [entered, setEntered] = useState<ReadonlySet<string>>(new Set());
  const { teams, registered, loading, error, reload } = useRegistrableTeams(
    tournamentId,
    open,
    givenTeams,
  );

  const known = new Set(made.map((t) => t.id));
  const already = new Set([...registeredTeamIds, ...registered]);
  const offered = [...made, ...teams.filter((t) => !known.has(t.id))].filter(
    (t) => entered.has(t.id) || !already.has(t.id),
  );
  const labels = teamLabels(offered);
  const q = query.trim().toLowerCase();
  const shown = offered.filter((t) => labels.get(t.id)!.toLowerCase().includes(q));
  // Nothing to choose from: straight to making one.
  const creating =
    mode === "create" || (!loading && !error && offered.length === 0);

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    reload();
    setMode("list");
    setQuery("");
    setEntered(new Set());
  };
  const enter = (team: { id: string; name: string }, status?: string) => {
    setEntered((ids) => new Set(ids).add(team.id));
    // An organiser goes on to the next team, and the row is ticked: a toast
    // would cover it. A captain has theirs in.
    if (isOrganiser) return;
    setOpen(false);
    toast.success(
      status === "pending"
        ? `Request sent for ${team.name}. The organisers confirm it.`
        : `${team.name} added`,
    );
  };

  const add = async (team: TeamOption) => {
    setBusy(team.id);
    try {
      const res = await registerTeamForTournament(tournamentId, team.id);
      if (res.error) toast.error(res.error);
      else enter(team, "status" in res ? res.status : undefined);
    } catch {
      toast.error(NETWORK_ERROR_MESSAGE);
    } finally {
      setBusy(null);
    }
  };

  /** Resolves to what went wrong, for the form, or null once it is made. */
  const create = async (name: string, shortName: string) => {
    if (offered.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      return `You already have a team called ${name}. Add it from the list, or use another name.`;
    }
    const res = await createTournamentTeam(tournamentId, name, shortName);
    if (!res.team) return res.error ?? "The team could not be created";
    setMade((list) => [res.team!, ...list]);
    setQuery("");
    setMode("list");
    // Made but not entered: it is in the list, to add from there.
    if (res.error) toast.error(res.error);
    else enter(res.team, res.status);
    return null;
  };

  const action = isOrganiser ? "Add teams" : "Register team";
  const doneIcon = (
    <span role="status" className="flex items-center gap-1 text-xs text-muted-foreground">
      <Check className="h-4 w-4 text-primary" aria-hidden="true" />
      {isOrganiser ? "Added" : "Requested"}
    </span>
  );

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant={variant}
          aria-label={tournamentName ? `${action} to ${tournamentName}` : undefined}
        >
          <Plus aria-hidden="true" />
          {action}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {creating
              ? "New team"
              : isOrganiser
                ? "Add teams"
                : "Register your team"}
          </DialogTitle>
          <DialogDescription>
            {isOrganiser
              ? creating
                ? "It joins the tournament straight away. Add its players later."
                : "Tap a team to add it. A captain can also register their own team from this tournament's link."
              : "The organisers confirm your request before the team joins."}
          </DialogDescription>
        </DialogHeader>

        {creating ? (
          <NewTeamForm
            initialName={query}
            taken={[...takenShortNames, ...offered.map((t) => t.short_name)]}
            onBack={offered.length > 0 ? () => setMode("list") : undefined}
            onCreate={create}
          />
        ) : loading || error ? (
          <LoadStatus error={error} />
        ) : (
          <>
            <div className="space-y-3">
              {offered.length > SEARCH_FROM && (
                <SearchField
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a team"
                  aria-label="Find a team"
                  autoCorrect="off"
                />
              )}
              {shown.length > 0 ? (
                <ListCard
                  role="list"
                  aria-label="Teams you can add"
                  className="max-h-[45dvh] overflow-y-auto"
                >
                  {shown.map((team) => {
                    const isIn = entered.has(team.id);
                    const crest = (
                      <TeamCrest
                        name={team.name}
                        shortName={team.short_name}
                        size="sm"
                      />
                    );
                    return (
                      <div key={team.id} role="listitem">
                        {isIn ? (
                          <ListRow
                            leading={crest}
                            title={labels.get(team.id)}
                            trailing={doneIcon}
                          />
                        ) : (
                          <ListRow
                            leading={crest}
                            title={labels.get(team.id)}
                            onClick={() => void add(team)}
                            disabled={busy !== null}
                            label={`${labels.get(team.id)}: add to the tournament`}
                            trailing={
                              busy === team.id ? (
                                <Loader2
                                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Plus
                                  className="h-4 w-4 text-primary"
                                  aria-hidden="true"
                                />
                              )
                            }
                          />
                        )}
                      </div>
                    );
                  })}
                </ListCard>
              ) : (
                <p className="text-sm text-muted-foreground" role="status">
                  No team of yours matches “{query.trim()}”.
                </p>
              )}
              <Button
                variant="soft"
                className="w-full"
                disabled={busy !== null}
                onClick={() => setMode("create")}
              >
                <Plus aria-hidden="true" />
                New team
              </Button>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {entered.size > 0 ? "Done" : "Close"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
