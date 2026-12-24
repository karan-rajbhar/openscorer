import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useSend } from "@/tournaments/send";
import { saveAuctionRules, setAuctionPlayersCategory } from "~/app/tournaments/auction-actions";
import type { RulesChange } from "~/lib/auction/rules";
import type { LiveAuction } from "../use-live-auction";
import { tryOut } from "./rules-words";

type Docs = Pick<LiveAuction, "auction" | "pool">;

/** What this phone changed, by the auction's id: for all pages of the set-up, as one goes from one to the other. */
const useMade = create<Record<string, Docs | undefined>>(() => ({}));

/** Both documents count up with every change. An auction that was removed and set up again begins at 1. */
function newer({ auction, pool }: Docs, made: Docs | undefined): Docs {
  if (!made || made.auction.created_at !== auction.created_at) return { auction, pool };
  return {
    auction: made.auction.version > auction.version ? made.auction : auction,
    pool: made.pool && pool && made.pool.version > pool.version ? made.pool : pool,
  };
}

/** The players in another category, as the server has it. Where all of them are in it already it counts nothing up: nor may this, or it would hide what somebody else does next. */
function withPlayers(docs: Docs, ids: readonly string[], category_id: string | null): Docs {
  const { pool } = docs;
  const go = new Set(ids);
  return pool?.players.some((p) => go.has(p.id) && p.category_id !== category_id) ? { ...docs, pool: { ...pool, version: pool.version + 1, players: pool.players.map((p) => (go.has(p.id) ? { ...p, category_id } : p)) } } : docs;
}

/** The rules with a change in them. Who was in a category that is gone is in none. */
function withRules(docs: Docs, change: RulesChange): Docs {
  const { auction, pool } = docs;
  const { next } = tryOut(auction.rules, change);
  if (!next) return docs;
  const there = new Set(next.categories.map((c) => c.id));
  const lost = pool?.players.filter((p) => p.category_id !== null && !there.has(p.category_id)).map((p) => p.id) ?? [];
  return { ...withPlayers(docs, lost, null), auction: { ...auction, rules: next, version: auction.version + 1 } };
}

/** What is on its way and what waits behind it, from whichever page, by the auction's id: another one's keys do not show it, and must not wait for it. */
const lines: Record<string, Promise<void> | undefined> = {};

/** What `waits` comes after what is under way: another switch, another player. Else nothing is sent (undefined): it is a key tapped twice. */
function inLine(id: string, send: () => Promise<void>, waits: boolean): Promise<void> | undefined {
  const line = lines[id];
  if (line && !waits) return undefined;
  const sent = line ? line.then(send) : send();
  lines[id] = sent;
  void sent.then(() => { if (lines[id] === sent) lines[id] = undefined; });
  return sent;
}

interface Sending<News> {
  /** Hears of a yes, and whether the page is still there. A no is said in a toast. */
  done?: (news: News, there: boolean) => void;
  waits?: boolean;
}

/**
 * The auction's rules and players with what this phone just changed in them,
 * and the way to change them. The server's yes and the documents come one
 * after the other: in between the old value would look like a change undone.
 */
export function useChanges(now: LiveAuction) {
  const { id } = now;
  const heard = useRef(now);
  useEffect(() => { heard.current = now; });
  const made = useMade((all) => all[id]);
  // A name of its own: under the tournament's alone, a switch would do nothing while another page sends.
  const { busy, send } = useSend(`${id} rules`);
  const change = <Data,>(what: string, action: () => Promise<{ data: Data | null; error: string | null }>, as: (docs: Docs, data: Data) => Docs, { done, waits = false }: Sending<Data> = {}) =>
    inLine(id, () => {
      const before = newer(heard.current, useMade.getState()[id]);
      return send(what, action, ({ data }, there) => {
        useMade.setState({ [id]: as(before, data!) });
        done?.(data!, there);
      }, true);
    }, waits);
  return {
    ...newer(now, made), busy,
    saveRules: (rules: RulesChange, of?: Sending<true>) => change("rules", () => saveAuctionRules(id, rules), (docs) => withRules(docs, rules), of),
    movePlayers: (ids: string[], category: string | null, of?: Sending<{ updated: number; skipped: { id: string; name: string; reason: string }[] }>) =>
      // `busy` says where they go: others may be on their way out of one meanwhile.
      change(category ?? "out", () => setAuctionPlayersCategory(id, ids, category), (docs, { skipped }) => withPlayers(docs, ids.filter((p) => !skipped.some((s) => s.id === p)), category), of),
  };
}
