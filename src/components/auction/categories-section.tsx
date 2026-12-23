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
import { ListCard, ListRow, wideRowColumns } from "~/components/ds/list";
import { useConfirm } from "~/components/ui/confirm-dialog";
import {
  amountHint,
  formatAmount,
  typedAmount,
  unitSuffix,
} from "~/lib/auction/format";
import { cleanRules, MAX_CATEGORIES } from "~/lib/auction/rules";
import {
  categoryOf,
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
 * category's base price and limit, the players in it, and players added
 * or taken out with one tap. A category itself is part of the rules, so it
 * is added, changed or removed any time but with a player on the block;
 * players move between categories at any time until they are bought.
 */

/** What the form holds while a category is typed. */
interface Draft {
  name: string;
  base: string;
  limit: string;
}

/** Players shown at once while looking for some to add. */
const PICKER_SHOWN = 50;

const draftOf = (category: AuctionCategory | null, base: number): Draft => ({
  name: category?.name ?? "",
  base: String(category?.base_price ?? base),
  limit:
    category?.max_per_team === null || category === null
      ? ""
      : String(category.max_per_team),
});

/** The categories as the rules take them, the draft in place of `at`. */
function categoriesWith(
  categories: AuctionCategory[],
  at: number,
  draft: Draft,
): Array<Record<string, unknown>> {
  const typed = {
    name: draft.name,
    base_price: typedAmount(draft.base) ?? Number.NaN,
    max_per_team:
      draft.limit.trim() === ""
        ? null
        : (typedAmount(draft.limit) ?? Number.NaN),
  };
  const list: Array<Record<string, unknown>> = categories.map((c) => ({
    ...c,
  }));
  if (at === list.length) list.push({ id: "", ...typed });
  else list[at] = { ...list[at], ...typed };
  return list;
}

/** Name, base price and limit of one category, with its own Save. */
function CategoryForm({
  tournamentId,
  auction,
  at,
  initial,
  onDone,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  /** Its place in the rules' list (the list's length: a new one). */
  at: number;
  initial: Draft;
  onDone: () => void;
}) {
  const { rules } = auction;
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const isNew = at === rules.categories.length;
  const set = (key: keyof Draft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const save = async () => {
    const raw = {
      ...rules,
      categories: categoriesWith(rules.categories, at, draft),
    };
    try {
      cleanRules(raw);
    } catch (err) {
      const message =
        err instanceof AuctionError ? err.message : "Check the category";
      const field = err instanceof AuctionError ? err.field : null;
      const key = field?.startsWith(`categories.${at}.`)
        ? (
            { name: "name", base_price: "base", max_per_team: "limit" } as const
          )[
            field.slice(`categories.${at}.`.length) as
              | "name"
              | "base_price"
              | "max_per_team"
          ]
        : undefined;
      if (key) setErrors({ [key]: message });
      else toast.error(message);
      return;
    }
    setBusy(true);
    const category = { ...raw.categories[at] };
    const done = await attempt(() =>
      saveAuctionRules(tournamentId, { category }),
    );
    setBusy(false);
    if (done) {
      toast.success(isNew ? `${draft.name.trim()} added` : "Category saved");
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
            maxLength={30}
            placeholder="e.g. Marquee, Under 19"
            onChange={(e) => set("name", e.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={`Base price (${unitSuffix(rules)})`}
          error={errors.base}
          hint={
            amountHint(draft.base, rules) ??
            "Where bidding starts for its players"
          }
        >
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              className="font-score tabular-nums"
              value={draft.base}
              onChange={(e) => set("base", e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Most per team"
          optional
          error={errors.limit}
          hint="Empty: no limit"
        >
          {(control) => (
            <Input
              {...control}
              inputMode="numeric"
              className="font-score tabular-nums"
              value={draft.limit}
              onChange={(e) => set("limit", e.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          {isNew ? "Save category" : "Save changes"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Players to put in this category: found by name, one tap each. */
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
  const [busy, setBusy] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const candidates = players
    .filter((p) => p.category_id !== category.id && !locked.has(p.id))
    .filter((p) => !q || p.name.toLowerCase().includes(q));

  const add = async (player: PoolPlayer) => {
    setBusy(player.id);
    const done = await attempt(() =>
      setAuctionPlayersCategory(tournamentId, [player.id], category.id),
    );
    setBusy(null);
    if (done && done.updated > 0) {
      toast.success(`${player.name} is in ${category.name}`);
    } else if (done?.skipped[0]) {
      toast.message(`${player.name}: ${done.skipped[0].reason}`);
    }
  };

  return (
    <div className="space-y-2 px-4 pb-4">
      <SearchField
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a player in the pool"
        aria-label={`Find a player to put in ${category.name}`}
        autoCorrect="off"
      />
      {candidates.length > 0 ? (
        <ListCard
          role="list"
          aria-label={`Players to put in ${category.name}`}
          className="max-h-80 overflow-y-auto"
        >
          {candidates.slice(0, PICKER_SHOWN).map((player) => {
            const now = categoryOf(auction.rules, player.category_id);
            return (
              <div key={player.id} role="listitem">
                <ListRow
                  onClick={() => void add(player)}
                  disabled={busy !== null}
                  label={`Put ${player.name} in ${category.name}`}
                  leading={
                    <Avatar
                      name={player.name}
                      src={player.avatar_url}
                      size="sm"
                    />
                  }
                  title={player.name}
                  subtitle={now ? `In ${now.name} now` : "In no category"}
                  trailing={
                    <Plus className="h-4 w-4 text-link" aria-hidden="true" />
                  }
                />
              </div>
            );
          })}
        </ListCard>
      ) : (
        <p className="text-sm text-muted-foreground">
          {q
            ? `Nobody else in the pool matches “${query.trim()}”.`
            : "Everyone who can be is in this category."}
        </p>
      )}
      {candidates.length > PICKER_SHOWN && (
        <p className="text-xs text-muted-foreground">
          {candidates.length - PICKER_SHOWN} more: type a name to find them.
        </p>
      )}
      <Button size="sm" variant="outline" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

/** One category: its prices, its players, and what can be done with it. */
function CategoryBlock({
  tournamentId,
  auction,
  category,
  at,
  players,
  locked,
  rulesOpen,
  canMove,
  onRemove,
}: {
  tournamentId: string;
  auction: AuctionDoc;
  category: AuctionCategory;
  at: number;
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
            at={at}
            initial={draftOf(category, rules.base_price)}
            onDone={() => setMode("view")}
          />
        </div>
      ) : mode === "add" ? (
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
            at={rules.categories.length}
            initial={draftOf(null, rules.base_price)}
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
          {rules.categories.map((category, at) => (
            <CategoryBlock
              key={category.id}
              tournamentId={tournamentId}
              auction={auction}
              category={category}
              at={at}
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
