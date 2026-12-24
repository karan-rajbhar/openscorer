import { describe, expect, it } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { missingIndex } from "./needs-index";

const is = (field: string) => ({ field, op: "==" as const, value: "x" });
const indexes = [
  { collectionGroup: "matches", fields: [{ fieldPath: "club_id", order: "ASCENDING" as const }, { fieldPath: "at", order: "DESCENDING" as const }] },
  { collectionGroup: "matches", fields: [{ fieldPath: "status", order: "ASCENDING" as const }, { fieldPath: "at", order: "DESCENDING" as const }] },
  { collectionGroup: "matches", fields: [{ fieldPath: "club_id", order: "ASCENDING" as const }, { fieldPath: "runs", order: "ASCENDING" as const }] },
];
const missing = (filters: Parameters<typeof missingIndex>[1], order?: Parameters<typeof missingIndex>[2], sum?: string) => missingIndex("matches", filters, order, sum, indexes);
const latest = [{ field: "at", direction: "desc" as const }];

describe("which questions Firestore would refuse", () => {
  it("answers one field, or fields that must all equal something, without an index", () => {
    expect(missing([is("venue")])).toBeNull();
    expect(missing([is("venue"), is("format")])).toBeNull();
    expect(missing([], [{ field: "at", direction: "asc" }])).toBeNull();
    expect(missing([{ field: "at", op: ">", value: "2026" }])).toBeNull();
  });

  it("needs one for a filter beside an order, a range or a sum, in that direction", () => {
    expect(missing([is("club_id")], latest)).toBeNull();
    expect(missing([is("club_id")], [{ field: "at", direction: "asc" }])).toBe("matches: club_id, at asc");
    expect(missing([is("venue")], latest)).toBe("matches: venue, at desc");
    expect(missing([is("club_id"), { field: "at", op: ">", value: "2026" }])).toBeNull();
    expect(missing([is("club_id")], [], "runs")).toBeNull();
    expect(missing([is("status")], [], "runs")).toBe("matches: status, runs asc");
  });

  it("puts two together that end the same way", () => {
    expect(missing([is("club_id"), is("status")], latest)).toBeNull();
    expect(missing([is("club_id"), is("venue")], latest)).toBe("matches: club_id, venue, at desc");
  });

  it("is what the tests' own database does", async () => {
    await expect(new MemoryDataSource().query("matches", [is("venue")], { orderBy: latest })).rejects.toThrow("requires an index");
  });
});
