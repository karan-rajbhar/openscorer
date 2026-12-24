import { LruMicroCache } from "./match-cache";

/**
 * What a detail page's `generateMetadata` needs, kept across requests.
 *
 * Next.js runs `generateMetadata` for every prefetch of a route with a
 * `loading.tsx`, so each link in view costs a Firestore read for a title
 * nobody may see, and Next.js hides the prefetch headers from `headers()` and
 * `proxy`, so a page cannot tell a prefetch and skip it. Remembering the
 * result here makes repeats free. The page itself always reads fresh, so a
 * stale value can only be a tab title or link preview: forgotten when the
 * document is saved ({@link forgetMetadata}), and on another server instance
 * after its TTL.
 *
 * `load` should go through the page's own React `cache()` loader, so a real
 * visit that misses here still reads the document only once.
 */

/** A name rarely changes, and only the tab title can lag behind. */
export const TITLE_TTL_MS = 30 * 60 * 1000;

/** A match in play: its link preview carries the score. */
export const LIVE_METADATA_TTL_MS = 60 * 1000;

/** One for pages and routes, which are built with a copy of this module each: the phone app saves through a route. */
const instance = globalThis as { __openscorerMetadata?: LruMicroCache };
const titles = () => (instance.__openscorerMetadata ??= new LruMicroCache());

/**
 * The value under `key`, from `load` when there is none. Nothing found is not
 * remembered, so a document created a moment later shows at once.
 */
export async function cachedForMetadata<T>(
  key: string,
  load: () => Promise<T | null | undefined>,
  ttlMs: number | ((value: T) => number) = TITLE_TTL_MS,
): Promise<T | null> {
  const store = titles();
  const hit = store.get<T>(key);
  if (hit !== null) return hit;
  const inFlight = store.getPending<T | null>(key);
  if (inFlight) return inFlight;

  const loading = (async () => {
    const value = (await load()) ?? null;
    if (value !== null) {
      store.set(key, value, typeof ttlMs === "function" ? ttlMs(value) : ttlMs);
    }
    return value;
  })();
  store.setPending(key, loading);
  try {
    return await loading;
  } finally {
    store.clearPending(key);
  }
}

/**
 * Public data a page reads on every render, kept for a minute. For a page
 * that renders again when a tab opens: a tab's reads are its own, and the
 * data the first render read is not paid for twice. Only for what cannot
 * depend on the viewer.
 */
export function cachedBriefly<T>(
  key: string,
  load: () => Promise<T | null | undefined>,
): Promise<T | null> {
  return cachedForMetadata(key, load, LIVE_METADATA_TTL_MS);
}

/** Something was saved: its next title is read again. `id`: or the @name its page is known by. */
export function forgetMetadata(id: string): void {
  instance.__openscorerMetadata?.invalidate(id);
}

/** Empties the cache of this server: once somebody deleted their account, and in tests. */
export function clearMetadataCache(): void {
  instance.__openscorerMetadata?.invalidate();
}
