/**
 * The list of names pasted for an auction, as text, on this device until it
 * is in the pool or emptied: a page is soon left by mistake. The last one
 * alone. The balls that wait to be sent live in localStorage too, so an
 * endless text, which is no list of names, is not kept. Sign-out clears it,
 * as a shared phone changes hands.
 *
 * Where storage is blocked or full it lasts until the page is closed.
 */

const KEY = "cric-auction-pasted";
/** Two hundred names (`MAX_PASTED_NAMES`), with what a chat puts around them. */
const MOST = 20_000;

/** What is kept for this auction; "" when nothing is. */
export function pastedText(auctionId: string): string {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      auction?: unknown;
      text?: unknown;
    } | null;
    return kept?.auction === auctionId && typeof kept.text === "string"
      ? kept.text
      : "";
  } catch {
    return "";
  }
}

export function keepPastedText(auctionId: string, text: string): void {
  try {
    if (text && text.length <= MOST) {
      localStorage.setItem(KEY, JSON.stringify({ auction: auctionId, text }));
    } else if (pastedText(auctionId)) {
      clearPastedText();
    }
  } catch {
    // Kept while the page is open.
  }
}

export function clearPastedText(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
