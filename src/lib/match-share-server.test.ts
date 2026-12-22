import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MemoryDataSource } from "./firebase/datasource";
import { loadMatchCreator } from "./match-share-server";
import { clearMetadataCache } from "./metadata-cache";

const people = () =>
  new MemoryDataSource({
    users: [
      { id: "u1", full_name: " Asha Rao ", email: "asha@example.com", phone: "1" },
      { id: "u2", full_name: null },
    ],
  });

describe("loadMatchCreator", () => {
  beforeEach(() => clearMetadataCache());

  it("answers the name and the id, and nothing else of the account", async () => {
    expect(await loadMatchCreator("u1", people())).toEqual({
      id: "u1",
      name: "Asha Rao",
    });
  });

  it("answers null without a maker, an account or a name", async () => {
    expect(await loadMatchCreator(null, people())).toBeNull();
    expect(await loadMatchCreator("gone", people())).toBeNull();
    expect(await loadMatchCreator("u2", people())).toBeNull();
  });

  it("leaves the page alone when the read fails", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    const ds = people();
    ds.getById = async () => {
      throw new Error("14 UNAVAILABLE");
    };
    expect(await loadMatchCreator("u1", ds)).toBeNull();
    // Not remembered: the next visit has it.
    expect(await loadMatchCreator("u1", people())).toMatchObject({ id: "u1" });
  });
});
