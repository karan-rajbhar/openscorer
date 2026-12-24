import { describe, expect, it } from "vitest";
import type { AppUser } from "../auth-types";
import { MemoryDataSource } from "../datasource";
import {
  acceptInvitations,
  canSignIn,
  inviteEmail,
  invitedToMatch,
  revokeInvitation,
  takeInviteBack,
} from "./access";

function googleUser(id: string, email: string): AppUser {
  return { id, email, phone: null, user_metadata: {}, provider: "google.com" };
}

// Profiles are public; their emails live in server-only users_private.
const member = { id: "member-1" };
const memberPrivate = { id: "member-1", email: "member@gmail.com" };

describe("canSignIn", () => {
  const stranger = googleUser("new", "stranger@gmail.com");

  it("lets anyone in with a verified email", () => {
    expect(canSignIn(stranger, true, false)).toBe(true);
  });

  it("refuses a new account whose email is unverified or missing", () => {
    expect(canSignIn(stranger, false, false)).toBe(false);
    expect(canSignIn({ ...stranger, email: null }, true, false)).toBe(false);
  });

  it("refuses a new account not made with Google", () => {
    for (const provider of ["password", "anonymous", null]) {
      expect(canSignIn({ ...stranger, provider }, true, false)).toBe(false);
    }
  });

  it("always lets an account with a profile in", () => {
    expect(canSignIn({ ...stranger, email: null }, false, true)).toBe(true);
  });
});

describe("inviteEmail", () => {
  it("requires a caller with a profile", async () => {
    const ds = new MemoryDataSource();
    await expect(inviteEmail(ds, "ghost", "a@gmail.com")).rejects.toThrow(
      "Authentication required",
    );
  });

  it("creates one pending invite per email", async () => {
    const ds = new MemoryDataSource({
      users: [member],
      users_private: [memberPrivate],
    });
    expect(await inviteEmail(ds, "member-1", " New@Gmail.com ")).toEqual({
      status: "invited",
    });
    expect(await inviteEmail(ds, "member-1", "new@gmail.com")).toEqual({
      status: "already_invited",
    });
    const invites = await ds.query("invitations", []);
    expect(invites).toHaveLength(1);
    expect(invites[0]).toMatchObject({
      email: "new@gmail.com",
      invited_by: "member-1",
      status: "pending",
    });
  });

  it("reports people who already have access", async () => {
    const ds = new MemoryDataSource({
      users: [member],
      users_private: [memberPrivate],
    });
    expect(await inviteEmail(ds, "member-1", "member@gmail.com")).toEqual({
      status: "already_member",
    });
  });

  it("rejects an invalid email", async () => {
    const ds = new MemoryDataSource({
      users: [member],
      users_private: [memberPrivate],
    });
    await expect(inviteEmail(ds, "member-1", "not-an-email")).rejects.toThrow(
      "valid email",
    );
  });
});

describe("scorer invites", () => {
  const match = {
    id: "m1",
    created_by: "member-1",
    match_admins: [],
    club_id: null,
    tournament_id: null,
  };

  it("only lets the match's scorers invite scorers", async () => {
    const ds = new MemoryDataSource({
      users: [member, { id: "outsider" }],
      users_private: [
        memberPrivate,
        { id: "outsider", email: "out@gmail.com" },
      ],
      matches: [match],
    });
    await expect(
      inviteEmail(ds, "outsider", "new@gmail.com", "m1"),
    ).rejects.toThrow("Only this match's scorers");
  });

  it("adds an existing user as scorer straight away", async () => {
    const ds = new MemoryDataSource({
      users: [member, { id: "u2", full_name: "Two" }],
      users_private: [memberPrivate, { id: "u2", email: "u2@gmail.com" }],
      matches: [match],
    });
    expect(await inviteEmail(ds, "member-1", "U2@gmail.com", "m1")).toEqual({
      status: "added_scorer",
      name: "Two",
    });
    expect(await ds.getById("matches", "m1")).toMatchObject({
      match_admins: ["u2"],
    });
    expect(await inviteEmail(ds, "member-1", "u2@gmail.com", "m1")).toEqual({
      status: "already_scorer",
      name: "Two",
    });
  });

  it("makes a new invitee a scorer when they first sign in", async () => {
    const ds = new MemoryDataSource({
      users: [member],
      users_private: [memberPrivate],
      matches: [match, { ...match, id: "m2" }],
    });
    expect(await inviteEmail(ds, "member-1", "new@gmail.com", "m1")).toEqual({
      status: "invited",
    });
    // Re-inviting for another match adds it to the same pending invite.
    expect(await inviteEmail(ds, "member-1", "new@gmail.com", "m2")).toEqual({
      status: "already_invited",
    });
    const [invite] = await ds.query("invitations", []);
    expect(invite).toMatchObject({ scorer_match_ids: ["m1", "m2"] });

    await acceptInvitations(ds, "new@gmail.com", "new-uid");
    expect(await ds.getById("matches", "m1")).toMatchObject({
      match_admins: ["new-uid"],
    });
    expect(await ds.getById("matches", "m2")).toMatchObject({
      match_admins: ["new-uid"],
    });
  });
});

describe("acceptInvitations", () => {
  it("marks pending invites as accepted by the new uid", async () => {
    const ds = new MemoryDataSource({
      invitations: [{ id: "i1", email: "new@gmail.com", status: "pending" }],
    });
    await acceptInvitations(ds, "NEW@gmail.com", "uid-9");
    expect(await ds.getById("invitations", "i1")).toMatchObject({
      status: "accepted",
      accepted_by: "uid-9",
    });
  });
});

describe("revokeInvitation", () => {
  const match = {
    id: "m1",
    created_by: "scorer-1",
    match_admins: [],
    club_id: null,
    tournament_id: null,
  };
  const setup = () =>
    new MemoryDataSource({
      users: [member, { id: "scorer-1" }, { id: "other" }],
      users_private: [memberPrivate],
      matches: [match],
      invitations: [
        {
          id: "i1",
          email: "new@gmail.com",
          invited_by: "member-1",
          status: "pending",
          scorer_match_ids: [],
        },
        {
          id: "i2",
          email: "scorer@gmail.com",
          invited_by: "member-1",
          status: "pending",
          scorer_match_ids: ["m1"],
        },
        {
          id: "i3",
          email: "used@gmail.com",
          invited_by: "member-1",
          status: "accepted",
          accepted_by: "u3",
        },
      ],
    });

  it("lets the inviter revoke, and the invite grants nothing after", async () => {
    const ds = setup();
    expect(await revokeInvitation(ds, "member-1", "i1")).toEqual({
      status: "revoked",
    });
    expect(await ds.getById("invitations", "i1")).toMatchObject({
      status: "revoked",
    });
    // A revoked invite is not accepted later either.
    await acceptInvitations(ds, "new@gmail.com", "new-uid");
    const after = await ds.getById("invitations", "i1");
    expect(after?.status).toBe("revoked");
    expect(after?.accepted_by ?? null).toBeNull();
    // Revoking twice is harmless.
    expect(await revokeInvitation(ds, "member-1", "i1")).toEqual({
      status: "already_revoked",
    });
  });

  it("rejects anyone but the inviter for a plain invite", async () => {
    const ds = setup();
    await expect(revokeInvitation(ds, "other", "i1")).rejects.toThrow(
      "Only the person who sent this invite",
    );
    await expect(revokeInvitation(ds, null, "i1")).rejects.toThrow(
      "Authentication required",
    );
    expect(await ds.getById("invitations", "i1")).toMatchObject({
      status: "pending",
    });
  });

  it("lets a scorer of the invite's matches revoke a scorer invite", async () => {
    const ds = setup();
    await expect(revokeInvitation(ds, "other", "i2")).rejects.toThrow(
      "Only the person who sent this invite",
    );
    expect(await revokeInvitation(ds, "scorer-1", "i2")).toEqual({
      status: "revoked",
    });
    // Signing in later does not make them a scorer.
    await acceptInvitations(ds, "scorer@gmail.com", "late");
    expect((await ds.getById("matches", "m1"))?.match_admins).not.toContain(
      "late",
    );
  });

  it("refuses accepted and unknown invites", async () => {
    const ds = setup();
    await expect(revokeInvitation(ds, "member-1", "i3")).rejects.toThrow(
      "already accepted",
    );
    await expect(revokeInvitation(ds, "member-1", "nope")).rejects.toThrow(
      "not found",
    );
  });

  it("re-inviting a revoked email creates a fresh pending invite", async () => {
    const ds = setup();
    await revokeInvitation(ds, "member-1", "i1");
    expect(await inviteEmail(ds, "member-1", "new@gmail.com")).toEqual({
      status: "invited",
    });
    const pending = await ds.query("invitations", [
      { field: "email", op: "==", value: "new@gmail.com" },
      { field: "status", op: "==", value: "pending" },
    ]);
    expect(pending).toHaveLength(1);
  });
});

describe.each([
  ["score", "scorer_match_ids", "streamer_match_ids", "match_admins"],
  ["run the graphics", "streamer_match_ids", "scorer_match_ids", "match_streamers"],
] as const)("who is invited to %s and not here yet", (what, list, other, role) => {
  const match = (id: string, created_by = "asha") => ({
    id,
    created_by,
    match_admins: ["bala"],
    match_streamers: ["bala"],
    club_id: null,
    tournament_id: null,
  });
  const invite = (id: string, matchIds: string[], more = {}) => ({
    id,
    email: `${id}@gmail.com`,
    invited_by: "asha",
    status: "pending",
    [list]: matchIds,
    created_at: `2026-03-0${id.slice(1)}T10:00:00.000Z`,
    ...more,
  });
  const setup = () =>
    new MemoryDataSource({
      matches: [match("m1"), match("m2", "maker")],
      invitations: [
        invite("p1", ["m1"]),
        invite("p2", ["m1", "m2"]),
        invite("p3", ["m2"]),
        invite("p4", ["m1"], { status: "accepted" }),
        invite("p5", ["m1"], { status: "revoked" }),
        invite("p6", ["m1"], { [other]: ["m2"] }),
        invite("p7", ["m1"], { auction_owner_keys: ["t1|team"], auction_ids: ["t1"] }),
        // To the same match, for the other thing.
        invite("p8", [], { [other]: ["m1"] }),
      ],
    });
  const named = async (ds: MemoryDataSource, caller: string | null = "asha") =>
    (await invitedToMatch(ds, caller, "m1", list)).map((w) => w.id);
  const takeBack = (ds: MemoryDataSource, caller: string | null, id: string, matchId = "m1") =>
    takeInviteBack(ds, caller, id, matchId, list);
  const helpers = async (ds: MemoryDataSource, matchId: string) =>
    (await ds.getById("matches", matchId))?.[role];

  it("names them to whoever scores the match, the newest first", async () => {
    const ds = setup();
    const waiting = await invitedToMatch(ds, "bala", "m1", list);
    expect(waiting.map((w) => w.id)).toEqual(["p7", "p6", "p2", "p1"]);
    expect(waiting.at(-1)).toEqual({
      id: "p1",
      email: "p1@gmail.com",
      created_at: "2026-03-01T10:00:00.000Z",
    });
    for (const caller of ["outsider", null]) {
      await expect(named(ds, caller)).rejects.toThrow();
    }
  });

  it("takes one back for good when it was for this match alone", async () => {
    const ds = setup();
    // Also one that another scorer sent, and twice does no harm.
    await takeBack(ds, "bala", "p1");
    await takeBack(ds, "bala", "p1");
    expect(await ds.getById("invitations", "p1")).toMatchObject({
      status: "revoked",
      [list]: [],
    });
    await acceptInvitations(ds, "p1@gmail.com", "late");
    expect(await helpers(ds, "m1")).toEqual(["bala"]);
  });

  it("leaves what else they were invited to", async () => {
    const ds = setup();
    for (const id of ["p2", "p6", "p7"]) {
      await takeBack(ds, "asha", id);
      expect((await ds.getById("invitations", id))?.status).toBe("pending");
    }
    expect((await ds.getById("invitations", "p6"))?.[other]).toEqual(["m2"]);
    expect((await ds.getById("invitations", "p7"))?.auction_owner_keys).toEqual(["t1|team"]);
    expect(await named(ds)).toEqual(["p1"]);
    await acceptInvitations(ds, "p2@gmail.com", "late");
    expect(await helpers(ds, "m1")).toEqual(["bala"]);
    expect(await helpers(ds, "m2")).toEqual(["bala", "late"]);
  });

  it("touches no invite that is not to this match, and brings no ended one back", async () => {
    const ds = setup();
    await ds.insert("invitations", [
      invite("p0", []),
      invite("p9", ["m1", "m2"], { status: "revoked" }),
    ]);
    for (const id of ["p0", "p3", "p8", "p9", "gone"]) await takeBack(ds, "asha", id);
    const now = await ds.getByIds("invitations", ["p0", "p3", "p8", "p9"]);
    expect(now.map((i) => i.status)).toEqual(["pending", "pending", "pending", "revoked"]);
    expect((await ds.getById("invitations", "p8"))?.[other]).toEqual(["m1"]);
  });

  it("refuses who does not score the match, and says when they are here", async () => {
    const ds = setup();
    // Asha scores m1, not m2, though she sent this one.
    await expect(takeBack(ds, "asha", "p3", "m2")).rejects.toThrow("not_authorized");
    await expect(takeBack(ds, null, "p1")).rejects.toThrow("not_authorized");
    await expect(takeBack(ds, "asha", "p4")).rejects.toThrow(`signed in meanwhile and can ${what}`);
    expect((await ds.getById("invitations", "p3"))?.[list]).toEqual(["m2"]);
  });
});

describe("acceptInvitations: club invites", () => {
  it("makes the invited email a club member on first sign-in", async () => {
    const ds = new MemoryDataSource({
      users: [{ id: "new-uid", full_name: "Kiran" }],
      club_invitations: [
        { id: "ci1", club_id: "c1", email: "kiran@gmail.com", status: "pending" },
        {
          id: "ci2",
          club_id: "c2",
          email: "kiran@gmail.com",
          status: "pending",
          expires_at: "2000-01-01T00:00:00.000Z",
        },
        { id: "ci3", club_id: "c3", email: "kiran@gmail.com", status: "revoked" },
      ],
    });
    await acceptInvitations(ds, "Kiran@Gmail.com", "new-uid");

    const memberships = await ds.query("club_memberships", [
      { field: "user_id", op: "==", value: "new-uid" },
    ]);
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      club_id: "c1",
      role: "member",
      status: "active",
      user_snapshot: { full_name: "Kiran" },
    });
    expect(await ds.getById("club_invitations", "ci1")).toMatchObject({
      status: "accepted",
      user_id: "new-uid",
    });
    // Expired and revoked invites stay as they are.
    expect(await ds.getById("club_invitations", "ci2")).toMatchObject({
      status: "pending",
    });
  });

  it("keeps an existing membership's role and reactivates a left one", async () => {
    const ds = new MemoryDataSource({
      club_memberships: [
        { id: "m1", club_id: "c1", user_id: "u1", role: "admin", status: "inactive" },
      ],
      club_invitations: [
        { id: "ci1", club_id: "c1", email: "a@gmail.com", status: "pending" },
      ],
    });
    await acceptInvitations(ds, "a@gmail.com", "u1");
    expect(await ds.getById("club_memberships", "m1")).toMatchObject({
      role: "admin",
      status: "active",
    });
    const all = await ds.query("club_memberships", [
      { field: "club_id", op: "==", value: "c1" },
    ]);
    expect(all).toHaveLength(1);
  });

  it("leaves one membership when two sign-ins accept at once", async () => {
    const ds = new MemoryDataSource({
      users: [{ id: "new-uid", full_name: "Kiran" }],
      club_invitations: [
        { id: "ci1", club_id: "c1", email: "kiran@gmail.com", status: "pending" },
      ],
    });
    await Promise.all([
      acceptInvitations(ds, "kiran@gmail.com", "new-uid"),
      acceptInvitations(ds, "kiran@gmail.com", "new-uid"),
    ]);
    const memberships = await ds.query("club_memberships", [
      { field: "user_id", op: "==", value: "new-uid" },
    ]);
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({
      club_id: "c1",
      role: "member",
      status: "active",
    });
  });
});
