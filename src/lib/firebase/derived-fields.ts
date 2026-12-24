/**
 * Server-side DataSource wrapper that keeps derived fields in step with
 * every write, whichever path makes it (query builder, RPC code, profile
 * re-mapping):
 *
 * - search keys (`name_lower` / `title_lower`, `search_prefixes`, see
 *   `derive.mjs`) on users, teams, clubs, tournaments and matches;
 * - `teams.roster` when team_players change, and who left a squad
 *   (`squad-leavers.ts`);
 * - `club_memberships.user_snapshot` when a membership's user changes;
 * - roster entries, membership snapshots and leaderboard names when a
 *   profile's name, avatar or username changes, and a new name in the
 *   matches they are playing now;
 * - the player's auction cards, a team in its auctions and an auction's
 *   name when what they copy changes (`auction/copies.ts`).
 *
 * Reads pass straight through. Updates that touch a search source field, but
 * not all of them, read the document first (renames are rare) so the keys are
 * computed from the whole document.
 */

import {
  AUCTION_TEAM_FIELDS,
  refreshAuctionCards,
  refreshAuctionName,
  refreshAuctionTeam,
} from "~/lib/auction/copies";
import { forgetMetadata } from "~/lib/metadata-cache";
import type { DataSource, Doc, NativeFilter, QueryOptions } from "./datasource";
import { addToRoster, refreshPlayerIdentity, refreshRoster } from "./denorm";
import { SEARCH_FIELDS, searchFieldsOf, userSnapshot } from "./derive.mjs";
import { bumpLiveState, liveMatchesOf } from "./live-state";
import { noteLeaver } from "./squad-leavers";

/** What others keep a copy of, that no write hook looks after. */
const COPIED: Record<string, readonly string[]> = {
  users: ["full_name", "avatar_url", "username"],
  teams: AUCTION_TEAM_FIELDS,
  tournaments: ["name"],
};

function touches(patch: Record<string, unknown>, fields: readonly string[]) {
  return fields.some((f) => f in patch);
}

/** What was saved stays saved, also when a copy of it could not follow. */
async function follow(what: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (err) {
    console.error(`Refreshing ${what} failed:`, err);
  }
}

export class DerivedFieldsDataSource implements DataSource {
  readonly kind: DataSource["kind"];

  constructor(readonly inner: DataSource) {
    this.kind = inner.kind;
  }

  getById(table: string, id: string) {
    return this.inner.getById(table, id);
  }

  getByIds(table: string, ids: string[]) {
    return this.inner.getByIds(table, ids);
  }

  query(table: string, filters: NativeFilter[], options?: QueryOptions) {
    return this.inner.query(table, filters, options);
  }

  count(table: string, filters: NativeFilter[]) {
    return this.inner.count(table, filters);
  }

  sum(table: string, filters: NativeFilter[], field: string) {
    if (!this.inner.sum) throw new Error("sum() is not supported here");
    return this.inner.sum(table, filters, field);
  }

  /** Profile snapshots for the given user ids (one batched read). */
  private async snapshots(ids: unknown[]): Promise<Map<string, Doc>> {
    const wanted = Array.from(
      new Set(ids.filter((id): id is string => typeof id === "string" && !!id)),
    );
    const users = wanted.length
      ? await this.inner.getByIds("users", wanted)
      : [];
    return new Map(users.map((u) => [u.id, u]));
  }

  async insert(table: string, docs: Doc[]): Promise<void> {
    let out = docs.map((doc) => {
      const derived = searchFieldsOf(table, doc);
      return derived ? { ...doc, ...derived } : doc;
    });
    if (table === "club_memberships") {
      const users = await this.snapshots(out.map((d) => d.user_id));
      out = out.map((d) => ({
        ...d,
        user_snapshot: userSnapshot(users.get(String(d.user_id))),
      }));
    }
    await this.inner.insert(table, out);
    if (table === "team_players") {
      const teams = new Set(
        out
          .map((d) => d.team_id)
          .filter((id): id is string => typeof id === "string"),
      );
      for (const teamId of teams) {
        await addToRoster(
          this.inner,
          teamId,
          out.filter((d) => d.team_id === teamId),
        );
      }
    } else if (table === "users") {
      for (const doc of out) await refreshPlayerIdentity(this.inner, doc.id);
    }
  }

  async update(
    table: string,
    id: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    const spec = SEARCH_FIELDS[table];
    const needsSearch = !!spec && touches(patch, spec.sources);
    const copied = COPIED[table] ?? [];
    const before =
      (needsSearch && !spec.sources.every((f) => f in patch)) || touches(patch, copied) || table === "users" || table === "team_players"
        ? await this.inner.getById(table, id)
        : null;
    // Whoever deleted their account is not made anybody again.
    if (table === "users" && before?.is_former === true) return;
    // A form sends all it has: only what is another now is followed.
    const changed = copied.filter((f) => f in patch && (before?.[f] ?? null) !== (patch[f] ?? null));
    let data = patch;
    if (needsSearch) {
      const merged = { ...(before ?? {}), ...patch };
      data = { ...patch, ...searchFieldsOf(table, merged) };
    }
    if (table === "club_memberships" && "user_id" in patch) {
      const users = await this.snapshots([patch.user_id]);
      data = {
        ...data,
        user_snapshot: userSnapshot(users.get(String(patch.user_id))),
      };
    }
    await this.inner.update(table, id, data);
    // What can be searched for has a page, with a title and a link preview.
    if (spec) forgetMetadata(id);
    if (typeof before?.username === "string") forgetMetadata(before.username);

    if (table === "team_players") {
      const teams = new Set(
        [before?.team_id, patch.team_id].filter(
          (t): t is string => typeof t === "string",
        ),
      );
      for (const teamId of teams) await refreshRoster(this.inner, teamId);
    } else if (table === "users" && changed.length) {
      await this.followIdentity(id, before, patch, changed);
    } else if (table === "teams" && changed.length) {
      await follow("the team in its auctions", () => refreshAuctionTeam(this.inner, id));
    } else if (table === "tournaments" && changed.length && before?.auction_status) {
      await follow("the auction's name", () => refreshAuctionName(this.inner, id));
    }
  }

  /** The copies of a profile follow the fields that changed. */
  private async followIdentity(
    id: string,
    before: Doc | null,
    patch: Record<string, unknown>,
    changed: string[],
  ): Promise<void> {
    const teams = await refreshPlayerIdentity(this.inner, id);
    if (changed.includes("full_name")) {
      const name = (patch.full_name ?? null) as string | null;
      await follow("the player's name in live matches", async () => {
        for (const match of await liveMatchesOf(this.inner, teams)) {
          await bumpLiveState(this.inner, match.id, null, { id, name });
        }
      });
    }
    if (changed.includes("full_name") || changed.includes("avatar_url")) {
      await follow("the player's auction cards", () => refreshAuctionCards(this.inner, id, before?.full_name));
    }
  }

  async delete(table: string, id: string): Promise<void> {
    const before =
      table === "team_players" ? await this.inner.getById(table, id) : null;
    // Noted first: at no moment are they neither in it nor known to have been.
    await noteLeaver(this.inner, before);
    await this.inner.delete(table, id);
    if (typeof before?.team_id === "string") {
      await refreshRoster(this.inner, before.team_id);
    }
  }
}

export function derivedFieldsDataSource(inner: DataSource): DataSource {
  return inner instanceof DerivedFieldsDataSource
    ? inner
    : new DerivedFieldsDataSource(inner);
}
