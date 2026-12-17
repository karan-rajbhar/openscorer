/**
 * The wire format of `POST /api/auction/command`, the one way a screen
 * changes a running auction. A stable route, not a server action: an
 * auctioneer's phone or an owner's stays open across a deploy, and server
 * action ids change with every build.
 *
 * Request: `{ v, auctionId, command }`, where `command` is an
 * `AuctionCommand` (`./types`): the action, an `id` that makes a repeated
 * send harmless and the `rev` it was entered against.
 *
 * Replies: `{ ok: true, status: "applied" | "duplicate" }`, or
 * `{ error: { code, message } }` with 409 for a refusal by the rules
 * (`code` is the engine's, `message` its wording), 401 / 403 for who is
 * asking, 400 for a body the route does not understand.
 *
 * To change a command's shape incompatibly, add version 2 and keep
 * accepting 1: open screens outlive deploys. An optional field or a new
 * action type needs no new version.
 */

export const AUCTION_PROTOCOL_VERSION = 1;
export const SUPPORTED_AUCTION_VERSIONS: readonly number[] = [1];
export const AUCTION_COMMAND_PATH = "/api/auction/command";
export const MAX_COMMAND_BYTES = 8 * 1024;

export type CommandStatus = "applied" | "duplicate";

export interface CommandOk {
  ok: true;
  status: CommandStatus;
}

export interface CommandFailure {
  error: { code: string; message: string };
  supportedVersions?: readonly number[];
}

export type CommandReply = CommandOk | CommandFailure;
