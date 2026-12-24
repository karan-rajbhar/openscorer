/** Whether there is a newer app than this one, and what is said of it. No phone code: tested in `src/lib/app-home`. */

export interface NewestApp { version: string; url: string }

/** Where an app of ours comes from. Nothing else is opened, whatever an answer says. */
const OURS = [
  /^https:\/\/github\.com\/karan-rajbhar\/openscorer\/releases\/download\/v[\d.]+\/Scorer\.apk$/,
  /^https:\/\/play\.google\.com\/store\/apps\/details\?id=in\.openscorer\.app$/,
];
const VERSION = /^\d+(\.\d+)+$/;
const WEEK_MS = 7 * 24 * 60 * 60_000;

/** The app that `GET /api/app/version` names; null when it does not know one, or names one we would not open. */
export function newestOf(answer: unknown): NewestApp | null {
  const { version, url } = (answer as { android?: Partial<Record<keyof NewestApp, unknown>> | null } | null)?.android ?? {};
  if (typeof version !== "string" || typeof url !== "string") return null;
  return VERSION.test(version) && OURS.some((ours) => ours.test(url)) ? { version, url } : null;
}

/** By their numbers: 1.0.10 comes after 1.0.9. */
export function isNewer(version: string, than: string): boolean {
  if (!VERSION.test(version) || !VERSION.test(than)) return false;
  const [a, b] = [version.split(".").map(Number), than.split(".").map(Number)] as const;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const by = (a[i] ?? 0) - (b[i] ?? 0);
    if (by !== 0) return by > 0;
  }
  return false;
}

export const newerSaid = ({ version, url }: NewestApp, own: string): string =>
  `You have ${own}, the newest is ${version}.${url.endsWith(".apk") ? " Your browser downloads it: open the file and tap Update. You stay signed in." : ""}`;

/** "Later", as the phone keeps it. */
export const putOff = (version: string, now = Date.now()): string => `${version} ${now}`;

/** For a week, or until there is one that is newer still. */
export function isPutOff(kept: string | null, version: string, now = Date.now()): boolean {
  const [said, at] = (kept ?? "").split(" ");
  const since = now - Number(at);
  return said === version && since >= 0 && since < WEEK_MS;
}
