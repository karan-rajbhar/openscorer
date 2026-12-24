"use client";

import { Layers, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  saveAuctionRules,
  setAuctionPlayersCategory,
} from "~/app/tournaments/auction-actions";
import { Avatar } from "~/components/ds/avatar";
import { Button } from "~/components/ds/button";
import { cardSurface } from "~/components/ds/card";
import { Disclosure } from "~/components/ds/disclosure";
import { EmptyState } from "~/components/ds/empty-state";
import { Field, Input, SearchField } from "~/components/ds/field";
import {
  ListCard,
  ListRow,
  RowTick,
  wideRowColumns,
} from "~/components/ds/list";
import { useConfirm } from "~/components/ui/confirm-dialog";
import {
  amountHint,
  formatAmount,
  playersText,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import {
  changedRules,
  MAX_CATEGORIES,
  MAX_CATEGORY_NAME,
} from "~/lib/auction/rules";
import { choices, leftSaid, putSaid } from "~/lib/auction/setup-words";
import {
  describePlayer,
  startingPrice,
  type AuctionSummary,
} from "~/lib/auction/summary";
import {
  AuctionError,
  type AuctionCategory,
  type AuctionDoc,
  type PoolDoc,
  type PoolPlayer,
} from "~/lib/auction/types";
import { cn } from "~/lib/utils";
import { attempt } from "./attempt";
import { asideFigure, wrapLabel } from "./classes";

/**
 * The auction's categories on the Auction tab, with room to work: each
 * category's base price and limit, and the players in it, ticked and put in
 * together or taken out with one tap. A category itself is part of the
 * rules, so it is added, changed or removed any time but with a player on
 * the block; players move between categories at any time until they are
 * bought.
 */

/** A category as it is typed, by the names its fields have in the rules. */
interface Draft {
  name: string;
  base_price: string;
  /** Empty: no limit. */
  max_per_team: string;
}

const draftOf = (category: AuctionCategory | null, base: number): Draft => ({
  name: category?.name ?? "",
  base_price: String(category?.base_price ?? base),
  max_per_team: String(category?.max_per_team ?? ""),
});

/**
 * What a save sends: a new category whole, of one that is there only what
 * was changed. Another organiser may have changed the rest meanwhile.
 */
function changeOf(category: AuctionCategory | null, draft: Draft) {
  const typed = {
    name: draft.name.trim(),
    base_price: typedAmount(draft.base_price) ?? Number.NaN,
    max_per_team:
      draft.max_per_team.trim() === ""
        ? null
        : (typedAmount(draft.max_per_team) ?? Number.NaN),
  };
  if (!category) return { id: "", ...typed };
  const { id, name, base_price, max_per_team } = category;
  return {
    id,
    ...(typed.name !== name && { name: typed.name }),
    ...(typed.base_price !== base_price && { base_price: typed.base_price }),
    ...(typed.max_per_team !== max_per_team && {
      max_per_team: typed.max_per_team,
    }),
  };
}

/** Name, base price and limit of one category, with its own Save. */
function CategoryForm({
  tournamentId,
  auction,
  category,
  onDone,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  /** Null: a new one. */
  category: AuctionCategory | null;
  onDone: () => void;
}) {
  const { rules } = auction;
  // What was typed here; all else is as the rules have it now.
  const [typed, setTyped] = useState<Partial<Draft>>({});
  const draft = { ...draftOf(category, rules.base_price), ...typed };
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const set = (key: keyof Draft, value: string) => {
    setTyped((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const save = async () => {
    const change = changeOf(category, draft);
    if (Object.keys(change).length === 1) return onDone();
    try {
      // The check that the server runs.
      changedRules(rules, { category: change });
    } catch (err) {
      const message =
        err instanceof AuctionError ? err.message : "Check the category";
      const field = err instanceof AuctionError ? err.field : null;
      const key = /^categories\.\d+\.(\w+)$/.exec(field ?? "")?.[1];
      if (key) setErrors({ [key]: message });
      else toast.error(message);
      return;
    }
    setBusy(true);
    const done = await attempt(() =>
      saveAuctionRules(tournamentId, { category: change }),
    );
    setBusy(false);
    if (done) {
      toast.success(category ? "Category saved" : `${draft.name.trim()} added`);
      onDone();
    }
  };

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Category name" error={errors.name}>
        {(control) => (
          <Input
            {...control}
            value={draft.name}
            maxLength={MAX_CATEGORY_NAME}
            placeholder="e.g. Marquee, Under 19"
            onChange={(e) => set("name", e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={`Base price (${unitSuffix(rules)})`}
          error={errors.base_price}
          hint={
            amountHint(draft.base_price, rules) ??
            "Where bidding starts for its players"
          }
        >
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              className="font-score tabular-nums"
              value={draft.base_price}
              onChange={(e) => set("base_price", e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Most per team"
          optional
          error={errors.max_per_team}
          hint="Empty: no limit"
        >
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              className="font-score tabular-nums"
              value={draft.max_per_team}
              onChange={(e) => set("max_per_team", e.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          {category ? "Save changes" : "Save category"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Everybody in the pool, to be ticked for this category and put in together. */
function PlayerPicker({
  tournamentId,
  auction,
  category,
  players,
  locked,
  onDone,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  category: AuctionCategory;
  /** Everyone in the pool. */
  players: PoolPlayer[];
  /** Players who cannot move (bought, on the block), with why. */
  locked: Map<string, string>;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const { id, name } = category;
  const groups = choices(auction.rules, players, id, locked, query);
  const free = players.filter((p) => p.category_id !== id && !locked.has(p.id));
  // Who was bought meanwhile is not among them any more.
  const ticked = free.filter((p) => ticks.has(p.id));

  const tick = (ids: string[], on: boolean) =>
    setTicks((now) => {
      const next = new Set(now);
      for (const one of ids) {
        if (on) next.add(one);
        else next.delete(one);
      }
      return next;
    });

  const put = async () => {
    setBusy(true);
    const done = await attempt(() =>
      setAuctionPlayersCategory(
        tournamentId,
        ticked.map((p) => p.id),
        id,
      ),
    );
    setBusy(false);
    if (!done) return;
    if (done.skipped.length > 0) toast.error(leftSaid(done.skipped));
    // Not only who was moved just now: where an answer got lost, they are
    // in it since the tap before.
    const into = ticked.length - done.skipped.length;
    if (into === 0) return;
    toast.success(`${playersText(into)} put in ${name}`);
    onDone();
  };

  return (
    <div className="space-y-2 px-4 pb-4">
      <SearchField
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a player in the pool"
        aria-label={`Find a player to put in ${name}`}
        autoCorrect="off"
      />
      {groups.length > 0 ? (
        <ListCard className="max-h-96 overflow-y-auto overscroll-contain">
          {groups.map(({ title, free: mayGo, players: of }) => {
            const ids = of.map((p) => p.id);
            const all = ids.every((one) => ticks.has(one));
            return (
              <div
                key={title}
                role="group"
                aria-label={title}
                className="divide-y divide-border"
              >
                <div className="flex min-h-11 items-center justify-between gap-3 bg-muted/50 px-4">
                  <span className="text-xs font-medium text-muted-foreground">
                    {title}
                  </span>
                  {mayGo && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="-mr-3.5"
                      disabled={busy}
                      onClick={() => tick(ids, !all)}
                    >
                      {all ? "Tick none" : "Tick all"}
                    </Button>
                  )}
                </div>
                {of.map((player) => {
                  const on = ticks.has(player.id);
                  return (
                    <ListRow
                      key={player.id}
                      title={player.name}
                      subtitle={player.note}
                      {...(mayGo && {
                        leading: <RowTick on={on} />,
                        selected: on,
                        pressed: on,
                        disabled: busy,
                        onClick: () => tick([player.id], !on),
                      })}
                    />
                  );
                })}
              </div>
            );
          })}
        </ListCard>
      ) : (
        <p className="text-sm text-muted-foreground">
          {query.trim()
            ? `Nobody in the pool matches “${query.trim()}”.`
            : "Nobody is in the pool yet. Add players there first."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {players.length > 0 && (
          <Button
            size="sm"
            className={wrapLabel.sm}
            loading={busy}
            disabled={ticked.length === 0}
            onClick={() => void put()}
          >
            {ticked.length > 0
              ? putSaid(ticked.length, name)
              : free.length > 0
                ? `Tick who goes in ${name}`
                : "Nobody else can be put in it"}
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** One category: its prices, its players, and what can be done with it. */
function CategoryBlock({
  tournamentId,
  auction,
  category,
  players,
  locked,
  rulesOpen,
  canMove,
  onRemove,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  category: AuctionCategory;
  players: PoolPlayer[];
  locked: Map<string, string>;
  rulesOpen: boolean;
  /** Players may still move between categories (not once it is over). */
  canMove: boolean;
  onRemove: (category: AuctionCategory, count: number) => void;
}) {
  const { rules } = auction;
  const [mode, setMode] = useState<"view" | "edit" | "add">("view");
  const [busy, setBusy] = useState<string | null>(null);
  const members = players.filter((p) => p.category_id === category.id);

  const takeOut = async (player: PoolPlayer) => {
    setBusy(player.id);
    const done = await attempt(() =>
      setAuctionPlayersCategory(tournamentId, [player.id], null),
    );
    setBusy(null);
    if (done && done.updated > 0) {
      toast.success(`${player.name} is in no category now`);
    }
  };

  return (
    <Disclosure
      title={category.name}
      aside={<span className={asideFigure}>{members.length}</span>}
      below={
        <span className="text-xs text-muted-foreground">
          From {formatAmount(category.base_price, rules)} ·{" "}
          {category.max_per_team === null
            ? "no limit a team"
            : `at most ${category.max_per_team} a team`}
        </span>
      }
    >
      {mode === "edit" ? (
        <div className="px-4 pb-4">
          <CategoryForm
            tournamentId={tournamentId}
            auction={auction}
            category={category}
            onDone={() => setMode("view")}
          />
        </div>
      ) : mode === "add" && canMove ? (
        <PlayerPicker
          tournamentId={tournamentId}
          auction={auction}
          category={category}
          players={players}
          locked={locked}
          onDone={() => setMode("view")}
        />
      ) : canMove ? (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          <Button
            size="sm"
            variant="soft"
            className={wrapLabel.sm}
            aria-label={`Add players to ${category.name}`}
            onClick={() => setMode("add")}
          >
            <Plus aria-hidden="true" />
            Add players
          </Button>
          {rulesOpen && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode("edit")}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onRemove(category, members.length)}
              >
                Remove
              </Button>
            </>
          )}
        </div>
      ) : null}
      {members.length === 0 ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          No players in {category.name} yet
        </p>
      ) : (
        <ul
          aria-label={`Players in ${category.name}`}
          className={cn(wideRowColumns, "border-t border-border")}
        >
          {members.map((player) => {
            const why = locked.get(player.id);
            return (
              <li key={player.id}>
                <ListRow
                  leading={
                    <Avatar
                      name={player.name}
                      src={player.avatar_url}
                      size="sm"
                    />
                  }
                  title={player.name}
                  subtitle={
                    why ??
                    [
                      formatAmount(startingPrice(rules, player), rules),
                      describePlayer({ categories: [] }, player),
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  }
                  trailing={
                    why || !canMove ? undefined : (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy !== null}
                        aria-label={`Take ${player.name} out of ${category.name}`}
                        onClick={() => void takeOut(player)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
    </Disclosure>
  );
}

export function CategoriesSection({
  tournamentId,
  auction,
  pool,
  summary,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  pool: PoolDoc | null;
  summary: AuctionSummary;
}) {
  const { rules } = auction;
  const [adding, setAdding] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  // A category is part of the rules: changed any time but with a player
  // on the block (their lot was opened under it) or once it is over.
  const finished = auction.status === "finished";
  const rulesOpen = !finished && !summary.on_block;
  const players = useMemo(
    () =>
      [...(pool?.players ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [pool],
  );
  // Bought players keep the category they were bought in; the player on
  // the block keeps the one their lot was opened under.
  const locked = useMemo(() => {
    const map = new Map<string, string>();
    for (const team of summary.teams) {
      for (const player of team.players) {
        map.set(player.id, `In ${team.team.name}`);
      }
    }
    if (summary.on_block) map.set(summary.on_block.id, "On the block");
    return map;
  }, [summary]);

  const remove = async (category: AuctionCategory, count: number) => {
    const ok = await ask({
      title: `Remove ${category.name}?`,
      description:
        count === 0
          ? "It has no players."
          : `Its ${count === 1 ? "player goes" : `${count} players go`} to no category, and bidding for them starts at the usual base price unless they have their own.`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    const done = await attempt(() =>
      saveAuctionRules(tournamentId, { without_category: category.id }),
    );
    if (done) toast.success(`${category.name} removed`);
  };

  return (
    <section aria-labelledby="auction-categories" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="auction-categories"
          className="flex items-center gap-2 text-base font-semibold text-foreground"
        >
          Categories
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
            {rules.categories.length}
          </span>
        </h3>
        {rulesOpen &&
          !adding &&
          rules.categories.length > 0 &&
          rules.categories.length < MAX_CATEGORIES && (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              Add category
            </Button>
          )}
      </div>

      {adding && (
        <div className={cn(cardSurface, "p-4 sm:p-5")}>
          <CategoryForm
            tournamentId={tournamentId}
            auction={auction}
            category={null}
            onDone={() => setAdding(false)}
          />
        </div>
      )}

      {rules.categories.length === 0 && !adding ? (
        <EmptyState
          icon={Layers}
          title="No categories"
          description="Group players, such as Marquee or Under 19, each with its own base price and, if you like, a limit per team."
          action={
            rulesOpen ? (
              <Button variant="outline" onClick={() => setAdding(true)}>
                Add category
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {rules.categories.map((category) => (
            <CategoryBlock
              key={category.id}
              tournamentId={tournamentId}
              auction={auction}
              category={category}
              players={players}
              locked={locked}
              rulesOpen={rulesOpen}
              canMove={!finished}
              onRemove={(c, count) => void remove(c, count)}
            />
          ))}
        </div>
      )}

      {!rulesOpen && !finished && rules.categories.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Sell or pass the player on the block to add, change or remove a
          category. Players can move between categories at any time until they
          are bought.
        </p>
      )}
      {confirmDialog}
    </section>
  );
}
