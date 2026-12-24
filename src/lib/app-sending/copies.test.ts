// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

// In a variable, or the phone's types would come along and change the site's.
const STORE = "../../../mobile/src/bridge/device-store";

/** SQLite as the phone has it: calls run side by side, each as long as it takes. */
const phone = vi.hoisted(() => ({
  rows: new Map<string, { saved_at: number; json: string }>(),
  /** How long the next writes take, in ms. */
  takes: [] as number[],
}));
vi.mock("../../../mobile/node_modules/expo-sqlite", () => ({
  openDatabaseAsync: async () => ({
    execAsync: async () => undefined,
    runAsync: async (sql: string, [kind, match, saved_at, json]: [string, string, number, string]) => {
      await new Promise((done) => setTimeout(done, phone.takes.shift() ?? 0));
      if (sql.startsWith("DELETE")) phone.rows.delete(`${kind} ${match}`);
      else phone.rows.set(`${kind} ${match}`, { saved_at, json });
      return { changes: 1 };
    },
    getFirstAsync: async (_sql: string, [kind, match]: [string, string]) => phone.rows.get(`${kind} ${match}`) ?? null,
  }),
}));
vi.mock("~/lib/report-error", () => ({ reportClientError: () => undefined }));

const store = (await import(STORE)) as typeof import("~/lib/device-store");

beforeEach(() => {
  phone.rows.clear();
  phone.takes = [];
});

it("keeps the newer of two copies saved right after one another, also when the older one takes longer", async () => {
  phone.takes = [30, 1];
  void store.putCopy("match", "M", { runs: 4 });
  void store.putCopy("match", "M", { runs: 5 });
  // Read at once, as the page under the one just closed does.
  expect(await store.getCopy("match", "M")).toEqual({ runs: 5 });
  await new Promise((done) => setTimeout(done, 50));
  expect(await store.getCopy("match", "M")).toEqual({ runs: 5 });
});

it("does not bring back a copy taken away while it was being saved", async () => {
  phone.takes = [30, 1];
  void store.putCopy("confirmed", "M", { runs: 4 });
  await store.deleteCopy("confirmed", "M");
  await new Promise((done) => setTimeout(done, 50));
  expect(await store.getCopy("confirmed", "M")).toBeNull();
});

it("lets no other match, and no other kind of copy, wait", async () => {
  phone.takes = [1000, 1, 1];
  void store.putCopy("match", "M", { runs: 4 });
  await store.putCopy("undo", "M", { balls: 1 });
  await store.putCopy("match", "N", { runs: 7 });
  expect(await store.getCopy("match", "N")).toEqual({ runs: 7 });
});
