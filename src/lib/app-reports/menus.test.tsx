// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BLOCK_DOES } from "~/lib/blocks/words";
import { readBlocks, setBlock } from "~/lib/blocks/store";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import type { ReportDoc } from "~/lib/reports/store";
import { LINE_ADDED, TAP_A_REASON, THANK_YOU, reportNumber } from "~/lib/reports/words";
import { fresh, heard, menu, open, state } from "./__fixtures__/phone";

/** "⋯" of the app's five pages: what should not be here is reported, and whoever made it is blocked. */

const KINDS = ["team", "club", "tournament", "match", "player"] as const;

let ds: MemoryDataSource;
const reports = () => ds.all("reports") as unknown as ReportDoc[];
/** The row for it. */
const REPORT = (kind: string) => (kind === "match" ? "more-flag" : `Report this ${kind}`);
/** Its page, with "⋯" tapped. */
async function more(kind: (typeof KINDS)[number]) {
  if (kind !== "player") return menu(kind);
  const page = await open("player");
  await page.tap("More about this player");
  return page;
}
const who = (kind: (typeof KINDS)[number]) => (kind === "player" ? { id: "it", name: "Asha More", offer: "Block Asha More too" } : { id: "maker", name: "Ravi Sen", offer: "Block whoever made this too" });

beforeEach(() => {
  ds = new MemoryDataSource({
    users: [{ id: "me", full_name: "Mira Das" }, { id: "maker", full_name: "Ravi Sen" }, { id: "it", full_name: "Asha More" }],
    teams: [{ id: "it", name: "Harbour", created_by: "maker" }],
    clubs: [{ id: "it", name: "Harbour", owner_id: "maker" }],
    tournaments: [{ id: "it", name: "Harbour", created_by: "maker" }],
    matches: [{ id: "it", title: "Harbour v Hill", created_by: "maker" }],
  });
  fresh(ds, "me");
  state.player = { user: { id: "it", full_name: "Asha More", username: null, avatar_url: null, is_placeholder: false }, teams: [], records: [] };
});

describe.each(KINDS)("\"⋯\" on the page of a %s", (kind) => {
  it("sends a report with the second tap, then takes a line and blocks whoever made it", async () => {
    const { id, name, offer } = who(kind);
    const page = await more(kind);
    await page.tap(REPORT(kind));
    expect(page.text()).toContain(`Report this ${kind}`);
    expect(page.text()).toContain(TAP_A_REASON);
    expect(reports()).toEqual([]);
    await page.twice("report-rude");
    expect(reports()).toMatchObject([{ kind, target_id: "it", maker_id: id, times: 1, reporters: ["me"], said: [{ why: "rude", text: null }] }]);
    expect(page.text()).toContain(THANK_YOU);
    page.type("report-line", "Their name is a swear word");
    await page.tap("Send");
    expect(page.text()).toContain(LINE_ADDED);
    expect(reports()[0]!.said[0]!.text).toBe("Their name is a swear word");

    await page.tap(offer);
    expect(page.text()).toContain(`Block ${name}?`);
    for (const line of BLOCK_DOES) expect(page.text()).toContain(line);
    expect(await readBlocks(ds, "me")).toEqual([]);
    await page.twice("block");
    expect(await readBlocks(ds, "me")).toEqual([id]);
    expect(heard.toasts).toEqual([`${name} is blocked`]);
    // Done: the sheet is away.
    expect(page.has("sheet")).toBe(false);
  });

  it("takes a report from who is not signed in, once", async () => {
    state.me = null;
    const page = await more(kind);
    await page.tap(REPORT(kind));
    await page.tap("report-not_real");
    expect(reports()).toMatchObject([{ kind, times: 1, reporters: [], said: [{ by: null, why: "not_real" }] }]);
    // Blocking takes an account.
    expect(page.has(who(kind).offer)).toBe(false);
    page.close();
    const later = await more(kind);
    await later.tap(REPORT(kind));
    await later.tap("report-rude");
    expect(later.text()).toContain(THANK_YOU);
    expect(reports()[0]!.times).toBe(1);
  });
});

it("says whom to call about a child, and the number that a moderator sees too", async () => {
  const page = await more("team");
  await page.tap(REPORT("team"));
  await page.tap("report-child");
  for (const words of [THANK_YOU, reportNumber("/teams/it"), "If a child is in danger now, call 112 or 1098."]) expect(page.text()).toContain(words);
  await page.follow("1098");
  expect(heard.went).toEqual(["tel:1098"]);
  // The rest is as after any other.
  expect(page.has("report-line")).toBe(true);
  page.close();
  const other = await more("team");
  await other.tap(REPORT("team"));
  await other.tap("report-sexual");
  expect(other.text()).toContain(THANK_YOU);
  expect(other.text()).not.toMatch(/Report number|1098/);
});

it("says that something did not go, and has it tapped again with what was typed", async () => {
  const page = await more("team");
  await page.tap(REPORT("team"));
  const failing = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const database = vi.spyOn(ds, "getById").mockRejectedValueOnce(new Error("unavailable"));
  await page.tap("report-other");
  expect(page.text()).toMatch(/went wrong|did not work/);
  await page.tap("report-other");
  expect(page.text()).toContain(THANK_YOU);
  page.type("report-line", "They wrote it on purpose");
  database.mockRejectedValueOnce(new Error("unavailable"));
  await page.tap("Send");
  expect(page.text()).toContain("That did not work. Please try again.");
  await page.tap("Send");
  expect(reports()[0]!.said[0]!.text).toBe("They wrote it on purpose");
  failing.mockRestore();
});

it("does not offer to block who is blocked already", async () => {
  await setBlock(ds, "me", "maker", true);
  const page = await more("club");
  await page.tap(REPORT("club"));
  await page.tap("report-rude");
  expect(page.text()).toContain(THANK_YOU);
  expect(page.has("Block whoever made this too")).toBe(false);
});

describe("the page of a player", () => {
  it("blocks them with a question before it, and takes it back in the same place", async () => {
    const page = await more("player");
    await page.tap("Block Asha More");
    for (const line of BLOCK_DOES) expect(page.text()).toContain(line);
    await page.tap("Not now");
    expect(page.has("sheet")).toBe(false);
    await page.tap("More about this player");
    await page.tap("Block Asha More");
    await page.tap("block");
    expect(await readBlocks(ds, "me")).toEqual(["it"]);
    await page.tap("More about this player");
    expect(page.has("Block Asha More")).toBe(false);
    await page.twice("Unblock Asha More");
    expect(await readBlocks(ds, "me")).toEqual([]);
    expect(heard.toasts).toEqual(["Asha More is blocked", "Asha More is no longer blocked"]);
    expect(page.has("sheet")).toBe(false);
  });

  it("has who is not signed in do that first, to block", async () => {
    state.me = null;
    const page = await more("player");
    await page.tap("Block Asha More");
    expect(page.has("block")).toBe(false);
    await page.tap("sign-in-to-block");
    expect(heard.went).toEqual(["/sign-in?known=1"]);
  });

  it("has nothing of it on one's own", async () => {
    state.me = "it";
    const page = await open("player");
    expect(page.has("Share this player")).toBe(true);
    expect(page.has("More about this player")).toBe(false);
  });
});
