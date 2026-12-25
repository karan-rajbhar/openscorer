"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  addExistingPlayerQuick,
  addExistingPlayersQuick,
  createPlayerQuick,
} from "../../teams/actions";
import {
  ExistingPlayerRow,
  NewPlayerRow,
  PeopleGroup,
  PeopleHeading,
  SamePlayerQuestion,
} from "~/components/players/player-choices";
import { PasteButton, PasteNames } from "~/components/auction/paste-names";
import { usePastedList } from "~/components/auction/use-pasted-list";
import { PlayerSearchNote } from "~/components/players/player-search-note";
import { RecentPlayers } from "~/components/players/recent-players";
import { TickPlayers } from "~/components/players/tick-players";
import { Dialog, DialogContent } from "~/components/ui/dialog";
import { intoTeam } from "~/lib/auction/into-team";
import { useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import { rememberPlayer } from "~/lib/recent-players";
import {
  matchMyPlayers,
  noteMyPlayers,
  type MyPlayer,
} from "~/lib/my-players";
import {
  mayBeSpeltAs,
  playerMatches,
  SUGGESTIONS_SHOWN,
  typedHandle,
  typedPlayer,
  type FoundPlayer,
} from "~/lib/player-search";

/** Typed this many characters before the user's teammates are offered. */
const SEARCH_MIN = 2;
/** ... and before anyone else on OpenScorer is looked up (fewer strangers). */
const SEARCH_OTHERS_MIN = 3;
/** A full side: nobody more is asked for here. */
const FULL_SQUAD = 11;

/** Existing players named like `query`, those in the squad too. */
async function findExisting(
  query: string,
  clubId?: string | null,
): Promise<FoundPlayer[]> {
  const { players } = await lookUpPlayers(
    query,
    clubId ? { clubId } : undefined,
  );
  return players;
}

/**
 * Inline "add players" for a team with a short squad, so a new side can
 * be filled in without leaving the form. Existing players named like what
 * is typed are offered first (with the matches they have played), and
 * Enter never adds a new player while one of them may be the same person:
 * a regular added by name every day would split their statistics. Uses
 * the same server actions as adding a player while scoring; the full squad
 * manager stays on the scoring screen and the team page.
 */
export function QuickPlayers({
  teamId,
  clubId,
  teamName,
  playerCount,
  existingIds = [],
  elsewhereIds = [],
  teammates = [],
  regulars = [],
  onAdded,
}: {
  teamId: string;
  /** The match's or team's club: its members come first in a search. */
  clubId?: string | null;
  teamName: string;
  playerCount: number | null | undefined;
  /** Players already in the team (not offered again). */
  existingIds?: readonly string[];
  /**
   * The people on the user's teams (`teammatesOf`): offered first, with
   * their teams, before anyone else of that name on OpenScorer.
   */
  teammates?: readonly FoundPlayer[];
  /**
   * The people the user's own teams are made of (`useMyPlayers`), the
   * regulars first: ticked off a list and added in one go, instead of a
   * name typed and a wait for each.
   */
  regulars?: readonly MyPlayer[];
  /** Players of the match's other side: not listed to tick (found by name). */
  elsewhereIds?: readonly string[];
  onAdded: (player: { id: string }) => void;
}) {
  const inputId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ q: string; players: FoundPlayer[] }>({
    q: "",
    players: [],
  });
  // The name a search could not answer for, and a way to ask again.
  const [failedQ, setFailedQ] = useState("");
  const [attempt, setAttempt] = useState(0);
  // Regulars ticked, to add in one go.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  const q = typedPlayer(name);
  const lookup = open && q.length >= SEARCH_MIN ? q : "";
  const lookupOthers = q.length >= SEARCH_OTHERS_MIN ? lookup : "";
  // What the box says now, for an answer that comes after more was typed.
  const latestQ = useRef(q);
  useEffect(() => {
    latestQ.current = q;
  }, [q]);

  // Existing players matching what is typed (debounced).
  useEffect(() => {
    if (!lookupOthers) return;
    let cancelled = false;
    const t = setTimeout(() => {
      findExisting(lookupOthers, clubId).then(
        (players) => {
          if (!cancelled) setFound({ q: lookupOthers, players });
        },
        () => {
          if (!cancelled) setFailedQ(lookupOthers);
        },
      );
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [lookupOthers, attempt, clubId]);
  const taken = new Set([...existingIds, ...added.map((a) => a.id)]);
  // The user's own regulars who can still join this side, narrowed by what
  // is typed: ticked, then added together.
  const otherSide = new Set(elsewhereIds);
  const tickable = matchMyPlayers(
    regulars.filter((p) => !taken.has(p.id) && !otherSide.has(p.id)),
    q,
  );
  const tickableIds = new Set(tickable.map((p) => p.id));
  // Those ticked who can still join: one added by name meanwhile, or
  // put on the other side, no longer counts.
  const ticked = new Set(
    [...picked].filter((id) => !taken.has(id) && !otherSide.has(id)),
  );
  // People from the user's teams first (known without a read), then
  // anyone else on OpenScorer of that name.
  const fromTeams = lookup
    ? teammates
        .filter(
          (p) =>
            !taken.has(p.id) &&
            !tickableIds.has(p.id) &&
            playerMatches(lookup, p),
        )
        .slice(0, SUGGESTIONS_SHOWN)
    : [];
  const fromTeamIds = new Set(fromTeams.map((p) => p.id));
  const answered =
    lookupOthers && found.q === lookupOthers ? found.players : [];
  const others = answered
    .filter(
      (p) =>
        !taken.has(p.id) && !fromTeamIds.has(p.id) && !tickableIds.has(p.id),
    )
    .slice(0, SUGGESTIONS_SHOWN);
  const suggestions = [...fromTeams, ...others];
  // A regular named like what is typed may be the same person too.
  const typedRegulars = q ? tickable : [];
  // Those in the squad already, as far as their names are known here:
  // typed again, they show as in it instead of going in a second time.
  const inSquad = [...teammates, ...regulars, ...added, ...answered]
    .filter((p, i, all) => all.findIndex((o) => o.id === p.id) === i)
    .filter((p) => taken.has(p.id))
    .map(({ id, name }): FoundPlayer => ({ id, name, teams: [teamName] }));
  /** The pasted list lies over the box. */
  const [pasting, setPasting] = useState(false);
  const list = usePastedList({
    into: intoTeam(teamId, (players) => {
      // It names those too who were in by that name already: the page counts.
      const fresh = players.filter((p) => !taken.has(p.id));
      noteMyPlayers(players, teamName);
      setAdded((prev) => [...prev, ...fresh]);
      for (const { id } of fresh) onAdded({ id });
    }),
    clubId: clubId ?? null,
    mine: regulars.filter((p) => !otherSide.has(p.id)),
    people: inSquad.map(({ id, name }) => ({ id, name })),
    onBusy: setSaving,
    onDone: () => setPasting(false),
  });
  const searchFailed = Boolean(q) && failedQ === q && found.q !== q;
  const sameName = useSameNameCheck(
    q,
    [
      ...typedRegulars.map(({ id, name, username }) => ({
        id,
        name,
        username,
      })),
      ...suggestions,
    ],
    inSquad,
  );
  const twin = sameName.asking ? sameName.twin : null;
  const already = lookup
    ? inSquad
        .filter(
          (p) =>
            playerMatches(lookup, p) ||
            mayBeSpeltAs(lookup, p.name) ||
            answered.some((a) => a.id === p.id) ||
            p.id === twin?.id,
        )
        .slice(0, SUGGESTIONS_SHOWN)
    : [];
  const maybeThem =
    already.length > 0 || suggestions.length > 0 || typedRegulars.length > 0;
  const handle = typedHandle(q);

  // The page adds each new player to `playerCount` (via onAdded).
  const total = playerCount ?? 0;
  // A list stays until each of its names is decided.
  if (total >= FULL_SQUAD && !pasting) return null;

  if (!open) {
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        {total === 0 && <span>Add them now or while scoring.</span>}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-8 px-0 text-xs"
          onClick={() => setOpen(true)}
          aria-label={`Add players to ${teamName}`}
        >
          Add players
        </Button>
      </div>
    );
  }

  const run = async (
    key: string,
    action: () => ReturnType<typeof createPlayerQuick>,
  ) => {
    setSaving(key);
    setError(null);
    let res: Awaited<ReturnType<typeof createPlayerQuick>>;
    try {
      res = await action();
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
      return;
    } finally {
      setSaving(null);
    }
    if (res.error || !res.data) {
      setError(res.error ?? "The player could not be added");
      return;
    }
    const player = { id: res.data.user_id, name: res.data.full_name };
    rememberPlayer(player);
    noteMyPlayers([player], teamName);
    setAdded((prev) => [...prev, player]);
    // The next name may be half typed already: only the one added goes.
    setName((now) => (typedPlayer(now) === q ? "" : now));
    onAdded({ id: player.id });
    inputRef.current?.focus();
  };

  const addExisting = (p: FoundPlayer) =>
    run(p.id, () => addExistingPlayerQuick(teamId, p.id));

  const tick = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    // Back to the whole list for the next one, the keyboard still up.
    if (q) {
      setName("");
      setFound({ q: "", players: [] });
      inputRef.current?.focus();
    }
    if (error) setError(null);
  };
  // Everyone ticked, in one request.
  const addPicked = async () => {
    const ids = [...ticked];
    if (ids.length === 0 || saving) return;
    setSaving("picked");
    setError(null);
    let res: Awaited<ReturnType<typeof addExistingPlayersQuick>>;
    try {
      res = await addExistingPlayersQuick(teamId, ids);
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
      return;
    } finally {
      setSaving(null);
    }
    if (res.error || !res.data) {
      setError(res.error ?? "The players could not be added");
      return;
    }
    const joined = res.data.added.map((p) => ({
      id: p.user_id,
      name: p.full_name,
    }));
    setAdded((prev) => [...prev, ...joined]);
    setPicked(new Set());
    for (const p of joined) onAdded({ id: p.id });
    const refused = res.data.refused;
    if (refused.length > 0) {
      const nameOf = (id: string) =>
        regulars.find((p) => p.id === id)?.name ?? "A player";
      setError(
        `${refused.map((r) => nameOf(r.user_id)).join(", ")} could not be added: ${refused[0]!.reason}`,
      );
    }
  };
  const addNew = () => {
    if (!sameName.allow()) return;
    void run("new", () => createPlayerQuick(teamId, q));
  };

  // Enter / Add: a new player only once no existing one may be the same
  // person (asks the search first if it has not answered for this name).
  const add = async () => {
    if (!q) {
      setError("Enter a player name");
      return;
    }
    if (already.length || fromTeams.length || typedRegulars.length) return;
    if (q.length >= SEARCH_OTHERS_MIN && found.q !== q) {
      setSaving("search");
      let players: FoundPlayer[];
      try {
        players = await findExisting(q, clubId);
      } catch {
        // Nobody is added on a guess: the box says it could not check, and
        // adding them as new is one tap away.
        setFailedQ(q);
        return;
      } finally {
        setSaving(null);
      }
      // Typed on meanwhile: this answer is not about the name there now.
      if (latestQ.current !== q) return;
      setFound({ q, players });
      if (players.length) return;
    } else if (suggestions.length) {
      return;
    }
    // "@name" finds someone; it cannot be a new player's name.
    if (handle !== null) {
      setError(`Nobody has the username ${q}. Type a name to add a new player.`);
      return;
    }
    addNew();
  };

  const existingRow = (p: FoundPlayer) => (
    <ExistingPlayerRow
      key={p.id}
      player={p}
      // (By id: sides made afresh each week share a name.)
      blocked={taken.has(p.id) ? `Already in ${teamName}` : null}
      teamName={teamName}
      adding={saving === p.id}
      disabled={Boolean(saving)}
      onPick={(picked) => void addExisting(picked)}
    />
  );
  const newRow = (
    <NewPlayerRow
      name={q}
      teamName={teamName}
      adding={saving === "new"}
      disabled={Boolean(saving)}
      onAdd={addNew}
    />
  );

  return (
    <div className="mt-2 rounded-lg border bg-muted/30 p-3">
      <Label htmlFor={inputId} className="text-xs">
        Add a player to {teamName}
      </Label>
      {/* Beside the button a narrow phone has no room for the words in the field. */}
      <div className="mt-1.5 flex gap-2 max-[374px]:flex-col">
        <Input
          ref={inputRef}
          id={inputId}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (!saving) void add();
            }
          }}
          placeholder="Name or @username"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoCapitalize="words"
          enterKeyHint="enter"
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1"
          // With nobody to tick, typing is all one can do.
          autoFocus={tickable.length === 0}
        />
        {/* With people listed below, each has their own Add and so has the
            new player: this one could only do nothing, or guess. */}
        {!maybeThem && (
          <Button
            type="button"
            onClick={() => void add()}
            disabled={Boolean(saving)}
            className="h-10 shrink-0"
          >
            {saving === "new" || saving === "search" ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="ml-1">Add</span>
          </Button>
        )}
      </div>
      {!q && (
        <PasteButton
          className="mt-2"
          waiting={list.waiting}
          disabled={Boolean(saving)}
          onClick={() => {
            list.ask(null);
            setPasting(true);
          }}
        />
      )}
      <Dialog open={pasting} onOpenChange={setPasting}>
        <DialogContent className="sm:max-w-md">
          <PasteNames
            list={list}
            busy={saving}
            there={taken}
            onBack={() => setPasting(false)}
          />
        </DialogContent>
      </Dialog>
      {(tickable.length > 0 || ticked.size > 0) && (
        <div className="mt-2">
          <TickPlayers
            players={tickable}
            picked={ticked}
            teamName={teamName}
            saving={saving === "picked"}
            disabled={Boolean(saving)}
            onToggle={tick}
            onAdd={() => void addPicked()}
          />
        </div>
      )}
      {!q && tickable.length === 0 && (
        <div className="mt-2">
          <RecentPlayers
            teamName={teamName}
            exclude={taken}
            disabled={Boolean(saving)}
            onPick={(p) => void addExisting(p)}
          />
        </div>
      )}
      {maybeThem && (
        <div className="mt-2 space-y-2">
          {already.length > 0 && (
            <PeopleGroup label={`In ${teamName}`}>
              {already.map(existingRow)}
            </PeopleGroup>
          )}
          {fromTeams.length > 0 && (
            <PeopleGroup label="From your teams">
              {fromTeams.map(existingRow)}
            </PeopleGroup>
          )}
          {others.length > 0 && (
            <PeopleGroup
              label="Already on OpenScorer"
              note="Same person? Pick them, so all their matches stay together."
            >
              {others.map(existingRow)}
            </PeopleGroup>
          )}
          {handle === null &&
            (twin ? (
              <SamePlayerQuestion
                key={twin.id}
                twin={twin}
                name={q}
                exact={sameName.exact}
                teamName={teamName}
                inSquad={taken.has(twin.id)}
                adding={saving}
                onPick={
                  taken.has(twin.id) ? undefined : () => void addExisting(twin)
                }
                onDismiss={() => setName("")}
                onAddNew={addNew}
              />
            ) : (
              <div className="space-y-1">
                <PeopleHeading>Not one of them?</PeopleHeading>
                {newRow}
              </div>
            ))}
        </div>
      )}
      {searchFailed && suggestions.length === 0 && (
        <div className="mt-2 space-y-1">
          <PlayerSearchNote
            search={{
              status: "failed",
              more: false,
              retry: () => {
                setFailedQ("");
                setAttempt((n) => n + 1);
              },
            }}
            query={q}
            listed={0}
          />
          {handle === null && !maybeThem && newRow}
        </div>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
        {added.length > 0
          ? `Added: ${added.map((a) => a.name).join(", ")}. `
          : "Type a name, then tap Add. "}
        {total} {total === 1 ? "player" : "players"} in the squad.
      </p>
    </div>
  );
}
