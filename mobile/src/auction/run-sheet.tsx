import type { LiveAuction } from "./use-live-auction";

/** What the ⋯ of the auctioneer's page opens: one sheet whose content changes, as an iPhone opens no second one while the first closes. */
export type RunView = "menu" | "place" | "putBack" | "screen";

interface RunSheetOf {
  now: LiveAuction;
  open: boolean;
  view: RunView;
  onView: (view: RunView) => void;
  onClose: () => void;
}

export function RunSheet(_: RunSheetOf) {
  return null;
}
