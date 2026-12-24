"use server";

import { adminDataSource } from "~/lib/admin-data-source";
import { BlockLimitError, readBlocks, setBlock } from "~/lib/blocks/store";
import { createServerClient } from "~/lib/firebase/server";
import { followKey, isFollowId as isId, readFollows, setFollowTarget } from "~/lib/follows/store";

/**
 * Whom somebody blocked, for the website and the phone app: only ever their
 * own list. Nobody is told that they are on one.
 */

const DID_NOT_WORK = "That did not work. Please try again.";

async function signedInUserId(): Promise<string | null> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return user?.id ?? null;
}

/** The ids, for a device to hide by: 1 read, none signed out. */
export async function getMyBlocks(): Promise<{ data: string[]; error: string | null }> {
  try {
    const uid = await signedInUserId();
    return { data: uid ? await readBlocks(adminDataSource(), uid) : [], error: null };
  } catch (err) {
    console.error("getMyBlocks failed:", err);
    return { data: [], error: "Could not load whom you blocked." };
  }
}

export interface BlockedPerson {
  id: string;
  name: string;
  username: string | null;
  photo: string | null;
}

/** Whom they blocked, the last one first. */
export async function getBlockedPeople(): Promise<{ data: BlockedPerson[] | null; error: string | null }> {
  try {
    const uid = await signedInUserId();
    const ds = adminDataSource();
    const ids = uid ? await readBlocks(ds, uid) : [];
    const users = new Map((await ds.getByIds("users", ids)).map((u) => [u.id, u]));
    const data = ids.reverse().flatMap((id) => {
      const user = users.get(id);
      if (!user) return [];
      const { full_name, username, avatar_url } = user as Record<string, string | null>;
      return [{ id, name: full_name ?? "", username: username ?? null, photo: avatar_url ?? null }];
    });
    return { data, error: null };
  } catch (err) {
    console.error("getBlockedPeople failed:", err);
    return { data: null, error: "Could not load whom you blocked." };
  }
}

/** Blocks a player or no longer, and answers with the ids of all they block. Blocking ends following them. */
export async function setBlocked(
  id: string,
  blocked: boolean,
): Promise<{ data: string[] | null; error: string | null }> {
  if (!isId(id) || typeof blocked !== "boolean") return { data: null, error: DID_NOT_WORK };
  try {
    const uid = await signedInUserId();
    if (!uid) return { data: null, error: "Sign in to block somebody." };
    if (id === uid) return { data: null, error: "You cannot block yourself." };
    const ds = adminDataSource();
    if (blocked && !(await ds.getById("users", id))) return { data: null, error: "That player is no longer here." };
    const ids = await setBlock(ds, uid, id, blocked);
    const follow = followKey("player", id);
    if (blocked && (await readFollows(ds, uid)).includes(follow)) await setFollowTarget(ds, uid, follow, false);
    return { data: ids, error: null };
  } catch (err) {
    if (err instanceof BlockLimitError) return { data: null, error: err.message };
    console.error("setBlocked failed:", err);
    return { data: null, error: DID_NOT_WORK };
  }
}
