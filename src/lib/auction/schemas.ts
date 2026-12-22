/**
 * What `POST /api/auction/command` accepts (`./protocol`), checked before
 * anyone is asked who they are. Ids become document paths: no "/".
 */

import { z } from "zod";
import { MAX_AMOUNT } from "./rules";
import { AUCTION_SCREENS, type AuctionCommand } from "./types";

const docId = z.string().regex(/^[\w-]{1,128}$/);
const amount = z.number().int().min(0).max(MAX_AMOUNT);

const stamp = {
  // Kept in the live document's memory of recent commands.
  id: z.string().regex(/^[\w-]{1,64}$/),
  rev: z.number().int().min(0),
};

const plain = (type: string) => z.object({ ...stamp, type: z.literal(type) });

const commandSchema = z.discriminatedUnion("type", [
  plain("start"),
  plain("pause"),
  plain("resume"),
  plain("finish"),
  plain("reopen"),
  plain("sell"),
  plain("unsold"),
  plain("close"),
  plain("undo"),
  z.object({
    ...stamp,
    type: z.literal("next"),
    player_id: docId.nullish(),
    // A category's id, or one of the groups of `./draw`.
    from: z
      .string()
      .regex(/^[\w-]{1,24}$/)
      .nullish(),
  }),
  z.object({
    ...stamp,
    type: z.literal("bid"),
    team_id: docId,
    amount,
  }),
  z.object({
    ...stamp,
    type: z.literal("assign"),
    player_id: docId,
    team_id: docId,
    price: amount,
  }),
  z.object({ ...stamp, type: z.literal("release"), player_id: docId }),
  z.object({
    ...stamp,
    type: z.literal("screen"),
    screen: z.enum(AUCTION_SCREENS as [string, ...string[]]),
  }),
]);

const envelopeSchema = z.object({
  v: z.number(),
  auctionId: docId,
  command: z.unknown(),
});

export type ParsedCommand =
  | { ok: true; auctionId: string; command: AuctionCommand }
  | { ok: false; code: "invalid_command" | "unsupported_version" };

export function parseCommandBody(
  body: unknown,
  supported: readonly number[],
): ParsedCommand {
  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) return { ok: false, code: "invalid_command" };
  if (!supported.includes(envelope.data.v)) {
    return { ok: false, code: "unsupported_version" };
  }
  const command = commandSchema.safeParse(envelope.data.command);
  if (!command.success) return { ok: false, code: "invalid_command" };
  return {
    ok: true,
    auctionId: envelope.data.auctionId,
    command: command.data as AuctionCommand,
  };
}
