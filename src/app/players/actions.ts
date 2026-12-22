"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { readImageUpload } from "~/lib/image-upload";
import { ownPhotoPath } from "~/lib/profile-photo";
import { revalidatePath } from "next/cache";
import { createServerClient } from "~/lib/firebase/server";
import { validateUsername } from "~/lib/username";
import { cleanPlayerDetails } from "~/lib/player-profile";
import { parsePlayerRef, playerLookup } from "~/lib/player-ref";
import { cleanName } from "~/lib/person-name";

export interface UsernameCheckResult {
  available: boolean;
  cleanUsername: string;
  error?: string;
}

export interface UpdateUsernameResult {
  success: boolean;
  username?: string;
  error?: string;
}

/**
 * Checks whether a proposed @username handle is valid and available.
 */
export async function checkUsernameAvailability(
  rawUsername: string,
): Promise<UsernameCheckResult> {
  const validation = validateUsername(rawUsername);
  if (!validation.isValid) {
    return {
      available: false,
      cleanUsername: validation.cleanUsername,
      error: validation.error,
    };
  }

  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  // Call the database-level availability function
  const { data, error } = await db.rpc("check_username_available", {
    p_username: validation.cleanUsername,
    p_current_user_id: user?.id ?? undefined,
  });

  if (error) {
    console.error("check_username_available RPC error:", error);
    // Fallback: direct table query
    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("username", validation.cleanUsername)
      .maybeSingle();

    if (existing && existing.id !== user?.id) {
      return {
        available: false,
        cleanUsername: validation.cleanUsername,
        error: "This username is already taken",
      };
    }

    return {
      available: true,
      cleanUsername: validation.cleanUsername,
    };
  }

  const result = data as { available: boolean; error?: string };
  return {
    available: Boolean(result.available),
    cleanUsername: validation.cleanUsername,
    error: result.error,
  };
}

/**
 * Updates the authenticated user's unique @username handle.
 */
export async function updateUsername(
  rawUsername: string,
): Promise<UpdateUsernameResult> {
  const validation = validateUsername(rawUsername);
  if (!validation.isValid) {
    return {
      success: false,
      error: validation.error,
    };
  }

  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "You must be signed in to change your username",
    };
  }
  const refusal = await allowanceRefusal(db, "profile");
  if (refusal) return { success: false, error: refusal };

  // The only write path: it claims the handle and saves the profile in one
  // transaction, so two people cannot both take it.
  const { data, error } = await db.rpc("update_own_username", {
    p_username: validation.cleanUsername,
  });

  if (error) {
    console.error("update_own_username RPC error:", error);
    return {
      success: false,
      error: "Could not save the username. Try again.",
    };
  }
  const result = data as { ok: boolean; error?: string; username?: string };
  if (!result.ok) {
    return {
      success: false,
      error: result.error || "Failed to update username",
    };
  }

  // Update user auth metadata if possible so client sessions have it immediately
  try {
    await db.auth.updateUser({
      data: { username: validation.cleanUsername },
    });
  } catch {
    // Non-critical if auth metadata update fails
  }

  revalidatePath("/players");
  revalidatePath("/dashboard");
  revalidatePath("/search");
  revalidatePath(`/players/${validation.cleanUsername}`);
  revalidatePath(`/players/${user.id}`);

  return {
    success: true,
    username: validation.cleanUsername,
  };
}

export interface UpdateProfileResult {
  success: boolean;
  error?: string;
}

const FULL_NAME_MAX = 60;

/**
 * Updates the authenticated user's display name and self-described details
 * (location, role, batting hand, bowling style). Search keys and the name
 * snapshots on rosters are kept by the write hooks.
 */
export async function updateProfile(input: {
  full_name: string;
  location?: string | null;
  playing_role?: string | null;
  batting_hand?: string | null;
  bowling_style?: string | null;
}): Promise<UpdateProfileResult> {
  const fullName = cleanName(
    typeof input.full_name === "string" ? input.full_name : "",
  );
  if (fullName.length < 2) {
    return { success: false, error: "Enter at least 2 characters" };
  }
  if (fullName.length > FULL_NAME_MAX) {
    return {
      success: false,
      error: `Use at most ${FULL_NAME_MAX} characters`,
    };
  }
  const details = cleanPlayerDetails(input);
  if (!details.ok) return { success: false, error: details.error };

  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return {
      success: false,
      error: "You must be signed in to change your profile",
    };
  }
  const refusal = await allowanceRefusal(db, "profile");
  if (refusal) return { success: false, error: refusal };

  const { error } = await db
    .from("users")
    .update({
      full_name: fullName,
      ...details.value,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) {
    return { success: false, error: error.message || "Failed to save profile" };
  }

  try {
    await db.auth.updateUser({ data: { full_name: fullName } });
  } catch {
    // Non-critical if auth metadata update fails
  }

  revalidatePath("/players");
  revalidatePath("/dashboard");
  revalidatePath("/search");
  revalidatePath(`/players/${user.id}`);

  return { success: true };
}

const PHOTO_FOLDER = "user-avatars";
const PHOTO_RULES = {
  maxBytes: 512 * 1024,
  tooLarge: "That photo is too large",
  svg: false,
};

type ServerDb = Awaited<ReturnType<typeof createServerClient>>;

export interface ProfilePhotoResult {
  url: string | null;
  error: string | null;
}

/** Saves the photo on the profile, its copies and the account. */
async function savePhoto(
  db: ServerDb,
  userId: string,
  url: string | null,
): Promise<ProfilePhotoResult> {
  const { data: before } = await db
    .from("users")
    .select("avatar_url")
    .eq("id", userId)
    .maybeSingle();
  const { error } = await db
    .from("users")
    .update({
      avatar_url: url,
      avatar_source: url ? "upload" : "none",
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) {
    console.error("Saving the profile photo failed:", error);
    return { url: null, error: "Could not save the photo. Try again." };
  }

  // The replaced file goes: a photo taken down must not stay reachable.
  const old = ownPhotoPath(before?.avatar_url, userId);
  if (old) {
    const { error: removeError } = await db.storage
      .from(PHOTO_FOLDER)
      .remove([old]);
    if (removeError) {
      console.error("Deleting the old profile photo failed:", removeError);
    }
  }

  try {
    await db.auth.updateUser({ data: { avatar_url: url } });
  } catch (err) {
    // The profile is right; only the header's copy waits.
    console.error("Mirroring the profile photo failed:", err);
  }

  revalidatePath("/players");
  revalidatePath("/dashboard");
  revalidatePath("/search");
  revalidatePath(`/players/${userId}`);
  return { url, error: null };
}

/**
 * Stores the signed-in player's own photo. The browser sends it cropped and
 * re-encoded (`cropPhoto`), which also drops where it was taken; the type
 * comes from its bytes (`readImageUpload`).
 */
export async function updateProfilePhoto(
  file: File,
): Promise<ProfilePhotoResult> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return { url: null, error: "You must be signed in to change your photo" };
  }
  if (!(file instanceof Blob)) return { url: null, error: "Choose a photo" };

  const { bytes, image } = await readImageUpload(file, PHOTO_RULES);
  if (!image.ok) return { url: null, error: image.error };
  const refusal = await allowanceRefusal(db, "upload");
  if (refusal) return { url: null, error: refusal };

  const folder = db.storage.from(PHOTO_FOLDER);
  const path = `${user.id}/${Date.now()}.${image.ext}`;
  const { data: uploaded, error } = await folder.upload(path, bytes, {
    contentType: image.contentType,
    upsert: true,
    // A new path per upload: the file at it never changes.
    immutable: true,
  });
  if (!uploaded) {
    console.error("Profile photo upload failed:", error);
    return { url: null, error: "Could not upload the photo. Try again." };
  }
  const saved = await savePhoto(db, user.id, uploaded.publicUrl);
  if (saved.error) await folder.remove([path]);
  return saved;
}

/** Takes the signed-in player's photo down: their initials show instead. */
export async function removeProfilePhoto(): Promise<ProfilePhotoResult> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return { url: null, error: "You must be signed in to change your photo" };
  }
  return savePhoto(db, user.id, null);
}

/**
 * Looks up a player by `@handle` or by id (see `~/lib/player-ref`).
 */
export async function getPlayerByIdOrHandle(idOrHandle: string) {
  const ref = parsePlayerRef(idOrHandle);
  if (!ref) return null;

  const db = await createServerClient();
  const { column, value } = playerLookup(ref);
  const { data } = await db
    .from("users")
    .select("id, full_name, avatar_url, username, location")
    .eq(column, value)
    .maybeSingle();
  return data;
}
