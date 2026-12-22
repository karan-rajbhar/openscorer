import { describe, expect, it, vi } from "vitest";
import type { DecodedIdToken } from "firebase-admin/auth";

vi.mock("server-only", () => ({}));
vi.mock("./admin", () => ({ getAdminAuth: vi.fn() }));

import { decodedTokenToUser } from "./session";

const token = (fields: Partial<DecodedIdToken>) =>
  ({ uid: "u1", ...fields }) as DecodedIdToken;

describe("decodedTokenToUser", () => {
  it("keeps a verified email, in lower case", () => {
    expect(
      decodedTokenToUser(token({ email: "A@Gmail.com", email_verified: true }))
        .email,
    ).toBe("a@gmail.com");
  });

  it("drops an unverified one: it must not match a profile or an invite", () => {
    expect(
      decodedTokenToUser(
        token({ email: "victim@gmail.com", email_verified: false }),
      ).email,
    ).toBeNull();
  });
});
