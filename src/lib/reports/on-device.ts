/**
 * How many reports wait, as this device was told last: the row that leads to
 * them is there at once, and whoever does not read them (null) is not asked
 * about it again for a day.
 */

const KEY = "openscorer-reports";

interface Kept {
  uid: string;
  waiting: number | null;
  at: number;
}

export function keptWaiting(uid: string | undefined): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    return kept && kept.uid === uid ? kept : null;
  } catch {
    return null;
  }
}

export function keepWaiting(uid: string, waiting: number | null): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ uid, waiting, at: Date.now() } satisfies Kept));
  } catch {
    // Not remembered: asked again next time.
  }
}

/** Signed out: asked anew at the next sign-in. */
export function forgetWaiting(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
