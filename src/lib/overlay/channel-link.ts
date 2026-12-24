/** Client-safe parts of the stream channels (`./channels` is server code). */

export interface StreamChannel {
  id: string;
  name: string;
  club_id: string | null;
  owner_id: string | null;
  match_id: string | null;
}

/**
 * The picture is made for 1920 x 1080. OBS starts with less, and a phone has
 * less: without this a part of it would be cut off there.
 */
const FIT = "?fit=1";

/** A match's overlay link, for a streaming app. */
export function overlayPath(matchId: string): string {
  return `/overlay/${matchId}${FIT}`;
}

/** The channel's fixed overlay link (an OBS browser source). */
export function channelPath(channelId: string): string {
  return `/overlay/channel/${channelId}${FIT}`;
}
