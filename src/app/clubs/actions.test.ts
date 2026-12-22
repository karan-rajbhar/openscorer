import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  joinClub,
  leaveClub,
  updateClub,
  removeMember,
  inviteClubMember,
  deleteSeason,
  removeHallOfFame,
  updateClubLogo,
  removeClubLogo,
  updateClubBanner,
  removeClubBanner,
} from "./actions";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockStorageFrom = vi.fn();

// Daily limits have tests of their own (rpc/allowance.test.ts).
vi.mock("~/lib/allowance", () => ({ allowanceRefusal: async () => null }));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    storage: {
      from: mockStorageFrom,
    },
    rpc: mockRpc,
  })),
}));

vi.mock("~/lib/firebase/user-profile", () => ({
  ensureUserProfile: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("Clubs Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("joinClub", () => {
    /** The `clubs` read: one row, or none. */
    const clubRead = (row: Record<string, unknown> | null) => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: row }) }),
      }),
    });
    /** The caller's membership read: one row, or none. */
    const membershipRead = (row: Record<string, unknown> | null) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: row }) }),
        }),
      }),
    });

    it("refuses a private club, and one that does not exist", async () => {
      // No write is mocked: one would throw.
      for (const [membership, club, error] of [
        [null, { id: "club-1", is_public: false }, /invite only/],
        [{ id: "mem-1", status: "inactive" }, { id: "club-1", is_public: false }, /invite only/],
        [null, null, /not found/],
      ] as const) {
        mockGetUser.mockResolvedValueOnce({ data: { user: { id: "u-123" } } });
        mockFrom
          .mockReturnValueOnce(membershipRead(membership))
          .mockReturnValueOnce(clubRead(club));
        expect((await joinClub("club-1")).error).toMatch(error);
      }
      expect(mockFrom).toHaveBeenCalledTimes(6);
    });

    it("fails when unauthenticated", async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      const res = await joinClub("club-1");
      expect(res).toEqual({ error: "You must be logged in to join a club" });
    });

    it("returns success if user is already an active member", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-123" } },
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({
        data: { id: "mem-1", status: "active", role: "member" },
      });
      const mockEq2 = vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
      const mockEq1 = vi.fn().mockReturnValueOnce({ eq: mockEq2 });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq1 });
      mockFrom.mockReturnValueOnce({ select: mockSelect });

      const res = await joinClub("club-1");
      expect(res).toEqual({ success: true });
    });

    it("reactivates membership if user previously had inactive membership", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-123" } },
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({
        data: { id: "mem-1", status: "inactive", role: "member" },
      });
      const mockEq2 = vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
      const mockEq1 = vi.fn().mockReturnValueOnce({ eq: mockEq2 });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq1 });

      const mockUpdateEq = vi.fn().mockResolvedValueOnce({ error: null });
      const mockUpdate = vi.fn().mockReturnValueOnce({ eq: mockUpdateEq });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce(clubRead({ id: "club-1", is_public: true }))
        .mockReturnValueOnce({ update: mockUpdate });

      const res = await joinClub("club-1");
      expect(res).toEqual({ success: true });
      expect(mockUpdate).toHaveBeenCalledWith({ status: "active", role: "member" });
      expect(mockUpdateEq).toHaveBeenCalledWith("id", "mem-1");
    });

    it("inserts membership successfully for new member", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-123" } },
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null });
      const mockEq2 = vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
      const mockEq1 = vi.fn().mockReturnValueOnce({ eq: mockEq2 });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq1 });

      const mockInsert = vi.fn().mockResolvedValueOnce({ error: null });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce(clubRead({ id: "club-1", is_public: null }))
        .mockReturnValueOnce({ insert: mockInsert });

      const res = await joinClub("club-1");
      expect(res).toEqual({ success: true });
      expect(mockInsert).toHaveBeenCalledWith({
        club_id: "club-1",
        user_id: "u-123",
        role: "member",
        status: "active",
      });
    });

    it("returns error message when insert fails", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-123" } },
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null });
      const mockEq2 = vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
      const mockEq1 = vi.fn().mockReturnValueOnce({ eq: mockEq2 });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq1 });

      const mockInsert = vi.fn().mockResolvedValueOnce({
        error: { message: "Database insert error" },
      });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce(clubRead({ id: "club-1", is_public: true }))
        .mockReturnValueOnce({ insert: mockInsert });

      const res = await joinClub("club-1");
      expect(res).toEqual({ error: "Database insert error" });
    });
  });

  describe("leaveClub", () => {
    it("fails when unauthenticated", async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      const res = await leaveClub("club-1");
      expect(res).toEqual({ error: "You must be logged in" });
    });

    it("prevents club owner from leaving their own club", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "owner-1" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "owner-1" },
      });
      const mockEq = vi.fn().mockReturnValueOnce({ single: mockSingle });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq });
      mockFrom.mockReturnValueOnce({ select: mockSelect });

      const res = await leaveClub("club-1");
      expect(res).toEqual({
        error:
          "Club owners cannot leave their own club. You can delete the club or transfer ownership instead.",
      });
    });

    it("deletes membership for regular member", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-123" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "owner-someone-else" },
      });
      const mockEq = vi.fn().mockReturnValueOnce({ single: mockSingle });
      const mockSelect = vi.fn().mockReturnValueOnce({ eq: mockEq });

      const mockEq2 = vi.fn().mockResolvedValueOnce({ error: null });
      const mockEq1 = vi.fn().mockReturnValueOnce({ eq: mockEq2 });
      const mockDelete = vi.fn().mockReturnValueOnce({ eq: mockEq1 });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce({ delete: mockDelete });

      const res = await leaveClub("club-1");
      expect(res).toEqual({ success: true });
      expect(mockDelete).toHaveBeenCalled();
    });
  });

  describe("updateClub", () => {
    it("fails when user is not authorized as club admin or owner", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-random" } },
      });

      // Mock checkClubAdminAuth: owner_id doesn't match and not admin membership
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockSelect = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null });
      const mockMemEq3 = vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
      const mockMemEq2 = vi.fn().mockReturnValueOnce({ eq: mockMemEq3 });
      const mockMemEq1 = vi.fn().mockReturnValueOnce({ eq: mockMemEq2 });
      const mockMemSelect = vi.fn().mockReturnValueOnce({ eq: mockMemEq1 });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce({ select: mockMemSelect });

      const fd = new FormData();
      fd.set("name", "Updated Club Name");

      const res = await updateClub("club-1", fd);
      expect(res).toEqual({
        error: "You are not authorized to update this club",
      });
    });

    it("updates club when user is owner", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });

      // Mock owner check: user is owner
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockSelect = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
      });
      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });

      mockFrom
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce({ update: mockUpdate });

      const fd = new FormData();
      fd.set("name", "New Club Name");
      fd.set("location", "London");

      const res = await updateClub("club-1", fd);
      expect(res).toEqual({ success: true });
    });
  });

  describe("removeMember", () => {
    it("prevents removing the club owner", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });

      // Mock checkClubAdminAuth: owner
      const mockOwnerSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockAdminSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });

      // Target membership check: role is 'owner'
      const mockTargetSingle = vi.fn().mockResolvedValueOnce({
        data: { id: "mem-owner", role: "owner", user_id: "u-owner" },
        error: null,
      });

      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockOwnerSingle }),
          }),
        })
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockAdminSingle }),
          }),
        })
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({ single: mockTargetSingle }),
            }),
          }),
        });

      const res = await removeMember("club-1", "mem-owner");
      expect(res).toEqual({ error: "Cannot remove the club owner" });
    });
  });

  describe("inviteClubMember", () => {
    it("validates email formatting", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });

      // Mock checkClubAdminAuth: owner
      const mockOwnerSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ single: mockOwnerSingle }),
        }),
      });

      const res = await inviteClubMember("club-1", "not-an-email");
      expect(res).toEqual({ error: "A valid email address is required" });
    });
  });

  describe("deleteSeason & removeHallOfFame", () => {
    it("deletes season when user is club admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });

      const mockOwnerSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockDelete = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockResolvedValueOnce({ error: null }),
        }),
      });

      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockOwnerSingle }),
          }),
        })
        .mockReturnValueOnce({ delete: mockDelete });

      const res = await deleteSeason("season-1", "club-1");
      expect(res).toEqual({ success: true });
    });

    it("removes hall of fame inductee when user is club admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });

      const mockOwnerSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockDelete = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockResolvedValueOnce({ error: null }),
        }),
      });

      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockOwnerSingle }),
          }),
        })
        .mockReturnValueOnce({ delete: mockDelete });

      const res = await removeHallOfFame("hof-1", "club-1");
      expect(res).toEqual({ success: true });
    });
  });

  describe("Club Branding: Logo & Banner Uploads", () => {
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];
    const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10];
    const fakeLogo = new File([new Uint8Array(PNG)], "logo.png", {
      type: "image/png",
    });
    const fakeBanner = new File([new Uint8Array(JPEG)], "banner.jpg", {
      type: "image/jpeg",
    });
    const asOwner = () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({
            single: vi.fn().mockResolvedValueOnce({
              data: { owner_id: "u-owner" },
            }),
          }),
        }),
      });
    };

    it("refuses a scripted SVG, and HTML declared as an image", async () => {
      const mockUpload = vi.fn();
      mockStorageFrom.mockReturnValue({ upload: mockUpload });
      const svg = new File(
        ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'],
        "logo.svg",
        { type: "image/svg+xml" },
      );
      const html = new File(["<html><body>hi</body></html>"], "x.png", {
        type: "image/png",
      });
      asOwner();
      expect((await updateClubLogo("club-1", svg)).error).toMatch(/scripts/);
      asOwner();
      expect((await updateClubLogo("club-1", html)).error).toMatch(
        /Use a PNG/,
      );
      asOwner();
      expect((await updateClubBanner("club-1", html)).error).toMatch(
        /Use a PNG/,
      );
      const cleanSvg = new File(
        ['<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
        "banner.png",
        { type: "image/png" },
      );
      asOwner();
      expect((await updateClubBanner("club-1", cleanSvg)).error).toBe(
        "Use a PNG, JPEG or WebP file",
      );
      expect(mockUpload).not.toHaveBeenCalled();
    });

    it("rejects logo upload when unauthenticated", async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      const res = await updateClubLogo("club-1", fakeLogo);
      expect(res).toEqual({ data: null, error: "You must be logged in" });
    });

    it("rejects logo upload when user is not admin or owner", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-random" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      const mockMaybeSingle = vi.fn().mockResolvedValueOnce({ data: null });
      mockFrom
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
          }),
        })
        .mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockReturnValueOnce({ maybeSingle: mockMaybeSingle }),
              }),
            }),
          }),
        });

      const res = await updateClubLogo("club-1", fakeLogo);
      expect(res).toEqual({
        data: null,
        error: "You are not authorized to update this club's logo",
      });
    });

    it("uploads club logo successfully for authorized admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
        }),
      });

      const mockUpload = vi.fn().mockResolvedValueOnce({ error: null });
      const mockGetPublicUrl = vi.fn().mockReturnValueOnce({
        data: { publicUrl: "https://example.com/club-assets/club-1/logo.png" },
      });
      mockStorageFrom.mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });
      mockFrom.mockReturnValueOnce({ update: mockUpdate });

      const res = await updateClubLogo("club-1", fakeLogo);
      expect(res.error).toBeNull();
      expect(res.data).toBe("https://example.com/club-assets/club-1/logo.png");
      // A fresh path per upload, cached for a year.
      expect(mockUpload).toHaveBeenCalledWith(
        expect.stringMatching(/^club-1\/logo-\d+\.png$/),
        expect.any(Uint8Array),
        expect.objectContaining({ contentType: "image/png", immutable: true }),
      );
    });

    it("removes club logo successfully for authorized admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
        }),
      });

      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });
      mockFrom.mockReturnValueOnce({ update: mockUpdate });

      const res = await removeClubLogo("club-1");
      expect(res).toEqual({ success: true, error: null });
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ logo_url: null }),
      );
    });

    it("uploads club banner successfully for authorized admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
        }),
      });

      const mockUpload = vi.fn().mockResolvedValueOnce({ error: null });
      const mockGetPublicUrl = vi.fn().mockReturnValueOnce({
        data: { publicUrl: "https://example.com/club-assets/club-1/banner.jpg" },
      });
      mockStorageFrom.mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });
      mockFrom.mockReturnValueOnce({ update: mockUpdate });

      const res = await updateClubBanner("club-1", fakeBanner);
      expect(res.error).toBeNull();
      expect(res.data).toBe("https://example.com/club-assets/club-1/banner.jpg");
    });

    it("removes club banner successfully for authorized admin", async () => {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: "u-owner" } },
      });
      const mockSingle = vi.fn().mockResolvedValueOnce({
        data: { owner_id: "u-owner" },
      });
      mockFrom.mockReturnValueOnce({
        select: vi.fn().mockReturnValueOnce({
          eq: vi.fn().mockReturnValueOnce({ single: mockSingle }),
        }),
      });

      const mockUpdate = vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      });
      mockFrom.mockReturnValueOnce({ update: mockUpdate });

      const res = await removeClubBanner("club-1");
      expect(res).toEqual({ success: true, error: null });
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ banner_url: null }),
      );
    });
  });
});
