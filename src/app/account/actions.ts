"use server";

import { deleteAccountOf, isAccountDeleted } from "~/lib/account-deletion";
import { adminDataSource } from "~/lib/admin-data-source";
import { DELETE_WORD } from "~/lib/delete-account-words";
import { runAlone, type RunAlone } from "~/lib/firebase/rpc/delete-account";
import { createServerClient, whoseSignIn } from "~/lib/firebase/server";
import { confirmsMatchDelete } from "~/lib/match-delete";

async function signedInUser(): Promise<string | null> {
  const db = await createServerClient();
  const { data } = await db.auth.getUser();
  return data.user?.id ?? null;
}

/** What nobody else can go on with once they are gone; null for a visitor. */
export async function getRunAlone(): Promise<RunAlone[] | null> {
  const uid = await signedInUser();
  return uid ? runAlone(adminDataSource(), uid) : null;
}

/**
 * Deletes the account of who is signed in, for good. Whose it is comes from
 * their sign-in alone, and the word they typed is looked at here too.
 */
export async function deleteOwnAccount(
  typed: string,
): Promise<{ success: boolean; error: string | null }> {
  if (typeof typed !== "string" || !confirmsMatchDelete(typed, DELETE_WORD)) {
    return { success: false, error: `Type "${DELETE_WORD}" to confirm` };
  }
  const uid = await signedInUser();
  if (!uid) {
    // Tapped again because the answer was lost: it has been done.
    const was = await whoseSignIn();
    if (was && (await isAccountDeleted(was))) return { success: true, error: null };
    return { success: false, error: "Sign in again to delete your account" };
  }
  try {
    await deleteAccountOf(uid);
    return { success: true, error: null };
  } catch (err) {
    console.error("Deleting an account failed:", err);
    const begun = await isAccountDeleted(uid).catch(() => false);
    return {
      success: false,
      error: begun
        ? "We could not finish that. Tap again, or leave it to us: it goes on by itself."
        : "Could not delete your account. Try again.",
    };
  }
}
