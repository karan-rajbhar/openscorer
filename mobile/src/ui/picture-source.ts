/** How a stored picture ends: the upload named it by what it is (`logo-1733.webp?alt=media`). */
const endsIn = (url: string, kinds: string) => new RegExp(`\\.(?:${kinds})(?:$|\\?)`, "i").test(url);

/** Parts of it may be see-through: only a JPEG never is. */
export const mayBeClear = (url: string): boolean => !endsIn(url, "jpe?g");

/** Somebody's photo at Google, who have not uploaded one. */
const isGoogles = (url: string): boolean => /^https:\/\/lh\d+\.googleusercontent\.com\//.test(url);

/** A stored picture, resized by the site's image service (`next.config.mjs`). */
export function pictureSource(site: string, url: string, size: number): { uri: string; headers?: Record<string, string> } {
  // A phone's own file; or a drawn logo, which the service refuses and which is sharp and small at any size.
  if (!/^https?:/.test(url) || endsIn(url, "svg")) return { uri: url };
  const width = size <= 48 ? 128 : size <= 100 ? 256 : 640;
  // The service takes only what was uploaded here. Google makes each size itself: "=s96-c" is the one in a profile.
  if (isGoogles(url)) return { uri: url.replace(/=s\d+(-c)?$/, `=s${width}-c`) };
  return {
    // `as` is for the phone: the JPEG it kept before must not come back.
    uri: `${site}/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75&as=webp`,
    // Who does not ask for WebP gets a JPEG, black wherever a logo is see-through.
    headers: { Accept: "image/webp" },
  };
}
