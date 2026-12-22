/**
 * The players a team's owner wants, marked on the auction's board before
 * and between players. Kept on their own phone and nowhere else: whom a
 * team is after is not for the other owners, and everything else about an
 * auction is public. Sign-out clears it, as a shared phone changes hands.
 *
 * Player ids alone, for the auctions marked last, in one localStorage key:
 * the send queue lives there too, so it stays a few thousand characters.
 * Where storage is blocked or full the list lasts until the page is closed.
 */

const KEY = "cric-auction-shortlists";
/** Auctions kept: this season's, not every one ever followed. */
const KEPT = 3;
/** As many as an auction has players (`MAX_POOL`). */
const MOST = 400;

interface Kept {
  auction: string;
  players: string[];
}

/** What storage would not take: used until the page is closed. */
let unsaved: string | null = null;
const listeners = new Set<() => void>();

/** The lists as stored, unread: one string, so a hook can compare it. */
export function shortlistSnapshot(): string {
  if (unsaved !== null) return unsaved;
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function read(raw: string): Kept[] {
  try {
    const stored: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.flatMap((entry): Kept[] =>
      typeof entry?.auction === "string" && Array.isArray(entry.players)
        ? [
            {
              auction: entry.auction,
              players: entry.players.filter(
                (id: unknown): id is string => typeof id === "string",
              ),
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}

/** The players marked in one auction, in the order they were marked. */
export function shortlistOf(
  auctionId: string,
  raw = shortlistSnapshot(),
): string[] {
  return read(raw).find((kept) => kept.auction === auctionId)?.players ?? [];
}

function changed(): void {
  for (const listener of listeners) listener();
}

/** Marks a player, or takes the mark off. */
export function toggleShortlisted(auctionId: string, playerId: string): void {
  const all = read(shortlistSnapshot());
  const before = all.find((kept) => kept.auction === auctionId)?.players ?? [];
  const players = before.includes(playerId)
    ? before.filter((id) => id !== playerId)
    : [...before, playerId].slice(-MOST);
  const rest = all.filter((kept) => kept.auction !== auctionId);
  const next = JSON.stringify(
    [
      ...(players.length > 0 ? [{ auction: auctionId, players }] : []),
      ...rest,
    ].slice(0, KEPT),
  );
  try {
    localStorage.setItem(KEY, next);
    unsaved = null;
  } catch {
    unsaved = next;
  }
  changed();
}

export function clearShortlists(): void {
  unsaved = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
  changed();
}

/** Told of every change, one made in another tab included. */
export function watchShortlists(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
