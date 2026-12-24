"use server";

import { adminDataSource } from "~/lib/admin-data-source";
import { createServerClient } from "~/lib/firebase/server";
import { getUserPrivate, keepAcceptedTerms } from "~/lib/firebase/user-private";
import { TERMS_VERSION } from "~/lib/legal/text";

/**
 * Who accepted the terms (`~/lib/legal/accepting.ts` says when they are
 * asked). Only kept here, never asked for by another action: an app from
 * before there were terms sends nothing, and goes on as it did.
 */

async function signedInUserId(): Promise<string | null> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return user?.id ?? null;
}

/** The version of the terms that whoever is signed in accepted last (0: none); null: nobody is signed in. 1 read. */
export async function getAcceptedTerms(): Promise<{ version: number } | null> {
  const uid = await signedInUserId();
  if (!uid) return null;
  const row = await getUserPrivate(adminDataSource(), uid);
  return { version: row?.terms_version ?? 0 };
}

/** False when it could not be kept: no such version, or no such account. */
export async function acceptTerms(version: number): Promise<boolean> {
  if (!Number.isInteger(version) || version < 1 || version > TERMS_VERSION) {
    return false;
  }
  const uid = await signedInUserId();
  return uid !== null && keepAcceptedTerms(adminDataSource(), uid, version);
}
