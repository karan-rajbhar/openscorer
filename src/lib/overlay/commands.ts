/**
 * Server-side producer commands for a match's overlay.
 *
 * {@link sendProducerCommand} is the one way server code drives an overlay:
 * the control room route (`POST /api/overlay/command`) and the Stream Deck
 * remote route both call it. It merges the command into the match's
 * `overlay_state/{matchId}` (`~/lib/firebase/overlay-control`), the one
 * document the overlay and the control room follow.
 */

import "server-only";
import type { ProducerCommand } from "~/components/overlay/types";
import type { DataSource } from "~/lib/firebase/datasource";
import { publishOverlayCommand } from "~/lib/firebase/overlay-control";
import {
  OVERLAY_STATE_COLLECTION,
  parseOverlayState,
  type OverlayCommandInput,
} from "~/lib/overlay-state";
import { overlaySponsorItems } from "./sponsor-items";
import { resolveMatchSponsors } from "./sponsors";

/** A producer command, `NEXT_SPONSOR` included (the sponsor rotation). */
export type ProducerCommandPayload = ProducerCommand;

/** Match ids are part of a document path: no "/". */
const MATCH_ID = /^[\w-]{1,128}$/;

/**
 * Puts the command on air. False (nothing written) when the overlay does
 * not know it: callers answer 400.
 */
export async function sendProducerCommand(
  matchId: string,
  payload: ProducerCommandPayload | OverlayCommandInput,
): Promise<boolean> {
  if (!MATCH_ID.test(matchId)) throw new Error("Invalid match id");
  return publishOverlayCommand(matchId, payload as OverlayCommandInput);
}

/**
 * The match's stream gets the sponsors of its tournament or club, if it
 * never had any (none at all may be somebody's choice). The control room
 * does the same with its first command; nobody sends one for a match that
 * is only put on a ground's link.
 */
export async function giveSponsors(
  ds: DataSource,
  matchId: string,
): Promise<void> {
  const now = parseOverlayState(
    await ds.getById(OVERLAY_STATE_COLLECTION, matchId),
  );
  if (now?.scene.sponsors) return;
  const { sponsors } = await resolveMatchSponsors(ds, matchId);
  const items = overlaySponsorItems(sponsors, "corner");
  if (!items.length) return;
  await sendProducerCommand(matchId, { type: "SET_SPONSORS", sponsors: items });
}
