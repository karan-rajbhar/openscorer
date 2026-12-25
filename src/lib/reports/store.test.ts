// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { serializableFirestore } from "~/test/serializable-firestore";
import {
  MODERATORS,
  REPORTS,
  addLine,
  addReport,
  closeReport,
  countOpen,
  dropKept,
  forgetInReports,
  keepPictures,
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

  it("counts once more from the same person when it is one that hides a picture", async () => {
    await report({ why: "picture" });
    expect((await report({ why: "child" })).isNew).toBe(true);
    expect(await kept()).toMatchObject({ times: 2, reporters: ["u1"], said: [{ why: "picture" }, { why: "child" }] });
    // They have said the worst of it now.
    for (const why of ["child", "sexual", "rude"] as const) expect((await report({ why })).isNew).toBe(false);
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

  it("keeps the worst of what is said however much else there is", async () => {
    for (let i = 0; i < 40; i += 1) await report({ by: null });
    await report({ by: null, why: "child" });
    expect((await kept()).said.at(-1)).toMatchObject({ why: "child" });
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

describe("pictures that were taken off", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const logo = { field: "logo_url", path: "kept/team-logos/t1/1.png", url: null };
  const googles = { field: "logo_url", path: null, url: "https://lh3.example/a" };
  const remove = vi.fn<(paths: string[]) => Promise<void>>();
  beforeEach(() => remove.mockReset());

  it("are in the report before they go, once, with where, since when and until when", async () => {
    await report({ why: "sexual" });
    Object.assign(ds, { firestore: serializableFirestore(ds) });
    const at = later();
    const [one, two] = await Promise.all([keepPictures(ds, "team_t1", [logo], true, at), keepPictures(ds, "team_t1", [logo], true, at)]);
    expect(two).toEqual(one);
    expect(one).toEqual([{ ...logo, key: expect.any(String), hidden: true, at: at.toISOString() }]);
    expect(await kept()).toMatchObject({ kept: one, kept_until: new Date(+at + 180 * DAY).toISOString(), said: [{ why: "sexual" }] });
    // Another one, later: the first is still the first to go.
    await keepPictures(ds, "team_t1", [googles], false, later());
    expect(await kept()).toMatchObject({ kept: [logo, googles], kept_until: new Date(+at + 180 * DAY).toISOString() });
  });

  it("stay in the report, which is no other one for the same person until another picture is up", async () => {
    await report({ why: "sexual", up: ["one"] });
    await keepPictures(ds, "team_t1", [logo], true, later());
    expect((await report({ why: "sexual" })).isNew).toBe(false);
    expect((await report({ why: "sexual", up: ["two"] })).isNew).toBe(true);
    expect(await kept()).toMatchObject({ times: 2, kept: [logo], kept_until: expect.any(String) });
    await closeReport(ds, "team_t1", "fine", "mod", later(), { fine: ["two"] });
    expect((await report({ why: "sexual", up: ["two"] })).isNew).toBe(false);
    expect((await report({ why: "sexual", up: ["two", "three"] })).isNew).toBe(true);
  });

  it("are never hidden in a report that somebody has closed meanwhile: it opens again", async () => {
    await report({ why: "sexual" });
    await closeReport(ds, "team_t1", "fine", "mod", later());
    await keepPictures(ds, "team_t1", [logo], true, later());
    expect(await kept()).toMatchObject({ open_at: expect.any(String), closed_at: null });
    // Nor one that went only half way before: its file is there with the key it has.
    const [half] = (await kept()).kept!;
    await closeReport(ds, "team_t1", "name", "mod", later());
    const again = later();
    expect(await keepPictures(ds, "team_t1", [logo], true, again)).toEqual([{ ...half, at: again.toISOString() }]);
    expect(await kept()).toMatchObject({ open_at: expect.any(String), kept: [{ key: half!.key, hidden: true }] });
  });

  it("leave a report closed when a moderator takes them off", async () => {
    await report();
    await closeReport(ds, "team_t1", "name", "mod", later());
    await keepPictures(ds, "team_t1", [logo], false, later());
    expect(await kept()).toMatchObject({ open_at: null, closed_at: expect.any(String), kept: [{ hidden: false }] });
  });

  it("are no longer hidden by themselves once somebody has looked, and gone from it when put back", async () => {
    await report({ why: "sexual" });
    const [first] = await keepPictures(ds, "team_t1", [logo], true, later());
    const [second] = await keepPictures(ds, "team_t1", [googles], true, later());
    await closeReport(ds, "team_t1", "fine", "mod", later(), { back: [second!], fine: [googles.url] });
    expect(await kept()).toMatchObject({ kept: [{ key: first!.key, hidden: false }], fine: [googles.url], done: [{ what: "fine", back: true }] });
    expect((await addReport(ds, { kind: "team", id: "t1", name: "X", maker: null, by: "u2", why: "rude" })).fine).toEqual([googles.url]);
    await closeReport(ds, "team_t1", "fine", "mod", later(), { back: [first!] });
    expect(await kept()).toMatchObject({ kept: [], kept_until: null });
  });

  it("are deleted after 180 days, a few at a time, and not a day before", async () => {
    for (let i = 0; i < 8; i += 1) {
      await report({ id: `t${i}` });
      await keepPictures(ds, `team_t${i}`, [{ ...logo, path: `kept/${i}` }], false, new Date(clock));
    }
    // One of them has another since, which has its own time.
    await keepPictures(ds, "team_t0", [googles, { ...logo, path: "kept/later" }], false, new Date(clock + DAY));
    await dropKept(ds, remove, new Date(clock + 179 * DAY));
    expect(remove).not.toHaveBeenCalled();
    const over = new Date(clock + 180 * DAY);
    await dropKept(ds, remove, over);
    expect(remove.mock.calls.length).toBeLessThan(8);
    for (let i = 0; i < 8; i += 1) await dropKept(ds, remove, over);
    expect(remove.mock.calls.flat(2).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `${i}`));
    expect(await kept("team_t0")).toMatchObject({ kept: [googles, { path: "kept/later" }], times: 1 });
    expect(await kept("team_t1")).toMatchObject({ kept: [], kept_until: null, times: 1 });
  });

  it("stay in the report while the file could not be deleted", async () => {
    await report();
    const at = later();
    await keepPictures(ds, "team_t1", [logo], false, at);
    remove.mockRejectedValueOnce(new Error("unavailable"));
    await expect(dropKept(ds, remove, new Date(+at + 181 * DAY))).rejects.toThrow("unavailable");
    expect((await kept()).kept).toHaveLength(1);
  });

  it("are not written down any more once the account is being deleted, which takes its pictures along", async () => {
    const player = { kind: "player", id: "gone", why: "sexual" } as const;
    await report(player);
    await forgetInReports(ds, "gone", ["gone"]);
    expect(await keepPictures(ds, "player_gone", [logo], true, later())).toEqual([]);
    expect(ds.all(REPORTS)).toEqual([]);
    // One was kept from before: that is all there is still.
    await report(player);
    await keepPictures(ds, "player_gone", [logo], true, later());
    await forgetInReports(ds, "gone", ["gone"]);
    const before = ds.all(REPORTS);
    expect(await keepPictures(ds, "player_gone", [googles], true, later())).toEqual([]);
    expect(ds.all(REPORTS)).toEqual(before);
  });

  it("outlive the account they were on, with nothing beside them", async () => {
    await report({ kind: "player", id: "gone", name: "Edvin Norling", maker: "gone", why: "sexual" });
    const at = later();
    await keepPictures(ds, "player_gone", [logo], true, at);
    for (let again = 0; again < 2; again++) await forgetInReports(ds, "gone", ["gone"]);
    expect(ds.all(REPORTS)).toEqual([
      { id: "player_gone", kind: "player", target_id: "gone", kept: [expect.objectContaining(logo)], kept_until: new Date(+at + 180 * DAY).toISOString() },
    ]);
    // It is no report any more.
    expect(await readReports(ds)).toEqual({ open: [], closed: [] });
    expect(await countOpen(ds)).toBe(0);
    await dropKept(ds, remove, new Date(+at + 181 * DAY));
    expect(remove.mock.calls).toEqual([[["team-logos/t1/1.png"]]]);
    expect(ds.all(REPORTS)).toEqual([]);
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
