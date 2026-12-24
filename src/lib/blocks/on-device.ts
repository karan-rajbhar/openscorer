/**
 * Whom the signed-in person blocked, as this device remembers it: their lists
 * are right at once, and the server is asked once a day at most. In a browser
 * a cookie says beside it that there are some. Only then does a page drawn on
 * the server read them (`for-page.ts`): who blocked nobody pays nothing.
 */

const KEY = "openscorer-blocks";
/** The cookie: "1", never whom. */
export const BLOCKS_MARK = "openscorer_blocks";
const YEAR_S = 365 * 24 * 60 * 60;

interface Kept {
  uid: string;
  ids: string[];
  at: number;
}

function mark(on: boolean): void {
  // The app has no cookies.
  if (typeof document === "undefined") return;
  document.cookie = `${BLOCKS_MARK}=${on ? 1 : ""}; path=/; max-age=${on ? YEAR_S : 0}; samesite=lax`;
}

export function keptBlocks(uid: string): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    return kept?.uid === uid && Array.isArray(kept.ids) ? kept : null;
  } catch {
    return null;
  }
}

export function keepBlocks(uid: string, ids: string[], at = Date.now()): void {
  mark(ids.length > 0);
  try {
    localStorage.setItem(KEY, JSON.stringify({ uid, ids, at } satisfies Kept));
  } catch {
    // Not remembered: asked again next time.
  }
}

/** Signed out: a shared device tells nobody whom somebody blocked. */
export function forgetBlocks(): void {
  mark(false);
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
