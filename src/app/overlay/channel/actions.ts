"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { isClubAdmin } from "~/lib/firebase/rpc/auth-helpers";
import { createServerClient } from "~/lib/firebase/server";
import type { ServerClient } from "~/lib/firebase/server-client";
import { serverDataSource } from "~/lib/firebase/server-ds";
import { idOfRequest, inTurn, madeBefore } from "~/lib/made-once";
import {
  ChannelError,
  createChannel,
  deleteChannel,
  listChannelsForMatch,
  listClubChannels,
  renameChannel,
  setChannelMatch,
  toChannel,
} from "~/lib/overlay/channels";
import type { StreamChannel } from "~/lib/overlay/channel-link";
import { giveSponsors } from "~/lib/overlay/commands";

/**
 * Stream channel server actions (`~/lib/overlay/channels`): club admins
 * manage their club's channels, producers put a match on one.
 */

type Result<T> = { data: T; error: null } | { data: null; error: string };

async function run<T>(
  work: (userId: string, db: ServerClient) => Promise<T>,
): Promise<Result<T>> {
  try {
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return { data: null, error: "You must be logged in" };
    return { data: await work(user.id, db), error: null };
  } catch (err) {
    if (err instanceof ChannelError) return { data: null, error: err.message };
    console.error("stream channel action failed:", err);
    return { data: null, error: "Something went wrong" };
  }
}

export async function getClubStreamChannels(
  clubId: string,
): Promise<Result<StreamChannel[]>> {
  return run(async (userId) => {
    const ds = serverDataSource();
    if (!(await isClubAdmin(ds, clubId, userId))) {
      throw new ChannelError("Only club admins can manage the club's links");
    }
    return listClubChannels(ds, clubId);
  });
}

/**
 * A club channel, or a personal one when `clubId` is null. `requestId`: from
 * who may ask twice for the same one.
 */
export async function createStreamChannel(
  clubId: string | null,
  name: string,
  requestId?: string,
): Promise<Result<StreamChannel>> {
  return run(async (userId, db) => {
    const { id, error } = idOfRequest("stream_channels", userId, requestId);
    if (error) throw new ChannelError(error);
    return inTurn(db, id, async () => {
      const before = await madeBefore(db, "stream_channels", id);
      if (before) return toChannel(before);
      const refusal = await allowanceRefusal(db, "entry");
      if (refusal) throw new ChannelError(refusal);
      return createChannel(serverDataSource(), userId, { id, clubId, name });
    });
  });
}

export async function renameStreamChannel(
  channelId: string,
  name: string,
): Promise<Result<StreamChannel>> {
  return run((userId) =>
    renameChannel(serverDataSource(), userId, channelId, name),
  );
}

export async function deleteStreamChannel(
  channelId: string,
): Promise<Result<true>> {
  return run(async (userId) => {
    await deleteChannel(serverDataSource(), userId, channelId);
    return true as const;
  });
}

/** Channels the caller may put this match on (club ones, then personal). */
export async function getStreamChannelsForMatch(
  matchId: string,
): Promise<Result<StreamChannel[]>> {
  return run((userId) =>
    listChannelsForMatch(serverDataSource(), userId, matchId),
  );
}

/** Puts the match on air on the channel, or takes it off (`null`). */
export async function putMatchOnChannel(
  channelId: string,
  matchId: string | null,
): Promise<Result<StreamChannel>> {
  return run(async (userId) => {
    const ds = serverDataSource();
    const channel = await setChannelMatch(ds, userId, channelId, matchId);
    // It is on air now, with its sponsors or without.
    if (matchId) {
      await giveSponsors(ds, matchId).catch((err) =>
        console.error("a match went on air without its sponsors:", err),
      );
    }
    return channel;
  });
}
