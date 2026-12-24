/** The addresses a streaming app is given. No phone code: tested from `src/lib/app-streams`. */
import { channelPath } from "~/lib/overlay/channel-link";

/** The picture is made for 1920 x 1080. In a streaming app on a phone it is given less, and would be cut off without this. */
const FIT = "?fit=1";

export const matchLink = (site: string, matchId: string): string => `${site}/overlay/${matchId}${FIT}`;
export const groundLink = (site: string, channelId: string): string => `${site}${channelPath(channelId)}${FIT}`;
