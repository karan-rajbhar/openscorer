/**
 * The auction's refusals in plain words. The engine and the rules answer
 * with codes (`AuctionRefusal.code`, `bidRefusal`); every screen and the
 * command route word them here, so a greyed-out button and a refused tap
 * say the same thing.
 */

const MESSAGES: Record<string, string> = {
  stale:
    "The auction moved on before this arrived. Check the screen and try again",
  not_allowed: "Only the tournament's organisers can do this",
  not_started: "The auction has not started",
  already_started: "The auction has already started",
  need_teams: "Add at least two teams before starting",
  need_players: "Add players to the pool before starting",
  not_live: "The auction is not running",
  not_paused: "The auction is not paused",
  not_finished: "The auction has not finished",
  lot_open: "Finish with the player on the block first",
  no_lot: "No player is on the block",
  pick_player: "Pick the next player",
  no_players_left: "Every player has come up",
  unknown_player: "This player is not in the pool",
  already_sold: "This player is already in a team",
  reoffer_off: "Unsold players do not come back in this auction",
  unknown_team: "This team is not in the auction",
  already_leading: "This team already holds the bid",
  bid_too_low: "The bid is below the next step",
  bad_amount: "Enter a whole amount",
  squad_full: "This team's squad is full",
  category_full: "This team has its limit of players from this category",
  purse_exceeded: "This team does not have that much left",
  reserve_needed:
    "This team must keep enough to fill its squad at the base price",
  no_bid: "Nobody has bid for this player yet",
  has_bids: "This player has a bid. Take it back first, or sell",
  clock_running: "The clock is still running",
  bidding_closed: "The clock ran out for this player",
  owner_bidding_off: "Only the auctioneer takes bids in this auction",
  not_your_team: "You can only bid for your own team",
  nothing_to_undo: "There is nothing to take back",
  not_placed: "This player is not in a team or on the unsold list",
  bad_screen: "The big screen does not have that view",
  same_team: "Pick two different teams",
  empty_trade: "Pick at least one player to move, or an amount",
  not_in_team: "One of these players is not in that team",
  too_many_players: "Move fewer players in one trade",
};

/** What to tell a person about a refusal code. */
export function auctionMessage(code: string): string {
  return MESSAGES[code] ?? "The auction could not do that";
}

/** Whether `code` is one of the auction's own refusals. */
export function isAuctionCode(code: string): boolean {
  return code in MESSAGES;
}

const SHORT: Record<string, string> = {
  already_leading: "Holds the bid",
  squad_full: "Squad full",
  category_full: "Category limit reached",
  purse_exceeded: "Not enough left",
  reserve_needed: "Must keep the rest for its squad",
  bid_too_low: "Below the next step",
};

/** A refusal in a few words, for a greyed-out team button. */
export function shortRefusal(code: string): string {
  return SHORT[code] ?? auctionMessage(code);
}
