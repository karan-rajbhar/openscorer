import type { FollowKind } from "~/lib/follows/store";

/** What following does, in words. No phone code: tested with the site. The app has no notifications yet: none are promised. */

const BRINGS: Record<FollowKind, string> = {
  team: "Their matches are on Home.",
  player: "Their teams' matches are on Home.",
  match: "It stays on Home until it is over.",
  tournament: "Its matches are on Home.",
};

/** What the star is called to who does not see whether it is filled. */
export const starLabel = (name: string, following: boolean): string => (following ? `Stop following ${name}` : `Follow ${name}`);

/** Said once the server has agreed. */
export const followSaid = (kind: FollowKind, name: string, following: boolean): { message: string; description?: string } =>
  following ? { message: `Following ${name}`, description: BRINGS[kind] } : { message: `No longer following ${name}` };

/** Said to who is signed out. */
export const signInToFollow = (kind: FollowKind, name: string): { message: string; description: string } => ({
  message: `Sign in to follow ${name}`,
  description: BRINGS[kind],
});

/** A match that is over has nothing left to follow; who follows it can still stop. */
export const canFollowMatch = (status: string, following: boolean): boolean => following || ["scheduled", "live", "innings_break"].includes(status);
