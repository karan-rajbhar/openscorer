"use server";

import { allowanceRefusal } from "~/lib/allowance";
import { isClubAdminOf } from "~/lib/firebase/permissions";
import { createServerClient } from "~/lib/firebase/server";
import { ensureUserProfile } from "~/lib/firebase/user-profile";
import { readImageUpload } from "~/lib/image-upload";
import { idOfRequest, inTurn, madeBefore } from "~/lib/made-once";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function createClub(formData: FormData) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };

  await ensureUserProfile(db, user);

  const name = (formData.get("name") as string)?.trim();
  if (!name) return { error: "Club name is required" };

  const clubType = (formData.get("club_type") as string) || "community";
  const validTypes = ["community", "corporate", "school", "professional"];
  const safeType = validTypes.includes(clubType) ? clubType : "community";

  const request = idOfRequest("clubs", user.id, formData.get("request_id"));
  if (request.error) return { error: request.error };

  return inTurn(db, request.id, async () => {
    const before = await madeBefore(db, "clubs", request.id);
    const refusal = before ? null : await allowanceRefusal(db, "club");
    if (refusal) return { error: refusal };

    const { data, error } = before
      ? { data: before, error: null }
      : await db
          .from("clubs")
          .insert({
            ...(request.id ? { id: request.id } : {}),
            name,
            short_name: (formData.get("short_name") as string) || null,
            location: (formData.get("location") as string) || null,
            description: (formData.get("description") as string) || null,
            contact_email: (formData.get("contact_email") as string) || null,
            contact_phone: (formData.get("contact_phone") as string) || null,
            website_url: (formData.get("website_url") as string) || null,
            club_type: safeType,
            is_public: true,
            owner_id: user.id,
          })
          .select("id")
          .single();

    if (error) {
      console.error("createClub:", error);
      return { error: error.message };
    }

    // Auto-add creator as owner member. A club made before may have them
    // already: they are refused a second place.
    const { error: memError } = await db.from("club_memberships").insert({
      club_id: data.id,
      user_id: user.id,
      role: "owner",
      status: "active",
    });

    if (memError && !before) {
      console.warn("createClub member insertion warning:", memError.message);
    }

    revalidatePath("/clubs");
    redirect(`/clubs/${data.id}`);
  });
}

export async function joinClub(clubId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in to join a club" };

  await ensureUserProfile(db, user);

  // Check if membership record already exists
  const { data: existing } = await db
    .from("club_memberships")
    .select("id, status, role")
    .eq("club_id", clubId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing?.status === "active") return { success: true };

  // Anyone may join a public club (null or absent: public); a private one
  // takes its members by invite.
  const { data: club } = await db
    .from("clubs")
    .select("id, is_public")
    .eq("id", clubId)
    .maybeSingle();
  if (!club) return { error: "Club not found" };
  if (club.is_public === false) {
    return { error: "This club takes new members by invite only" };
  }
  const refusal = await allowanceRefusal(db, "club_join");
  if (refusal) return { error: refusal };

  if (existing) {
    const { error: updateError } = await db
      .from("club_memberships")
      .update({ status: "active", role: "member" })
      .eq("id", existing.id);

    if (updateError) {
      console.error("joinClub reactivate error:", updateError);
      return { error: updateError.message };
    }
    revalidatePath(`/clubs/${clubId}`);
    return { success: true };
  }

  const { error } = await db.from("club_memberships").insert({
    club_id: clubId,
    user_id: user.id,
    role: "member",
    status: "active",
  });

  if (error) {
    console.error("joinClub error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

export async function leaveClub(clubId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  // Check if user is the club owner
  const { data: club } = await db
    .from("clubs")
    .select("owner_id")
    .eq("id", clubId)
    .single();

  if (club?.owner_id === user.id) {
    return {
      error:
        "Club owners cannot leave their own club. You can delete the club or transfer ownership instead.",
    };
  }

  const { error } = await db
    .from("club_memberships")
    .delete()
    .eq("club_id", clubId)
    .eq("user_id", user.id);

  if (error) {
    console.error("leaveClub error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

/** Only the club's owner: for what its other admins may not do. */
async function isClubOwner(
  db: Awaited<ReturnType<typeof createServerClient>>,
  clubId: string,
  userId: string,
): Promise<boolean> {
  const { data: club } = await db
    .from("clubs")
    .select("owner_id")
    .eq("id", clubId)
    .single();
  return club?.owner_id === userId;
}

export async function updateMemberRole(
  clubId: string,
  membershipId: string,
  newRole: "admin" | "member",
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const isOwner = await isClubOwner(db, clubId, user.id);
  if (!isOwner) {
    return { error: "Only the club owner can change member roles" };
  }

  const { error } = await db
    .from("club_memberships")
    .update({ role: newRole })
    .eq("id", membershipId)
    .eq("club_id", clubId);

  if (error) {
    console.error("updateMemberRole error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

/**
 * A season and an honour go without a request id (`~/lib/made-once`): asked
 * for again after a lost answer, they are known by their words. Capitals
 * and the spaces around them make no difference.
 */
const plain = (words: string | null | undefined) =>
  (words ?? "").trim().toLowerCase();

export async function createSeason(
  clubId: string,
  name: string,
  startDate?: string | null,
  endDate?: string | null,
  isCurrent?: boolean,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to manage seasons for this club" };
  }

  return inTurn(db, `seasons-${clubId}`, async () => {
    const { data: seasons, error: readError } = await db
      .from("club_seasons")
      .select("name")
      .eq("club_id", clubId);
    if (readError) return { error: readError.message };
    const same = seasons?.find((s) => plain(s.name) === plain(name));
    if (same) {
      // The page may not show it yet: the answer that said so was lost.
      revalidatePath(`/clubs/${clubId}`);
      return {
        error: `This club already has a season called ${same.name.trim()}`,
      };
    }

    const refusal = await allowanceRefusal(db, "entry");
    if (refusal) return { error: refusal };

    if (isCurrent) {
      // Reset previous is_current flags for this club
      await db
        .from("club_seasons")
        .update({ is_current: false })
        .eq("club_id", clubId);
    }

    const { error } = await db.from("club_seasons").insert({
      club_id: clubId,
      name: name.trim(),
      start_date: startDate || null,
      end_date: endDate || null,
      is_current: isCurrent ?? false,
    });

    if (error) {
      console.error("createSeason error:", error);
      return { error: error.message };
    }

    revalidatePath(`/clubs/${clubId}`);
    return { success: true };
  });
}

export async function inductHallOfFame(
  clubId: string,
  data: {
    playerId: string;
    category: string;
    title: string;
    description?: string | null;
    seasonOrYear?: string | null;
    recordMetric?: string | null;
  },
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  await ensureUserProfile(db, user);

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return {
      error:
        "You are not authorized to induct members into this club's Hall of Fame",
    };
  }

  return inTurn(db, `honours-${clubId}`, async () => {
    const { data: honours, error: readError } = await db
      .from("club_hall_of_fame")
      .select("title, season_or_year, record_metric")
      .eq("club_id", clubId)
      .eq("player_id", data.playerId);
    if (readError) return { error: readError.message };
    const same = honours?.some(
      (h) =>
        plain(h.title) === plain(data.title) &&
        plain(h.season_or_year) === plain(data.seasonOrYear) &&
        // Two records of one player may differ in nothing else.
        plain(h.record_metric) === plain(data.recordMetric),
    );
    if (same) {
      revalidatePath(`/clubs/${clubId}`);
      return { error: "This player already has this honour" };
    }
    const { error: refused } = await db.rpc("assert_may_add", { p_user_id: data.playerId });
    if (refused) return { error: refused.message };

    const refusal = await allowanceRefusal(db, "entry");
    if (refusal) return { error: refusal };

    const { error } = await db.from("club_hall_of_fame").insert({
      club_id: clubId,
      player_id: data.playerId,
      category: data.category,
      title: data.title.trim(),
      description: data.description?.trim() || null,
      season_or_year: data.seasonOrYear?.trim() || null,
      record_metric: data.recordMetric?.trim() || null,
      created_by: user.id,
    });

    if (error) {
      console.error("inductHallOfFame error:", error);
      return { error: error.message };
    }

    revalidatePath(`/clubs/${clubId}`);
    return { success: true };
  });
}

export async function updateClubSocialLinks(
  clubId: string,
  socialLinks: Record<string, string>,
) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to update this club's links" };
  }

  const { error } = await db
    .from("clubs")
    .update({ social_links: socialLinks })
    .eq("id", clubId);

  if (error) {
    console.error("updateClubSocialLinks error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

export async function updateClub(clubId: string, formData: FormData) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to update this club" };
  }

  const name = (formData.get("name") as string)?.trim();
  if (!name) return { error: "Club name is required" };

  const short_name = (formData.get("short_name") as string)?.trim() || null;
  const location = (formData.get("location") as string)?.trim() || null;
  const description = (formData.get("description") as string)?.trim() || null;
  const contact_email =
    (formData.get("contact_email") as string)?.trim() || null;
  const contact_phone =
    (formData.get("contact_phone") as string)?.trim() || null;
  const website_url = (formData.get("website_url") as string)?.trim() || null;
  const founded_year_raw = formData.get("founded_year");
  const founded_year = founded_year_raw
    ? parseInt(founded_year_raw as string, 10)
    : null;
  const clubType = (formData.get("club_type") as string) || "community";
  const validTypes = ["community", "corporate", "school", "professional"];
  const safeType = validTypes.includes(clubType) ? clubType : "community";

  const { error } = await db
    .from("clubs")
    .update({
      name,
      short_name,
      location,
      description,
      contact_email,
      contact_phone,
      website_url,
      founded_year,
      club_type: safeType,
      updated_at: new Date().toISOString(),
    })
    .eq("id", clubId);

  if (error) {
    console.error("updateClub error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  revalidatePath("/clubs");
  return { success: true };
}

export async function removeMember(clubId: string, membershipId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const isOwner = await isClubOwner(db, clubId, user.id);
  const isAdmin = isOwner || (await isClubAdminOf(db, clubId, user.id));

  if (!isAdmin) {
    return { error: "You are not authorized to remove members from this club" };
  }

  const { data: targetMembership, error: fetchErr } = await db
    .from("club_memberships")
    .select("id, role, user_id")
    .eq("id", membershipId)
    .eq("club_id", clubId)
    .single();

  if (fetchErr || !targetMembership) {
    return { error: "Member record not found" };
  }

  if (targetMembership.role === "owner") {
    return { error: "Cannot remove the club owner" };
  }

  if (!isOwner && targetMembership.role === "admin") {
    return { error: "Only the club owner can remove club administrators" };
  }

  const { error } = await db
    .from("club_memberships")
    .delete()
    .eq("id", membershipId)
    .eq("club_id", clubId);

  if (error) {
    console.error("removeMember error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

export type ClubInviteStatus =
  | "invited"
  | "already_invited"
  | "added"
  | "already_member";

/**
 * Invites an email to a club (admins only). No email is sent: the admin
 * shares the sign-in message. Someone already on OpenScorer joins the club
 * at once; a new email may sign in and becomes a member on first sign-in
 * (`acceptInvitations`).
 */
export async function inviteClubMember(
  clubId: string,
  email: string,
): Promise<
  | { error: string }
  | {
      success: true;
      status: ClubInviteStatus;
      message: string;
      /** Set when the invitee still has to sign in: share the message. */
      shareEmail: string | null;
    }
> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to invite members to this club" };
  }

  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: "A valid email address is required" };
  }
  const refusal = await allowanceRefusal(db, "invite");
  if (refusal) return { error: refusal };

  // Emails live in server-only users_private (same id as the profile).
  const { data: existingUser } = await db
    .from("users_private")
    .select("id")
    .eq("email", cleanEmail)
    .maybeSingle();

  if (existingUser) {
    const { data: profile } = await db
      .from("users")
      .select("full_name")
      .eq("id", existingUser.id)
      .maybeSingle();
    const name = (profile?.full_name as string | null) ?? null;
    const { data: existingMember } = await db
      .from("club_memberships")
      .select("id, status")
      .eq("club_id", clubId)
      .eq("user_id", existingUser.id)
      .maybeSingle();

    if (existingMember?.status === "active") {
      return {
        success: true,
        status: "already_member",
        message: `${name ?? "They"} ${name ? "is" : "are"} already a member.`,
        shareEmail: null,
      };
    }
    const { error: refused } = await db.rpc("assert_may_add", { p_user_id: existingUser.id });
    if (refused) return { error: refused.message };
    const now = new Date().toISOString();
    const { error } = existingMember
      ? await db
          .from("club_memberships")
          .update({ status: "active", role: "member", updated_at: now })
          .eq("id", existingMember.id)
      : await db.from("club_memberships").insert({
          club_id: clubId,
          user_id: existingUser.id,
          role: "member",
          status: "active",
        });
    if (error) {
      console.error("inviteClubMember error:", error);
      return { error: error.message };
    }
    revalidatePath(`/clubs/${clubId}`);
    return {
      success: true,
      status: "added",
      message: `${name ?? "They"} ${name ? "is" : "are"} now a member of the club.`,
      shareEmail: null,
    };
  }

  // One open invite per email and club: sending again reuses it.
  const { data: invites } = await db
    .from("club_invitations")
    .select("id, status, expires_at")
    .eq("club_id", clubId)
    .eq("email", cleanEmail);
  const open = (invites ?? []).find(
    (i) =>
      i.status === "pending" &&
      (!i.expires_at || new Date(i.expires_at).getTime() > Date.now()),
  );
  if (open) {
    return {
      success: true,
      status: "already_invited",
      message: "That email is already invited. You can send the message again.",
      shareEmail: cleanEmail,
    };
  }

  const { error } = await db.from("club_invitations").insert({
    club_id: clubId,
    invited_by: user.id,
    email: cleanEmail,
    user_id: null,
    status: "pending",
  });

  if (error) {
    console.error("inviteClubMember error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return {
    success: true,
    status: "invited",
    message: "Invite saved. Send them the message below.",
    shareEmail: cleanEmail,
  };
}

/** Withdraws a club's pending invite (admins only): signing in with the email no longer joins the club. */
export async function revokeClubInvite(
  clubId: string,
  inviteId: string,
): Promise<{ error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { error: "You must be logged in" };
  if (!(await isClubAdminOf(db, clubId, user.id))) {
    return { error: "Only the club's admins can withdraw its invites" };
  }
  const { data: invite } = await db
    .from("club_invitations")
    .select("id, club_id, status")
    .eq("id", inviteId)
    .maybeSingle();
  if (!invite || invite.club_id !== clubId) {
    return { error: "Invite not found" };
  }
  if (invite.status !== "pending") {
    return { error: "That invite is no longer pending" };
  }
  const { error } = await db
    .from("club_invitations")
    .update({ status: "revoked", updated_at: new Date().toISOString() })
    .eq("id", inviteId);
  if (error) return { error: error.message };
  revalidatePath(`/clubs/${clubId}`);
  return { error: null };
}

export async function deleteSeason(seasonId: string, clubId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to manage seasons for this club" };
  }

  const { error } = await db
    .from("club_seasons")
    .delete()
    .eq("id", seasonId)
    .eq("club_id", clubId);

  if (error) {
    console.error("deleteSeason error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

export async function removeHallOfFame(hallOfFameId: string, clubId: string) {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) return { error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return { error: "You are not authorized to manage the Hall of Fame" };
  }

  const { error } = await db
    .from("club_hall_of_fame")
    .delete()
    .eq("id", hallOfFameId)
    .eq("club_id", clubId);

  if (error) {
    console.error("removeHallOfFame error:", error);
    return { error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  return { success: true };
}

// Logos and banners are typed by their bytes, never by what the browser
// declares (`readImageUpload`).
const LOGO_RULES = {
  maxBytes: 2 * 1024 * 1024, // 2 MB
  tooLarge: "Logo must be under 2 MB",
  svg: true,
};
const BANNER_RULES = {
  maxBytes: 5 * 1024 * 1024, // 5 MB
  tooLarge: "Banner image must be under 5 MB",
  svg: false,
};

export async function updateClubLogo(
  clubId: string,
  file: File,
): Promise<{ data: string | null; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { data: null, error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return {
      data: null,
      error: "You are not authorized to update this club's logo",
    };
  }

  const { bytes, image } = await readImageUpload(file, LOGO_RULES);
  if (!image.ok) return { data: null, error: image.error };
  const refusal = await allowanceRefusal(db, "upload");
  if (refusal) return { data: null, error: refusal };
  const path = `${clubId}/logo-${Date.now()}.${image.ext}`;

  const { data: uploaded, error: uploadError } = await db.storage
    .from("club-assets")
    .upload(path, bytes, {
      contentType: image.contentType,
      upsert: true,
      // A new path per upload: the file at it never changes.
      immutable: true,
    });

  if (!uploaded) {
    console.error("Club logo upload failed:", uploadError);
    return {
      data: null,
      error: uploadError?.message || "Failed to upload club logo",
    };
  }

  const { error: updateError } = await db
    .from("clubs")
    .update({
      logo_url: uploaded.publicUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", clubId);

  if (updateError) {
    console.error("Error saving club logo URL:", updateError);
    return { data: null, error: updateError.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  revalidatePath("/clubs");
  return { data: uploaded.publicUrl, error: null };
}

export async function removeClubLogo(
  clubId: string,
): Promise<{ success: boolean; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { success: false, error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return {
      success: false,
      error: "You are not authorized to update this club's logo",
    };
  }

  const { error } = await db
    .from("clubs")
    .update({
      logo_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", clubId);

  if (error) {
    console.error("removeClubLogo error:", error);
    return { success: false, error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  revalidatePath("/clubs");
  return { success: true, error: null };
}

export async function updateClubBanner(
  clubId: string,
  file: File,
): Promise<{ data: string | null; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { data: null, error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return {
      data: null,
      error: "You are not authorized to update this club's banner",
    };
  }

  const { bytes, image } = await readImageUpload(file, BANNER_RULES);
  if (!image.ok) return { data: null, error: image.error };
  const refusal = await allowanceRefusal(db, "upload");
  if (refusal) return { data: null, error: refusal };
  const path = `${clubId}/banner-${Date.now()}.${image.ext}`;

  const { data: uploaded, error: uploadError } = await db.storage
    .from("club-assets")
    .upload(path, bytes, {
      contentType: image.contentType,
      upsert: true,
      // A new path per upload: the file at it never changes.
      immutable: true,
    });

  if (!uploaded) {
    console.error("Club banner upload failed:", uploadError);
    return {
      data: null,
      error: uploadError?.message || "Failed to upload club banner",
    };
  }

  const { error: updateError } = await db
    .from("clubs")
    .update({
      banner_url: uploaded.publicUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", clubId);

  if (updateError) {
    console.error("Error saving club banner URL:", updateError);
    return { data: null, error: updateError.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  revalidatePath("/clubs");
  return { data: uploaded.publicUrl, error: null };
}

export async function removeClubBanner(
  clubId: string,
): Promise<{ success: boolean; error: string | null }> {
  const db = await createServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { success: false, error: "You must be logged in" };

  const canManage = await isClubAdminOf(db, clubId, user.id);
  if (!canManage) {
    return {
      success: false,
      error: "You are not authorized to update this club's banner",
    };
  }

  const { error } = await db
    .from("clubs")
    .update({
      banner_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", clubId);

  if (error) {
    console.error("removeClubBanner error:", error);
    return { success: false, error: error.message };
  }

  revalidatePath(`/clubs/${clubId}`);
  revalidatePath("/clubs");
  return { success: true, error: null };
}


