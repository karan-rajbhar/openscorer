import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state: { ds: unknown; userId: string | null } = { ds: null, userId: null };

vi.mock("~/lib/admin-data-source", () => ({ adminDataSource: () => state.ds }));
vi.mock("~/lib/firebase/server", () => ({
  createServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.userId ? { id: state.userId } : null } }) },
  }),
}));

import { MemoryDataSource } from "~/lib/firebase/datasource";
import { TERMS_VERSION } from "~/lib/legal/text";
import { acceptTerms, getAcceptedTerms } from "./actions";

const ASHA = "asha";
let ds: MemoryDataSource;
const kept = () => ds.getById("users_private", ASHA);

beforeEach(() => {
  ds = new MemoryDataSource({ users_private: [{ id: ASHA, email: "asha@example.com", phone: null }] });
  state.ds = ds;
  state.userId = ASHA;
});

describe("what the server keeps of the terms", () => {
  it("which version somebody accepted, and when: beside their email, which stays", async () => {
    expect(await getAcceptedTerms()).toEqual({ version: 0 });
    expect(await acceptTerms(TERMS_VERSION)).toBe(true);
    expect(await getAcceptedTerms()).toEqual({ version: TERMS_VERSION });
    const row = await kept();
    expect(row).toMatchObject({ email: "asha@example.com", terms_version: TERMS_VERSION });
    expect(Date.now() - Date.parse(String(row!.terms_accepted_at))).toBeLessThan(10_000);
  });

  // The phone sends it again when an answer was lost, and an older app may know an older version only.
  it("the first time counts, and an older version never takes the place of a newer one", async () => {
    const before = { terms_version: 7, terms_accepted_at: "2026-01-01T00:00:00.000Z" };
    await ds.update("users_private", ASHA, before);
    expect(await acceptTerms(TERMS_VERSION)).toBe(true);
    expect(await kept()).toMatchObject(before);
  });

  it("takes no version there is not", async () => {
    for (const odd of [0, -1, 0.5, TERMS_VERSION + 1, NaN, "1", null, { version: 1 }]) {
      expect(await acceptTerms(odd as number), String(odd)).toBe(false);
    }
    expect(await kept()).not.toHaveProperty("terms_version");
  });

  // A phone that was away for a week may still send it after the account is gone.
  it("brings no account back, and knows nothing of who is not signed in", async () => {
    await ds.delete("users_private", ASHA);
    expect(await acceptTerms(TERMS_VERSION)).toBe(false);
    expect(await kept()).toBeNull();
    state.userId = null;
    expect(await acceptTerms(TERMS_VERSION)).toBe(false);
    expect(await getAcceptedTerms()).toBeNull();
  });
});
