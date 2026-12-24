// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import {
  MODERATORS,
  REPORTS,
  addLine,
  addReport,
  closeReport,
  countOpen,
  forgetInReports,
  readReports,
  type NewReport,
  type ReportDoc,
} from "./store";

let ds: MemoryDataSource;
let clock: number;

/** A minute later each time, so "after" is after. */
const later = () => new Date((clock += 60_000));

const report = (more: Partial<NewReport> = {}) =>
  addReport(
    ds,
    { kind: "team", id: "t1", name: "Harbour XI", maker: "maker", by: "u1", why: "rude", ...more },
    later(),
  );
const kept = async (id = "team_t1") => (await ds.getById(REPORTS, id)) as unknown as ReportDoc;

beforeEach(() => {
  ds = new MemoryDataSource({});
  clock = Date.parse("2026-12-24T09:00:00Z");
});

describe("a report", () => {
  it("keeps what it is, its name then, who made it, why, who said so and when", async () => {
    expect((await report()).isNew).toBe(true);
    expect(await kept()).toMatchObject({
      kind: "team",
      target_id: "t1",
      name: "Harbour XI",
      maker_id: "maker",
      reporters: ["u1"],
      times: 1,
      said: [{ by: "u1", why: "rude", text: null, at: "2026-12-24T09:01:00.000Z" }],
      open_at: "2026-12-24T09:01:00.000Z",
      closed_at: null,
      done: [],
    });
  });

  it("is one, however often the same person sends it", async () => {
    const first = await report();
    const again = await report({ why: "other" });
    expect(again).toMatchObject({ isNew: false, key: first.key });
    expect(await kept()).toMatchObject({ times: 1, said: [{ why: "rude" }] });
    expect((await report({ by: "u2", why: "picture" })).isNew).toBe(true);
    expect(await kept()).toMatchObject({ times: 2, reporters: ["u1", "u2"], said: [{ why: "rude" }, { why: "picture" }] });
  });

  it("takes one line of text, once, from whoever sent it", async () => {
    const { key } = await report();
    expect(await addLine(ds, "team_t1", "somebody else's", "Not theirs")).toBe(false);
    expect(await addLine(ds, "team_t1", key!, "The name says it")).toBe(true);
    expect(await addLine(ds, "team_t1", key!, "And again")).toBe(false);
    expect((await kept()).said).toMatchObject([{ text: "The name says it" }]);
    // Nothing more to add to it.
    expect((await report()).key).toBeNull();
    expect(await addLine(ds, "team_gone", key!, "x")).toBe(false);
  });

  it("counts those who are not signed in, and keeps nothing that says who they are", async () => {
    await report({ by: null });
    await report({ by: null });
    const doc = await kept();
    expect(doc).toMatchObject({ times: 2, reporters: [] });
    expect(doc.said.map((s) => s.by)).toEqual([null, null]);
  });

  it("lets no flood of people without an account push out what the others said", async () => {
    await report();
    for (let i = 0; i < 40; i += 1) await report({ by: null });
    const { times, said } = await kept();
    expect(times).toBe(41);
    expect(said.length).toBeLessThan(25);
    expect(said[0]).toMatchObject({ by: "u1" });
    for (let i = 0; i < 120; i += 1) await report({ by: `p${i}` });
    const full = await kept();
    expect(full.times).toBe(161);
    expect(full.reporters).toHaveLength(121);
    expect(full.said.length).toBeLessThan(130);
    // One whose words are no longer kept has still reported it.
    expect((await report({ by: "u1" })).isNew).toBe(false);
  });
});

describe("a report that somebody has dealt with", () => {
  it("is not opened again by the same person, but by the next one", async () => {
    await report();
    await closeReport(ds, "team_t1", "fine", "mod", later());
    expect(await kept()).toMatchObject({ open_at: null, done: [{ what: "fine", by: "mod" }] });
    expect((await report()).isNew).toBe(false);
    expect((await kept()).open_at).toBeNull();
    expect((await report({ by: "u2" })).isNew).toBe(true);
    expect(await kept()).toMatchObject({ closed_at: null, times: 2 });
  });

  it("is news again once something was taken off: they may have put up another", async () => {
    await report();
    await closeReport(ds, "team_t1", "picture", "mod", later());
    expect((await report({ name: "Harbour Two" })).isNew).toBe(true);
    expect(await kept()).toMatchObject({ name: "Harbour Two", times: 2, reporters: ["u1"], closed_at: null });
    expect((await report()).isNew).toBe(false);
  });

  it("keeps all that was done, by whom and when", async () => {
    await report();
    await closeReport(ds, "team_t1", "picture", "mod", later());
    await closeReport(ds, "team_t1", "account", "mod2", later());
    expect((await kept()).done).toEqual([
      { what: "picture", by: "mod", at: "2026-12-24T09:02:00.000Z" },
      { what: "account", by: "mod2", at: "2026-12-24T09:03:00.000Z" },
    ]);
  });
});

describe("reading them", () => {
  it("gives the open ones first, the newest on top, and the rest after", async () => {
    await report({ id: "a" });
    await report({ id: "b" });
    await report({ id: "c" });
    await report({ id: "d" });
    await closeReport(ds, "team_a", "fine", "mod", later());
    await closeReport(ds, "team_c", "fine", "mod", later());
    await report({ id: "b", by: "u2" });
    const { open, closed } = await readReports(ds);
    expect(open.map((r) => r.target_id)).toEqual(["b", "d"]);
    expect(closed.map((r) => r.target_id)).toEqual(["c", "a"]);
    expect(await countOpen(ds)).toBe(2);
  });

  it("has none when there are none", async () => {
    expect(await readReports(ds)).toEqual({ open: [], closed: [] });
    expect(await countOpen(ds)).toBe(0);
  });
});

describe("somebody who deleted their account", () => {
  it("is named in no report, and what they reported stays for whoever looks into it", async () => {
    ds = new MemoryDataSource({ [MODERATORS]: [{ id: "gone" }, { id: "mod" }] });
    await report({ kind: "player", id: "gone", name: "Edvin Norling", maker: "gone" });
    // Added by name once, and then found to be them.
    await report({ kind: "player", id: "guest", name: "E. Norling", maker: "guest" });
    await report({ kind: "player", id: "other", name: "Noor Dale", maker: "other" });
    const { key } = await report({ by: "gone", why: "about_me" });
    await addLine(ds, "team_t1", key!, "I am Edvin Norling");
    const other = await report({ by: "u2", why: "rude" });
    await addLine(ds, "team_t1", other.key!, "A swear word");

    for (let again = 0; again < 2; again++) await forgetInReports(ds, "gone", ["gone", "guest"]);
    expect(ds.all(REPORTS).map((r) => r.id).sort()).toEqual(["player_other", "team_t1"]);
    expect(await kept()).toMatchObject({
      name: "Harbour XI",
      times: 2,
      reporters: ["u2"],
      said: [
        { by: null, why: "about_me", text: null },
        { by: "u2", why: "rude", text: "A swear word" },
      ],
    });
    expect(JSON.stringify(ds.all(REPORTS))).not.toMatch(/gone|Norling/);
    // Nor do they count among who reads them.
    expect(ds.all(MODERATORS).map((m) => m.id)).toEqual(["mod"]);
  });
});
