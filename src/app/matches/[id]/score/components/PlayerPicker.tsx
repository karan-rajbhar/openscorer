"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, Search, UserPlus } from "lucide-react";
import {
  ExistingPlayerRow,
  NewPlayerRow,
  PeopleGroup,
  PeopleHeading,
  PlayerAddedNote,
  SamePlayerQuestion,
} from "~/components/players/player-choices";
import { PlayerSearchNote } from "~/components/players/player-search-note";
import {
  useYourPlayers,
  YourPlayers,
} from "~/components/players/your-players";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useDropMissing } from "~/lib/hooks/useDropMissing";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { useTakingLong } from "~/lib/hooks/useTakingLong";
import {
  mayBeSpeltAs,
  playerMatches,
  SUGGESTIONS_SHOWN,
  typedHandle,
  whyNotAddable,
  type FoundPlayer,
  type PlayerSearchResult,
} from "~/lib/player-search";
import { noteMyPlayers } from "~/lib/my-players";
import { rememberPlayer } from "~/lib/recent-players";
import { cn } from "~/lib/utils";
import type { PickerRow } from "./player-rows";

/** An existing player who is in neither squad yet. */
export type { FoundPlayer };

/**
 * Finds registered players for "Add" (the scoring screen provides it, saying
 * which squad each is in and who they played for); without it only a new
 * player can be added.
 */
export const PlayerSearchContext = createContext<
  ((query: string) => Promise<PlayerSearchResult>) | null
>(null);

/** Typed this many characters before registered players are looked up. */
const SEARCH_MIN = 2;

export interface PickerAddPlayer {
  /** Team the new player joins, shown on the add button. */
  teamName: string;
  /**
   * Adds the player: a new one named `name`, or the registered player
   * `existingId`. Resolves to their id, or null on failure.
   */
  onAdd: (name: string, existingId?: string) => Promise<string | null>;
  /** When set (e.g. offline), adding is disabled and this is shown instead. */
  disabledReason?: string | null;
}

interface PlayerPickerProps {
  /** Accessible name of the list. */
  label: string;
  rows: PickerRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Enter on a row: select it and confirm (the dialog decides what that means). */
  onSubmit?: (id: string) => void;
  addPlayer?: PickerAddPlayer;
  /** Show the search box once the list is longer than this. */
  searchThreshold?: number;
  /** Why the list is empty; by default, that the squad is. */
  emptyMessage?: string;
  /**
   * Show each row's @username (telling people apart is the point of the
   * list). Otherwise only rows sharing a name show it, or a "@" search.
   */
  showUsernames?: boolean;
  /** What the rows are, for the search box: "batter", "bowler", "fielder". */
  noun?: string;
  /**
   * The squad's players who are not rows because they cannot be picked here
   * (with why in `unavailable`): listed, disabled, once their name is typed,
   * and a new player whose name sounds like one of them, or the rows', takes
   * a second tap.
   */
  alsoNamed?: readonly FoundPlayer[];
  className?: string;
}

/**
 * Dialog `onOpenAutoFocus` handler: focus the picker's current row instead
 * of the search box, so phones do not open the keyboard over the list.
 */
export function focusPickerRow(e: Event, container: HTMLElement | null) {
  const row = container?.querySelector<HTMLElement>(
    '[role="radio"][tabindex="0"]',
  );
  if (!row) return;
  e.preventDefault();
  row.focus();
}

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** How long "Add <name>" waits for the search of who exists already. */
const SEARCH_WAIT_MS = 1_500;

/** The dialog's pinned Confirm lets go while a name is typed (`PINNED_ACTION`). */
export const PICKER_TASK = "group/task";

/**
 * A scoring dialog's button, pinned at the bottom on phones so it is in
 * reach however long the squad is. While a name is being typed it scrolls
 * with the rest: the keyboard leaves half a screen, and pinned it covered
 * the people found and the way to add someone. Needs `PICKER_TASK` around.
 */
export const PINNED_ACTION =
  "max-sm:sticky max-sm:-bottom-4 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-4 max-sm:border-t max-sm:border-border/70 max-sm:bg-card max-sm:px-4 max-sm:pb-4 max-sm:pt-3 max-sm:group-has-data-typing/task:static";

/**
 * On a phone, moves the dialog so that `box` is at its top: with the
 * keyboard open, what a search finds then has the whole space left.
 */
function bringToTop(box: HTMLElement | null) {
  const dialog = box?.closest<HTMLElement>('[role="dialog"]');
  if (
    !box ||
    !dialog ||
    typeof window.matchMedia !== "function" ||
    !window.matchMedia("(max-width: 639px)").matches
  ) {
    return;
  }
  const gap =
    box.getBoundingClientRect().top - dialog.getBoundingClientRect().top;
  // (The box's own top padding keeps the field off the dialog's edge.)
  if (gap > 1) dialog.scrollTop += gap;
}

/**
 * Phone-first player list shared by the scoring dialogs: 44px rows with role
 * and today's figures, and disabled rows that say why. A typed name is
 * answered in one order: who is in the squad (however it is spelt), who is
 * on OpenScorer already, then a new player.
 */
export function PlayerPicker({
  label,
  rows: allRows,
  selectedId,
  onSelect,
  onSubmit,
  addPlayer,
  searchThreshold = 8,
  emptyMessage,
  showUsernames = false,
  noun = "player",
  alsoNamed = [],
  className,
}: PlayerPickerProps) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  // Focus means someone is about to add a player: recent ones show then.
  const [boxUsed, setBoxUsed] = useState(false);
  /** Who was added last, said until the next name is typed. */
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const findPlayers = useContext(PlayerSearchContext);

  // The people: what a typed name is looked for in ("Not sure who" is an
  // answer, and "su" is not asking for it).
  const rows = useMemo(() => allRows.filter((r) => !r.nobody), [allRows]);
  // Refused by the server after all: nobody was added.
  useDropMissing(
    rows.map((r) => r.id),
    added?.id,
    () => setAdded(null),
  );

  const showSearch = Boolean(addPlayer) || rows.length > searchThreshold;
  const q = normalize(query);
  const handle = typedHandle(q);
  const canAdd = Boolean(addPlayer && q && !addPlayer.disabledReason);

  // Registered players matching what is typed, so the scorer adds the
  // person who already has a profile instead of a second one.
  const searchable = (handle ?? q).length >= SEARCH_MIN;
  const lookup = canAdd && findPlayers && searchable ? q : "";
  const search = usePlayerSearch(lookup, findPlayers ?? undefined);
  const foundIds = new Set(search.players.map((p) => p.id));

  // The rows and the other people on the screen, to catch a new player
  // whose name sounds like someone already here ("Sandip Sir" beside
  // "Sandeep sir").
  const onScreen = useMemo<FoundPlayer[]>(
    () => [
      ...rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username ?? null,
        teams: addPlayer ? [addPlayer.teamName] : undefined,
        unavailable: r.disabledReason ?? null,
      })),
      ...alsoNamed.filter((p) => !rows.some((r) => r.id === p.id)),
    ],
    [rows, alsoNamed, addPlayer],
  );
  const listedIds = useMemo(
    () => new Set(onScreen.map((p) => p.id)),
    [onScreen],
  );
  // The scorer's own players (kept on the phone): offered before anything
  // is typed and narrowed as a name is, with no request to wait for.
  const yours = useYourPlayers(
    addPlayer && !addPlayer.disabledReason ? q : "",
    addPlayer?.teamName ?? "",
    listedIds,
  );
  const yourIds = new Set(yours.map((y) => y.player.id));
  const elsewhere = search.players.filter(
    (p) => !listedIds.has(p.id) && !yourIds.has(p.id),
  );
  const suggestions = elsewhere.slice(0, SUGGESTIONS_SHOWN);
  const moreElsewhere = search.more || elsewhere.length > SUGGESTIONS_SHOWN;
  // (Their own players count as found: one of them named the same takes
  // a second tap even before the search has answered.)
  const sameName = useSameNameCheck(
    q,
    [...yours.map((y) => y.player), ...elsewhere],
    onScreen,
  );

  // The squad's players for what is typed: by name, whoever the search found
  // among them (even if the row itself cannot tell: no username on it), and
  // last, whoever it may be spelt another way. Nobody goes missing: one who
  // cannot be picked here shows with why.
  const squadRows: PickerRow[] = q
    ? [
        ...rows,
        ...alsoNamed
          .filter((p) => !rows.some((r) => r.id === p.id))
          .map((p) => ({
            id: p.id,
            name: p.name,
            username: p.username,
            disabledReason: p.unavailable ?? "Cannot be picked here",
          })),
      ]
    : allRows;
  const byText = q
    ? squadRows.filter((r) => playerMatches(q, r) || foundIds.has(r.id))
    : squadRows;
  const bySound = q
    ? squadRows.filter(
        (r) =>
          !byText.includes(r) &&
          (mayBeSpeltAs(q, r.name) || r.id === sameName.twin?.id),
      )
    : [];
  const visible = [...byText, ...bySound];
  const firstNamed = byText.find((r) => !r.disabledReason);
  const firstEnabled =
    firstNamed ?? bySound.find((r) => !r.disabledReason);
  const focusId =
    visible.find((r) => r.id === selectedId && !r.disabledReason)?.id ??
    firstEnabled?.id;

  // A new player waits for the search: nobody is added twice because the
  // answer was still on its way. But not for long: on a weak signal play
  // is waiting for this player, and the scorer knows who they mean. A "@"
  // text finds people, it names no one.
  const searchSlow = useTakingLong(
    search.status === "searching",
    SEARCH_WAIT_MS,
    lookup,
  );
  const canAddNew =
    canAdd &&
    handle === null &&
    (search.status !== "searching" || searchSlow);

  const repeatedNames = useMemo(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const r of rows) {
      const name = normalize(r.name);
      if (seen.has(name)) repeated.add(name);
      seen.add(name);
    }
    return repeated;
  }, [rows]);
  const usernameOf = (row: PickerRow) =>
    row.username &&
    (showUsernames || handle !== null || repeatedNames.has(normalize(row.name)))
      ? `@${row.username}`
      : null;

  const focusRow = (id: string | undefined) => {
    if (!id) return;
    const rowsEls =
      listRef.current?.querySelectorAll<HTMLButtonElement>("[data-player-id]");
    rowsEls?.forEach((el) => {
      if (el.dataset.playerId === id) el.focus();
    });
  };

  const add = async (existing?: FoundPlayer) => {
    const usable = addPlayer && (canAdd || existing);
    if (!usable || adding || addPlayer.disabledReason) return;
    if (!existing && !sameName.allow()) return;
    const name = existing?.name ?? query.trim().replace(/\s+/g, " ");
    setAdding(existing?.id ?? "new");
    try {
      const id = existing
        ? await addPlayer.onAdd(name, existing.id)
        : await addPlayer.onAdd(name);
      if (id) {
        rememberPlayer({ id, name, username: existing?.username });
        noteMyPlayers(
          [{ id, name, username: existing?.username }],
          addPlayer.teamName,
        );
        onSelect(id);
        setQuery("");
        setAdded({ id, name });
        // Done with the box, unless they are still typing in it (Enter):
        // the way to add the next player shows again.
        setBoxUsed(document.activeElement?.id === inputId);
      }
    } finally {
      setAdding(null);
    }
  };

  // A pick ends the search: the whole list is back, with the pick marked.
  const pick = (id: string) => {
    onSelect(id);
    setQuery("");
    setBoxUsed(false);
    setAdded(null);
  };

  // What is found shows under the box, so the box keeps to the top.
  const found = visible.length + yours.length + suggestions.length;
  useEffect(() => {
    if (q) bringToTop(rootRef.current);
  }, [q, found]);

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusRow(focusId);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!q) {
        // "Done" with nothing typed puts the keyboard away, picks nobody.
        e.currentTarget.blur();
      } else if (firstNamed) {
        pick(firstNamed.id);
        focusRow(firstNamed.id);
      } else if (firstEnabled) {
        // Only a name like the one typed: shown, never picked by Enter.
        focusRow(firstEnabled.id);
      } else if (
        canAddNew &&
        search.status !== "failed" &&
        search.status !== "searching" &&
        suggestions.length === 0 &&
        yours.length === 0 &&
        visible.length === 0
      ) {
        // With registered players listed, or no answer to go by yet, the
        // scorer picks one or taps "new player": Enter does not guess.
        void add();
      } else if (found > 0) {
        // Someone is listed: a phone's keyboard gives way to the answers.
        e.currentTarget.blur();
      }
    }
  };

  const onRowKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const enabled = visible.filter((r) => !r.disabledReason);
    const at = enabled.findIndex((r) => r.id === id);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = enabled[at + step];
      if (next) focusRow(next.id);
      else if (step === -1 && showSearch)
        document.getElementById(inputId)?.focus();
    } else if (e.key === "Enter" && onSubmit) {
      e.preventDefault();
      onSelect(id);
      onSubmit(id);
    }
  };

  const adds = addPlayer && !addPlayer.disabledReason ? addPlayer : null;
  const typed = query.trim().replace(/\s+/g, " ");
  const twin = sameName.asking ? sameName.twin : null;
  const twinInSquad = twin !== null && listedIds.has(twin.id);
  const yourPlayers = adds && (q || boxUsed || rows.length === 0) && (
    <YourPlayers
      rows={yours}
      label={q ? "From your teams" : "Your players"}
      teamName={adds.teamName}
      disabled={Boolean(adding)}
      adding={adding}
      onPick={(p) => void add(p)}
    />
  );

  return (
    <div
      ref={rootRef}
      data-typing={q ? "" : undefined}
      className={cn("space-y-2", className)}
    >
      {showSearch && (
        // On phones the list does not scroll on its own (the dialog does:
        // one scroll), so the search stays pinned at the top while it moves.
        // (-top-4: over the dialog's padding too, or the list shows above it.)
        <div className="max-sm:sticky max-sm:-top-4 max-sm:z-10 max-sm:-mx-1 max-sm:-mt-2 max-sm:bg-card max-sm:px-1 max-sm:pb-1 max-sm:pt-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              autoCorrect="off"
              autoCapitalize="words"
              spellCheck={false}
              id={inputId}
              type="search"
              name="player-search"
              autoComplete="off"
              data-reveal="top"
              // One label for good: Chrome on Android restarts the keyboard
              // when it changes, and Samsung's then types the next letter
              // over the ones already in the box.
              enterKeyHint="done"
              aria-label={
                addPlayer ? `Search or add a ${noun}` : `Search ${noun}s`
              }
              // The box adds as well as finds, and says so.
              placeholder={
                addPlayer ? `Find or add a ${noun}` : `Search ${noun}s`
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAdded(null);
              }}
              onFocus={() => setBoxUsed(true)}
              onKeyDown={onSearchKeyDown}
              className="h-11 scroll-mt-2 pl-9"
            />
          </div>
        </div>
      )}
      {adds && <PlayerAddedNote name={added?.name ?? null} teamName={adds.teamName} />}
      {/* What to do in the box, once it is in use: "Not in the list?" must
          visibly lead somewhere. */}
      {adds && boxUsed && !q && !added && (
        <p className="px-1 text-xs text-muted-foreground">
          Type the {noun}&apos;s name. If they are on OpenScorer already you can
          pick them; if not, add them as a new player.
        </p>
      )}
      {addPlayer?.disabledReason && (q || rows.length === 0) && (
        <p className="px-1 text-xs text-muted-foreground">
          {addPlayer.disabledReason}
        </p>
      )}

      {!q && yourPlayers}
      {q && adds && visible.length > 0 && (
        <PeopleHeading>In {adds.teamName}</PeopleHeading>
      )}
      <div
        ref={listRef}
        role="radiogroup"
        aria-label={label}
        className="space-y-1 empty:hidden sm:max-h-[min(42dvh,22rem)] sm:overflow-y-auto sm:overscroll-contain"
      >
        {visible.map((row) => {
          const selected = row.id === selectedId;
          const disabled = Boolean(row.disabledReason);
          return (
            <button
              key={row.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={[
                row.role ? `${row.name} ${row.role}` : row.name,
                usernameOf(row),
                row.mark?.label,
                row.tag,
                row.note,
                row.detail,
                row.disabledReason,
              ]
                .filter(Boolean)
                .join(", ")}
              data-player-id={row.id}
              disabled={disabled}
              tabIndex={row.id === focusId ? 0 : -1}
              onClick={() => pick(row.id)}
              onKeyDown={(e) => onRowKeyDown(e, row.id)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors [contain-intrinsic-size:auto_44px] [content-visibility:auto] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                selected || row.mark
                  ? "border-primary bg-primary/10"
                  : "border-border/70 bg-background hover:bg-muted",
                disabled && "cursor-not-allowed bg-muted/30 hover:bg-muted/30",
              )}
            >
              <span
                className={cn(
                  "min-w-0 flex-1 truncate font-medium",
                  disabled && "text-muted-foreground",
                )}
              >
                {row.name}
                {row.role && (
                  <span className="ml-1 font-normal text-muted-foreground">
                    {row.role}
                  </span>
                )}
                {usernameOf(row) && (
                  <span className="ml-1 font-normal text-muted-foreground">
                    {usernameOf(row)}
                  </span>
                )}
              </span>
              {row.tag && (
                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  {row.tag}
                </span>
              )}
              {row.note && (
                <span className="shrink-0 text-xs text-warning">
                  {row.note}
                </span>
              )}
              {row.detail && (
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {row.detail}
                </span>
              )}
              {row.disabledReason && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {row.disabledReason}
                </span>
              )}
              {row.mark ? (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                    row.mark.strong
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-foreground ring-1 ring-inset ring-primary/40",
                  )}
                >
                  <Check className="h-3 w-3" aria-hidden />
                  {row.mark.label}
                </span>
              ) : (
                selected && (
                  <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                )
              )}
            </button>
          );
        })}

        {rows.length === 0 && (
          <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
            {emptyMessage ??
              (addPlayer && !addPlayer.disabledReason
                ? `No players in ${addPlayer.teamName} yet. Type a name to add one.`
                : "No players in this squad yet.")}
          </p>
        )}
        {rows.length > 0 && q && visible.length === 0 && !lookup && (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            No player matches “{query.trim()}”.
          </p>
        )}
      </div>

      {q && yourPlayers}
      {q && adds && (
        <>
          {suggestions.length > 0 && (
            <PeopleGroup
              label="Already on OpenScorer"
              note="Same person? Pick them, so all their matches stay together."
            >
              {suggestions.map((p) => (
                <ExistingPlayerRow
                  key={p.id}
                  player={p}
                  blocked={whyNotAddable(p, adds.teamName)}
                  teamName={adds.teamName}
                  adding={adding === p.id}
                  disabled={Boolean(adding)}
                  onPick={(found) => void add(found)}
                />
              ))}
            </PeopleGroup>
          )}
          {lookup && (
            <PlayerSearchNote
              search={{ ...search, more: moreElsewhere }}
              query={typed}
              listed={found}
            />
          )}
          {handle === null &&
            (twin ? (
              <SamePlayerQuestion
                key={twin.id}
                twin={twin}
                name={typed}
                exact={sameName.exact}
                teamName={adds.teamName}
                inSquad={twinInSquad}
                blocked={
                  twinInSquad
                    ? twin.unavailable
                    : whyNotAddable(twin, adds.teamName)
                }
                adding={adding}
                onPick={() => (twinInSquad ? pick(twin.id) : void add(twin))}
                onDismiss={() => setQuery("")}
                onAddNew={() => void add()}
              />
            ) : (
              <div className="space-y-1">
                {found > 0 && <PeopleHeading>Not one of them?</PeopleHeading>}
                <NewPlayerRow
                  name={typed}
                  teamName={adds.teamName}
                  adding={adding === "new"}
                  disabled={!canAddNew || Boolean(adding)}
                  onAdd={() => void add()}
                />
              </div>
            ))}
        </>
      )}

      {/* The way to someone who is not in the squad, said where the
          scorer ends up after reading the list without finding them. */}
      {addPlayer &&
        !addPlayer.disabledReason &&
        rows.length > 0 &&
        !q &&
        !boxUsed && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full justify-start gap-2 text-muted-foreground"
            onClick={() => {
              setBoxUsed(true);
              document.getElementById(inputId)?.focus();
            }}
          >
            <UserPlus className="h-4 w-4" aria-hidden />
            Not in the list? Add a player
          </Button>
        )}
    </div>
  );
}
