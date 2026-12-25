import {
  addAuctionPlayers,
  addNewAuctionPlayer,
  addNewAuctionPlayers,
} from "~/app/tournaments/auction-actions";
import { AT_ONCE, type Into } from "./pasted";

/** A list of names into an auction. */
export const intoAuction = (
  id: string,
  place: Into["place"] = "the auction",
): Into => ({
  id,
  place,
  known: (ids) => addAuctionPlayers(id, ids),
  atOnce: AT_ONCE.known,
  fresh: (names) => addNewAuctionPlayers(id, names),
  apart: (name, requestId) => addNewAuctionPlayer(id, name, requestId),
});
