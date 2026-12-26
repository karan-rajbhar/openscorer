/** The words the show's parts share. */

import type { Match } from "~/lib/match-types";
import type { OverlayStateDoc } from "~/lib/overlay-state";
import type { AutoRuleId } from "../auto-graphics";
import type {
  ActiveLowerThirdStrap,
  BroadcastViewId,
  LiveMatchState,
  OverlaySnapshots,
  PresentationCardType,
} from "../types";

/** What a stream's graphics follow from, together with the server's time. */
export interface ShowInput {
  /** The live row, as this page shows it (`?delay=` holds it back). */
  state: LiveMatchState;
  /** Undefined: this page does not have it. What needs it stays away. */
  match?: Match | null;
  /** The rules, and what the producer put up and took off. */
  doc: OverlayStateDoc | null;
  /** The tournament's data; undefined: still being read. */
  snapshots?: OverlaySnapshots | null;
  ballsPerOver: number;
  /** `?delay=` in ms: the whole show runs so far behind, like the score. */
  delayMs: number;
}

/** A card or view over the whole picture, or a lower third (a strap or a view). */
export type Put =
  | { kind: "card"; card: PresentationCardType }
  | { kind: "view"; view: BroadcastViewId }
  | { kind: "strap"; strap: ActiveLowerThirdStrap };

/** One of the show's graphics and when it stands (server time, ms). */
export interface Turn {
  id: string;
  rule: AutoRuleId;
  from: number;
  until: number;
  put: Put;
  /** Whom a lower third speaks of, since it went up. */
  who?: string | null;
}
