/**
 * The list of names pasted for an auction or a team, as text, on this device
 * until they are in or it is emptied: a page is soon left by mistake. Of the
 * auctions the last one alone, of the teams each its own. The balls that
 * wait to be sent live in localStorage too, so an endless text, which is no
 * list of names, is not kept. Sign-out clears it, as a shared phone changes
 * hands.
 *
 * Where storage is blocked or full it lasts until the page is closed.
 */

const KEY = "cric-auction-pasted";
/** Two hundred names (`MAX_PASTED_NAMES`), with what a chat puts around them. */
const MOST = 20_000;

const TEAM = "team:";
/** A team's list goes by this: a match has two sides to fill. */
export const ofTeam = (teamId: string): string => TEAM + teamId;
const keyOf = (id: string) => (id.startsWith(TEAM) ? `${KEY}:${id}` : KEY);

/** What is kept for this auction, or team (`ofTeam`); "" when nothing is. */
export function pastedText(id: string): string {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(id)) ?? "null") as {
      auction?: unknown;
      text?: unknown;
    } | null;
    return kept?.auction === id && typeof kept.text === "string"
      ? kept.text
      : "";
  } catch {
    return "";
  }
}

export function keepPastedText(id: string, text: string): void {
  try {
    if (text && text.length <= MOST) {
      localStorage.setItem(keyOf(id), JSON.stringify({ auction: id, text }));
    } else if (pastedText(id)) {
      localStorage.removeItem(keyOf(id));
    }
  } catch {
    // Kept while the page is open.
  }
}

/** All of them. */
export function clearPastedText(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(KEY)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing was stored.
  }
}
