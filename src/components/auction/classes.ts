/**
 * Class strings the auction's screens share, so the same thing looks the
 * same on each of them.
 */

/**
 * For a Button whose label carries a name or an amount: it grows and
 * wraps instead of letting the label run out of the pill. One for each
 * Button size; the height stays the size's at least. `anywhere`, not
 * `break-words`: a button is a flex box, and only `anywhere` lets a single
 * long word (a name with no spaces) shrink below its own width.
 */
export const wrapLabel = {
  sm: "h-auto min-h-9 max-w-full whitespace-normal [overflow-wrap:anywhere] py-1.5 text-balance",
  md: "h-auto min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere] py-2 text-balance",
  lg: "h-auto min-h-12 max-w-full whitespace-normal [overflow-wrap:anywhere] py-2 text-balance",
} as const;

/** The app's key cap (as on the search box): for a keyboard hint. */
export const keyCap =
  "rounded-full border border-border bg-muted px-2 py-0.5 font-sans text-xs font-medium text-muted-foreground";

/** A figure beside a Disclosure's title: short, never a sentence. */
export const asideFigure =
  "font-score text-sm tabular-nums text-muted-foreground";

/**
 * A bar docked at the bottom of a phone's or tablet's screen (an owner's
 * Bid, the auctioneer's Sold): the page's side padding undone, so it runs
 * edge to edge, and given back inside, clear of a notch in landscape. The
 * same as the app shell's padding (`app-shell.tsx`).
 */
export const dockBleed =
  "-ml-[max(1rem,env(safe-area-inset-left))] -mr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:-ml-[max(1.5rem,env(safe-area-inset-left))] sm:-mr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))]";
