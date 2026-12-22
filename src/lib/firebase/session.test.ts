import { describe, expect, it, vi } from "vitest";
import type { DecodedIdToken } from "firebase-admin/auth";

vi.mock("server-only", () => ({}));
vi.mock("./admin", () => ({ getAdminAuth: vi.fn() }));

import { decodedTokenToUser } from "./session";
import { publicDownloadUrl } from "./storage";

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

describe("decodedTokenToUser: the name and photo", () => {
  const meta = (fields: Partial<DecodedIdToken>) =>
    decodedTokenToUser(token(fields)).user_metadata;

  it("are Google's, as they are", () => {
    const picture = "https://lh3.googleusercontent.com/a/ACg8ocK=s96-c";
    expect(meta({ name: "Nadia D'Souza", picture })).toEqual({
      full_name: "Nadia D'Souza",
      name: "Nadia D'Souza",
      avatar_url: picture,
    });
    expect(meta({ name: "\u0930\u0935\u093f \u0915\u0941\u092e\u093e\u0930" }).full_name).toBe(
      "\u0930\u0935\u093f \u0915\u0941\u092e\u093e\u0930",
    );
  });

  it("may be a photo uploaded here", () => {
    const ours = publicDownloadUrl("user-avatars/u1/p.jpg", "t");
    expect(meta({ picture: ours }).avatar_url).toBe(ours);
    const elsewhere = ours.replace(/\/b\/[^/]+/, "/b/other.appspot.com");
    expect(meta({ picture: elsewhere })).toEqual({});
  });

  it("are left out when the photo is from anywhere else", () => {
    for (const picture of [
      "https://evil.example/track.gif",
      "http://lh3.googleusercontent.com/a/x",
      "https://googleusercontent.com.evil.example/a",
      // A rented Google Cloud machine, and a script anyone can publish.
      "https://4.3.2.1.bc.googleusercontent.com/track.gif",
      "https://script.googleusercontent.com/macros/echo?x",
      "https://lh3.googleusercontent.com:8443/a/x",
      "https://evil.example/?x=lh3.googleusercontent.com",
      "https://lh3.googleusercontent.com@evil.example/a",
      "javascript:alert(1)",
      "not a link",
      `https://lh3.googleusercontent.com/${"a".repeat(5000)}`,
    ]) {
      expect(meta({ picture })).toEqual({});
    }
  });

  it("are left out when the address only begins like a photo uploaded here", () => {
    const here = publicDownloadUrl("user-avatars/u/1.png", "t").split("user-avatars")[0]!;
    for (const picture of [
      `${here}../../evil-bucket/o/x.svg?alt=media`,
      `${here}%2e%2e/%2E%2E/evil-bucket/o/x.svg?alt=media`,
      `${here}..\\..\\evil-bucket\\o\\x.svg?alt=media`,
    ]) {
      expect(meta({ picture })).toEqual({});
    }
  });

  it("keep a name to the length and letters a profile allows", () => {
    expect(meta({ name: "x".repeat(5000) }).full_name).toHaveLength(60);
    expect(meta({ name: " Nadia \n\u202e  Khan\u0000 " }).full_name).toBe(
      "Nadia Khan",
    );
    expect(meta({ name: " \n " })).toEqual({});
    // Marks nobody sees leave no gap, and are no name of their own.
    expect(meta({ name: "Al\u200e-Sayed\u200b" }).full_name).toBe("Al-Sayed");
    for (const name of ["\u200b\u200b", "\u200d", "\u3164", "\u2800 \u00ad"]) {
      expect(meta({ name })).toEqual({});
    }
    // Joiners shape Hindi letters and emoji.
    const joined = "\u0928\u0947\u0939\u093e\u200d \ud83d\udc68\u200d\ud83d\udc67";
    expect(meta({ name: joined }).full_name).toBe(joined);
  });
});
