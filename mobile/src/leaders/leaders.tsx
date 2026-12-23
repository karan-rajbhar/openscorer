export interface LeadersOf {
  scope: "club" | "tournament";
  id: string;
  name: string;
}

/** The Stats tab of a club or tournament: who leads in what. */
export function Leaders(_: LeadersOf) {
  return null;
}

/** For an Overview: the best with the bat, with the ball, and in all. Nothing until somebody has played. */
export function LeadersBrief(_: LeadersOf & { onMore: () => void }) {
  return null;
}
