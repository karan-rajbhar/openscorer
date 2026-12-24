/**
 * Deleting an account, as the server does it: with the live database, the
 * files and the sign-ins. What is done, and in which order, is in
 * `~/lib/firebase/rpc/delete-account`.
 */

import "server-only";
import { adminDataSource } from "~/lib/admin-data-source";
import { afterResponse } from "~/lib/after-response";
import { deleteSignIn } from "~/lib/firebase/account-status";
import { getAdminFirestore } from "~/lib/firebase/admin";
import { AdminDataSource } from "~/lib/firebase/datasource-admin";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { ACCOUNT_DELETIONS, deleteAccount, finishDeletion, finishDeletions, type DeletionContext } from "~/lib/firebase/rpc/delete-account";
import { storage } from "~/lib/firebase/storage";
import { clearMetadataCache } from "~/lib/metadata-cache";

function context(): DeletionContext {
  const db = getAdminFirestore();
  return {
    db,
    ds: derivedFieldsDataSource(new AdminDataSource(db)),
    deletePhotos: (id) => storage.from("user-avatars").removeAll(id),
    deleteSignIn,
  };
}

/** Goes on after the response with what is left of somebody's deletion; nothing for whoever never asked for one. */
export function finishDeletionOf(uid: string): void {
  afterResponse("Finishing a deletion", () => finishDeletion(context(), uid));
}

/** Deletes the account: who they were is gone when this ends well. If it does not, it is gone on with all the same. */
export async function deleteAccountOf(uid: string): Promise<void> {
  finishDeletionOf(uid);
  await deleteAccount(context(), uid);
  // The titles of pages this server has shown.
  clearMetadataCache();
}

/** Whether they asked for it: with their sign-in gone too, all of who they were is. */
export async function isAccountDeleted(uid: string): Promise<boolean> {
  return (await adminDataSource().getById(ACCOUNT_DELETIONS, uid)) !== null;
}

const EVERY_MS = 60 * 60_000;
let looked = 0;

/** Finishes what a server that stopped has left of anybody's: from what is asked often, at most once an hour. */
export function finishOldDeletions(): void {
  if (Date.now() - looked < EVERY_MS) return;
  looked = Date.now();
  afterResponse("Finishing old deletions", () => finishDeletions(context()));
}
