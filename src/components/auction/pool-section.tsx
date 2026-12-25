"use client";

import { Check, Loader2, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  addAuctionPlayers,
  addNewAuctionPlayer,
  getAuctionPoolCandidates,
  placeAuctionPlayer,
  refreshAuctionFigures,
  removeAuctionPlayer,
  unplaceAuctionPlayer,
  updateAuctionPlayer,
} from "~/app/tournaments/auction-actions";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { Chip } from "~/components/ds/chip";
import { EmptyState } from "~/components/ds/empty-state";
import {
  Field,
  Input,
  SearchField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ds/field";
import { ListCard, ListRow } from "~/components/ds/list";
import {
  PlayerSearchNote,
  SameNameNote,
} from "~/components/players/player-search-note";
import { useConfirm } from "~/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { auctionMessage } from "~/lib/auction/errors";
import {
  amountHint,
  formatAmount,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import { byFirstName } from "~/lib/auction/pasted";
import { tooDear } from "~/lib/auction/rules";
import type { PoolSource } from "~/lib/auction/store";
import {
  categoryOf,
  describePlayer,
  startingPrice,
  statsLine,
  type AuctionSummary,
} from "~/lib/auction/summary";
import type { AuctionDoc, PoolDoc, PoolPlayer } from "~/lib/auction/types";
import { usePlayerSearch, useSameNameCheck } from "~/lib/hooks/usePlayerSearch";
import { NETWORK_ERROR_MESSAGE } from "~/lib/network-error";
import { lookUpPlayers } from "~/lib/player-lookup";
import {
  foundPlayerHint,
  typedHandle,
  typedPlayer,
  type FoundPlayer,
} from "~/lib/player-search";
import { attempt, type Result } from "./attempt";
import { wrapLabel } from "./classes";
import { teamCode } from "~/lib/auction/team-code";
import { MergeDialog } from "./merge-dialog";
import { PasteNames } from "./paste-names";
import { PlaceDialog } from "./place-dialog";
import { newRequestId } from "./send-command";
import { usePastedList } from "./use-pasted-list";

/**
 * The pool: the existing players put up for the auction. They are found
 * the way players are found everywhere in the app (so nobody is made
 * twice), or taken in one go from the club's members or a team's squad.
 */

/** Says what an add did: how many went in, and who was left out and why. */
function reportAdded(result: {
  added: number;
  skipped: Array<{ name: string; reason: string }>;
}): void {
  if (result.added > 0) {
    toast.success(
      result.added === 1
        ? "1 player added to the pool"
        : `${result.added} players added to the pool`,
    );
  }
  const [first] = result.skipped;
  if (first) {
    const others = result.skipped.length - 1;
    toast.error(
      `${first.name}${others > 0 ? ` and ${others} more` : ""} not added. ${first.reason}`,
    );
  } else if (result.added === 0) {
    toast.message("They are already in the pool");
  }
}

/**
 * Stays on the page while it is closed: a pasted list, and what was said of
 * its names, are still there when it was closed by mistake.
 */
function AddPlayersDialog({
  tournamentId,
  clubId,
  auction,
  players,
  inPool,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  clubId: string | null;
  auction: AuctionDoc;
  /** Who is in the pool. */
  players: readonly PoolPlayer[];
  inPool: ReadonlySet<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** The pasted list is shown in place of the search. */
  const [pasting, setPasting] = useState(false);
  const people = useMemo(
    () =>
      players.map(
        (p): FoundPlayer => ({
          id: p.id,
          name: p.name,
          username: p.username,
          photo: p.avatar_url,
          matches: p.stats?.matches,
        }),
      ),
    [players],
  );
  const list = usePastedList({
    tournamentId,
    clubId,
    people,
    onBusy: setBusy,
    onDone: () => setPasting(false),
  });
  // As the server will keep it, or somebody who is there would not be known.
  const trimmed = typedPlayer(query);
  const searchable = (typedHandle(trimmed) ?? trimmed).length >= 2;
  const find = useCallback(
    (q: string) => lookUpPlayers(q, clubId ? { clubId } : undefined),
    [clubId],
  );
  const search = usePlayerSearch(searchable ? trimmed : "", find);
  // A name that is already someone's takes a second, deliberate tap: a
  // regular made twice would have their records split. For those in the pool
  // the first name is enough: "Amit" is likely the Amit who is there.
  const here = useMemo(() => byFirstName(people), [people]);
  const sameName = useSameNameCheck(trimmed, search.players, here.of(trimmed));
  const twin = sameName.asking ? sameName.twin : null;
  // One id per name typed: the same addition sent twice is one player.
  const request = useRef({ name: "", id: "" });

  const addNew = async () => {
    if (!sameName.allow()) return;
    if (request.current.name !== trimmed) {
      request.current = { name: trimmed, id: newRequestId() };
    }
    setBusy("new");
    const result = await attempt(() =>
      addNewAuctionPlayer(tournamentId, trimmed, request.current.id),
    );
    if (result) {
      toast.success(`${trimmed} added to the pool as a new player`);
      setQuery("");
      // Done: the same name typed again later is another addition. Only
      // a try that went unanswered is sent again under the same id.
      request.current = { name: "", id: "" };
    }
    setBusy(null);
  };

  const add = async (id: string) => {
    setBusy(id);
    const result = await attempt(() => addAuctionPlayers(tournamentId, [id]));
    if (result) reportAdded(result);
    setBusy(null);
  };

  const addAll = async (source: PoolSource, label: string) => {
    setBusy(label);
    const people = await attempt(() =>
      getAuctionPoolCandidates(tournamentId, source),
    );
    if (people && people.length === 0) {
      toast.message(`Everyone from ${label} is already in the pool`);
    } else if (people) {
      // In batches the server takes; the totals are said once.
      const total = {
        added: 0,
        skipped: [] as Array<{ name: string; reason: string }>,
      };
      let sent = 0;
      while (sent < people.length) {
        const batch = people.slice(sent, sent + 100).map((p) => p.id);
        const result = await attempt(() =>
          addAuctionPlayers(tournamentId, batch),
        );
        if (!result) break;
        sent += batch.length;
        total.added += result.added;
        total.skipped.push(...result.skipped);
      }
      if (sent >= people.length) {
        reportAdded(total);
      } else if (total.added > 0) {
        // Why it stopped has been said. The same tap goes on from there: who
        // is in the pool is left out then.
        toast.message(
          `${total.added} of ${people.length} are in the pool. Tap the same button again for the rest`,
        );
      }
    }
    setBusy(null);
  };

  // Opened again it starts with the search, unless something is on its way.
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open && busy === null) {
      setQuery("");
      setPasting(false);
      list.ask(null);
    }
  }

  if (pasting) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <PasteNames
            list={list}
            busy={busy}
            inPool={inPool}
            onBack={() => setPasting(false)}
          />
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add players to the pool</DialogTitle>
          <DialogDescription>
            Type a name or @username to find a player on OpenScorer. Someone who
            is not can be added as a new player.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <SearchField
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            placeholder="Name or @username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search players"
          />
          {searchable && (
            <div className="space-y-2">
              {search.players.length > 0 && (
                <ListCard
                  role="group"
                  aria-label="Players found"
                  className="sm:max-h-[280px] sm:overflow-y-auto"
                >
                  {search.players.map((found) => {
                    const has = inPool.has(found.id);
                    return (
                      <ListRow
                        key={found.id}
                        disabled={busy !== null || has}
                        onClick={() => void add(found.id)}
                        leading={<Avatar name={found.name} size="sm" />}
                        title={found.name}
                        subtitle={
                          has ? "Already in the pool" : foundPlayerHint(found)
                        }
                        trailing={
                          busy === found.id ? (
                            <Loader2
                              className="h-4 w-4 animate-spin motion-reduce:animate-none"
                              aria-hidden="true"
                            />
                          ) : has ? (
                            <Check
                              className="h-4 w-4 text-success"
                              aria-hidden="true"
                            />
                          ) : (
                            <UserPlus
                              className="h-4 w-4 text-link"
                              aria-hidden="true"
                            />
                          )
                        }
                      />
                    );
                  })}
                </ListCard>
              )}
              <PlayerSearchNote
                search={search}
                query={trimmed}
                listed={search.players.length}
              />
            </div>
          )}
          {twin && inPool.has(twin.id) && (
            <p role="alert" className="px-1 text-xs text-warning">
              {twin.name} is in the pool already. Add “{trimmed}” only if that
              is somebody else.
            </p>
          )}
          {twin && !inPool.has(twin.id) && (
            <SameNameNote twin={twin} similar={!sameName.exact} />
          )}
          {searchable && typedHandle(trimmed) === null && (
            <Button
              type="button"
              variant="outline"
              className={`w-full justify-start text-left ${wrapLabel.md}`}
              disabled={busy !== null || search.status === "searching"}
              loading={busy === "new"}
              onClick={() => void addNew()}
            >
              <UserPlus aria-hidden="true" />
              {sameName.asking
                ? `Yes, add a second “${trimmed}”`
                : `Add “${trimmed}” as a new player`}
            </Button>
          )}
          {!searchable && (clubId || auction.teams.length > 0) && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                Or add in one go
              </p>
              <div className="flex flex-wrap gap-2">
                {clubId && (
                  <Button
                    variant="outline"
                    size="sm"
                    className={wrapLabel.sm}
                    disabled={busy !== null}
                    loading={busy === "the club"}
                    onClick={() => void addAll({ kind: "club" }, "the club")}
                  >
                    The club&apos;s members
                  </Button>
                )}
                {auction.teams.map((team) => (
                  <Button
                    key={team.id}
                    variant="outline"
                    size="sm"
                    className={wrapLabel.sm}
                    disabled={busy !== null}
                    loading={busy === team.name}
                    onClick={() =>
                      void addAll({ kind: "team", team_id: team.id }, team.name)
                    }
                  >
                    {team.name}&apos;s squad
                  </Button>
                ))}
              </div>
            </div>
          )}
          {!searchable && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => setPasting(true)}
            >
              {list.waiting === 0
                ? "Paste a list of names"
                : list.waiting === 1
                  ? "1 pasted name is waiting"
                  : `${list.waiting} pasted names are waiting`}
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const NO_CATEGORY = "none";

function EditPlayerDialog({
  tournamentId,
  auction,
  player,
  gone,
  fixed,
  more,
  onOpenChange,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  /** As they are now: another organiser may change them meanwhile. */
  player: PoolPlayer;
  /** Somebody else has taken them out of the pool. */
  gone: boolean;
  /** Why their category cannot be changed (any more). */
  fixed?: string;
  /** What else can be done with the player now, under the fields. */
  more?: React.ReactNode;
  onOpenChange: (open: boolean) => void;
}) {
  const { name } = player;
  useEffect(() => {
    if (!gone) return;
    toast.message(`${name} is no longer in the pool`);
    onOpenChange(false);
  }, [gone, name, onOpenChange]);
  const { rules } = auction;
  // What was changed here; all else is as the pool has it.
  const [chosen, setChosen] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const current = categoryOf(rules, player.category_id)?.id ?? NO_CATEGORY;
  const category = fixed ? current : (chosen ?? current);
  const base =
    typed ?? (player.base_price === null ? "" : String(player.base_price));
  const [busy, setBusy] = useState(false);
  const own = base.trim() === "" ? null : typedAmount(base);
  const wrong =
    base.trim() !== "" && !own
      ? auctionMessage("bad_amount")
      : own !== null && own !== player.base_price
        ? tooDear(own, rules)
        : null;
  const usual =
    categoryOf(rules, category === NO_CATEGORY ? null : category)?.base_price ??
    rules.base_price;

  const save = async () => {
    const change = {
      ...(category !== current && {
        category_id: category === NO_CATEGORY ? null : category,
      }),
      ...(own !== player.base_price && { base_price: own }),
    };
    if (Object.keys(change).length === 0) return onOpenChange(false);
    setBusy(true);
    const done = await attempt(() =>
      updateAuctionPlayer(tournamentId, player.id, change),
    );
    setBusy(false);
    if (done) onOpenChange(false);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-balance wrap-break-word">
            {player.name}
          </DialogTitle>
          <DialogDescription>
            Their category and where their bidding starts.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {rules.categories.length > 0 && (
            <Field label="Category" hint={fixed && `${fixed}, so it stays`}>
              {(control) => (
                <Select
                  value={category}
                  onValueChange={setChosen}
                  disabled={!!fixed}
                >
                  <SelectTrigger {...control}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                    {rules.categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          <Field
            label={`Base price of their own (${unitSuffix(rules)})`}
            optional
            hint={
              amountHint(base, rules) ??
              `Empty: ${formatAmount(usual, rules)}, the usual base price`
            }
            error={wrong ?? undefined}
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                className="font-score tabular-nums"
                value={base}
                onChange={(e) => setTyped(e.target.value)}
              />
            )}
          </Field>
          {more && (
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {more}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={wrong !== null}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A player who was taken out, as they were: added again they have no category
 * and no price of their own. Answers what stood against it, or null.
 */
async function putBack(
  tournamentId: string,
  { id, name, category_id, base_price }: PoolPlayer,
): Promise<string | null> {
  const added = await addAuctionPlayers(tournamentId, [id]);
  const no = added.error ?? added.data.skipped[0]?.reason;
  if (no) return no;
  if (category_id === null && base_price === null) return null;
  const { error } = await updateAuctionPlayer(tournamentId, id, {
    category_id,
    base_price,
  });
  return (
    error &&
    `${name} is back, but without the category and price they had. ${error}`
  );
}

/** Where a pool player stands: in a team, unsold, on the block, to come. */
function standingOfPlayer(
  player: PoolPlayer,
  summary: AuctionSummary,
  auction: AuctionDoc,
): {
  /** Words: a team's code, "Unsold". Never a whole team name. */
  label?: string;
  /** A figure, drawn as one. */
  amount?: string;
  tone: "success" | "warning" | "primary" | "neutral";
} {
  for (const { team, players } of summary.teams) {
    const held = players.find((p) => p.id === player.id);
    if (held) {
      return {
        label: teamCode(team),
        amount: formatAmount(held.price, auction.rules, { compact: true }),
        tone: "success",
      };
    }
  }
  if (summary.on_block?.id === player.id) {
    return { label: "On the block", tone: "primary" };
  }
  if (summary.unsold.some((u) => u.player.id === player.id)) {
    return { label: "Unsold", tone: "warning" };
  }
  return {
    amount: formatAmount(startingPrice(auction.rules, player), auction.rules, {
      compact: true,
    }),
    tone: "neutral",
  };
}

export function PoolSection({
  tournamentId,
  clubId,
  auction,
  pool,
  summary,
}: {
  tournamentId: string;
  clubId: string | null;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  summary: AuctionSummary;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PoolPlayer | null>(null);
  const [placing, setPlacing] = useState<PoolPlayer | null>(null);
  const [merging, setMerging] = useState<PoolPlayer | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();

  const players = useMemo(
    () =>
      [...(pool?.players ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [pool],
  );
  const inPool = useMemo(() => new Set(players.map((p) => p.id)), [players]);
  const placed = useMemo(
    () => new Set(summary.teams.flatMap((t) => t.players.map((p) => p.id))),
    [summary],
  );
  const q = query.trim().toLowerCase();
  const shown = q
    ? players.filter((p) => p.name.toLowerCase().includes(q))
    : players;
  const setup = auction.status === "setup";
  const open = auction.status !== "finished";

  /** The player whose dialog is open, as they are now. */
  const edited = players.find((p) => p.id === editing?.id) ?? editing;

  /** One thing done with a player: whether it was. */
  const act = async (
    what: string,
    { id }: PoolPlayer,
    work: () => Promise<Result<unknown>>,
  ) => {
    setBusy(`${what}-${id}`);
    const done = (await attempt(work)) !== null;
    setBusy(null);
    // Theirs alone: another one's dialog may be open by now.
    if (done) setEditing((now) => (now?.id === id ? null : now));
    return done;
  };

  /** Undo on the toast, offered once more when it did not get through. */
  const undoOf = (player: PoolPlayer) => ({
    duration: 6_000,
    action: {
      label: "Undo",
      onClick: () =>
        void putBack(tournamentId, player).then(
          (no) =>
            no
              ? toast.error(no)
              : toast.success(`${player.name} is back in the pool`),
          () => toast.error(NETWORK_ERROR_MESSAGE, undoOf(player)),
        ),
    },
  });

  const remove = async (player: PoolPlayer) => {
    const { id, name, added_new } = player;
    // The mark that they are new cannot be given back: that is asked first.
    if (added_new) {
      setEditing(null);
      const sure = await ask({
        title: `Remove ${name} from the pool?`,
        description:
          "Their category and price go with them. The page made for them stays on OpenScorer: to have them back, find them there by name.",
        confirmLabel: "Remove",
        destructive: true,
      });
      if (!sure) return;
    }
    const done = await act("remove", player, () =>
      removeAuctionPlayer(tournamentId, id),
    );
    if (!done) return;
    if (added_new) toast.success(`${name} is out of the pool`);
    else toast.success(`${name} is out of the pool`, undoOf(player));
  };

  const refresh = async () => {
    setBusy("figures");
    const done = await attempt(() => refreshAuctionFigures(tournamentId));
    if (done) {
      toast.success(
        done.updated === 1
          ? "1 player's figures updated"
          : `${done.updated} players' figures updated`,
      );
    }
    setBusy(null);
  };

  /** What else can be done with a player now, in their dialog. */
  const moreFor = (player: PoolPlayer): React.ReactNode => {
    const isPlaced = placed.has(player.id);
    const waiting = summary.waiting.some((p) => p.id === player.id);
    // A player the auction made may turn out to be on OpenScorer already.
    const mergeable = player.added_new && summary.on_block?.id !== player.id;
    if (!(setup || waiting || mergeable)) return null;
    return (
      <>
        {mergeable && (
          <Button
            variant="outline"
            size="sm"
            className={wrapLabel.sm}
            onClick={() => {
              setEditing(null);
              setMerging(player);
            }}
          >
            Already on OpenScorer?
          </Button>
        )}
        {setup && !isPlaced && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setEditing(null);
              setPlacing(player);
            }}
          >
            Place in a team
          </Button>
        )}
        {setup && isPlaced && (
          <Button
            variant="outline"
            size="sm"
            loading={busy === `unplace-${player.id}`}
            onClick={() =>
              void act("unplace", player, () =>
                unplaceAuctionPlayer(tournamentId, player.id),
              )
            }
          >
            Take out of the team
          </Button>
        )}
        {waiting && (
          <Button
            variant="outline"
            size="sm"
            loading={busy === `remove-${player.id}`}
            onClick={() => void remove(player)}
          >
            Remove from the pool
          </Button>
        )}
      </>
    );
  };

  return (
    <section aria-labelledby="auction-pool" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="auction-pool"
          className="flex items-center gap-2 text-base font-semibold text-foreground"
        >
          Players
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
            {players.length}
          </span>
        </h3>
        {open && players.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            Add players
          </Button>
        )}
      </div>

      {players.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title="Nobody is in the pool yet"
          description="Add the players who will be auctioned: a team's squad, the club's members, or anyone by name."
          action={
            open ? (
              <Button onClick={() => setAdding(true)}>Add players</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {players.length > 8 && (
            <SearchField
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a player in the pool"
              aria-label="Find a player in the pool"
              autoCorrect="off"
            />
          )}
          {shown.length > 0 && (
            <ListCard
              columns="wide"
              role="list"
              aria-label="Players in the pool"
              className="[contain-intrinsic-size:auto_800px] [content-visibility:auto]"
            >
              {shown.map((player) => {
                const standing = standingOfPlayer(player, summary, auction);
                return (
                  <div key={player.id} role="listitem">
                    <ListRow
                      onClick={open ? () => setEditing(player) : undefined}
                      label={
                        open
                          ? `${player.name}: category, price and more`
                          : undefined
                      }
                      leading={
                        <Avatar
                          name={player.name}
                          src={player.avatar_url}
                          size="sm"
                        />
                      }
                      title={player.name}
                      subtitle={[
                        describePlayer(auction.rules, player),
                        statsLine(player),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      trailing={
                        <Chip tone={standing.tone}>
                          {/* One run of text: a chip is a flex box, and
                              pieces side by side would read as lines. */}
                          <span>
                            {standing.label}
                            {standing.label && standing.amount && " · "}
                            {standing.amount && (
                              <span className="font-score tabular-nums">
                                {standing.amount}
                              </span>
                            )}
                          </span>
                        </Chip>
                      }
                    />
                  </div>
                );
              })}
            </ListCard>
          )}
          {q && shown.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nobody in the pool matches “{query.trim()}”.
            </p>
          )}
          {open && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                Figures update when the auction starts and when a player comes up.
              </p>
              <Button
                variant="ghost"
                size="sm"
                loading={busy === "figures"}
                disabled={busy !== null}
                onClick={() => void refresh()}
              >
                Update figures
              </Button>
            </div>
          )}
        </>
      )}

      {open && (
        <AddPlayersDialog
          tournamentId={tournamentId}
          clubId={clubId}
          auction={auction}
          players={players}
          inPool={inPool}
          open={adding}
          onOpenChange={setAdding}
        />
      )}
      {edited && (
        <EditPlayerDialog
          tournamentId={tournamentId}
          auction={auction}
          player={edited}
          // What was done here says so itself.
          gone={!inPool.has(edited.id) && busy !== `remove-${edited.id}`}
          fixed={
            placed.has(edited.id)
              ? "Already in a team"
              : summary.on_block?.id === edited.id
                ? "On the block"
                : undefined
          }
          more={moreFor(edited)}
          onOpenChange={(next) => !next && setEditing(null)}
        />
      )}
      {confirmDialog}
      {merging && (
        <MergeDialog
          tournamentId={tournamentId}
          clubId={clubId}
          player={merging}
          onOpenChange={(next) => !next && setMerging(null)}
        />
      )}
      {placing && (
        <PlaceDialog
          open
          onOpenChange={(next) => !next && setPlacing(null)}
          player={players.find((p) => p.id === placing.id) ?? placing}
          players={[]}
          summary={summary}
          rules={auction.rules}
          onPlace={async (playerId, teamId, price) =>
            (await attempt(() =>
              placeAuctionPlayer(tournamentId, playerId, teamId, price),
            )) !== null
          }
        />
      )}
    </section>
  );
}
