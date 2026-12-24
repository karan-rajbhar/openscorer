/**
 * What stands where a name has to, once somebody has deleted their account:
 * the matches, squads and auctions they were in belong to the others too.
 */
export const FORMER_PLAYER = "Former player";

/** Whether a profile is still somebody's: not who has gone, and not nobody. */
export const isHere = <T extends object>(profile: T | null | undefined): profile is T =>
  !!profile && (profile as { is_former?: unknown }).is_former !== true;
