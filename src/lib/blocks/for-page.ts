import "server-only";
import { cookies } from "next/headers";
import { adminDataSource } from "~/lib/admin-data-source";
import { createServerClient } from "~/lib/firebase/server";
import { BLOCKS_MARK } from "./on-device";
import { readBlocks } from "./store";

/**
 * Whom the visitor blocked, for a list that is drawn here (`hide.ts`): 1 read,
 * and only where the browser has the mark that there are any.
 */
export async function blockedForPage(): Promise<ReadonlySet<string>> {
  try {
    if (!(await cookies()).has(BLOCKS_MARK)) return new Set();
    const db = await createServerClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    return new Set(user ? await readBlocks(adminDataSource(), user.id) : []);
  } catch (err) {
    // The whole list is better than none.
    console.error("blockedForPage failed:", err);
    return new Set();
  }
}
