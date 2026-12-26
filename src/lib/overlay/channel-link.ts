/** Client-safe parts of the stream channels (`./channels` is server code). */

export interface StreamChannel {
  id: string;
  name: string;
  club_id: string | null;
  owner_id: string | null;
  match_id: string | null;
}

/** A match's overlay link, for a streaming app. */
export function overlayPath(matchId: string): string {
  return `/overlay/${matchId}`;
}

/** The channel's fixed overlay link (an OBS browser source). */
export function channelPath(channelId: string): string {
  return `/overlay/channel/${channelId}`;
}

/**
 * A link for who needs more: `late`, seconds the score waits for a camera
 * whose picture comes later than the ball; `edges`, lines where some
 * televisions cut the picture off, while it is set up.
 */
export function linkWith(
  link: string,
  { late = 0, edges = false }: { late?: number; edges?: boolean },
): string {
  const more = [late > 0 && `delay=${late}`, edges && "safe=true"].filter(Boolean);
  return more.length ? `${link}?${more.join("&")}` : link;
}
