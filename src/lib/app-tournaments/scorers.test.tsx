// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDataSource } from "~/lib/firebase/datasource";
import { derivedFieldsDataSource } from "~/lib/firebase/derived-fields";
import { fresh, heard, menu, network } from "../app-reports/__fixtures__/phone";

/** "Scorers" in the app's menu of a tournament, over the server's own actions. */

const NEW = "new@mail.example";
const MEANS = "They can score every match of this tournament. They cannot change teams, times or the tournament.";

let ds: MemoryDataSource;
const listed = async () => (await ds.getById("tournaments", "it"))!.scorer_ids ?? [];
const scorers = async () => (await ds.getById("matches", "m1"))!.match_admins;
/** The sheet with "Scorers" tapped. */
async function sheet() {
  const page = await menu("tournament", true);
  await page.tap("Scorers");
  /** The words, and the quarter of a second until they are looked for. */
  const find = async (words: string) => {
    page.type("search", words);
    await new Promise((r) => setTimeout(r, 270));
    await page.tap("search");
  };
  return { ...page, find };
}

beforeEach(async () => {
  ds = new MemoryDataSource({
    tournaments: [{ id: "it", name: "Kettle Cup", created_by: "me" }],
    matches: [
      { id: "m1", tournament_id: "it", status: "scheduled", created_by: "me", match_admins: ["me"] },
      { id: "m0", tournament_id: "it", status: "completed", created_by: "me", match_admins: ["me"] },
    ],
  });
  await derivedFieldsDataSource(ds).insert("users", [["me", "Mira Das"], ["noor", "Noor Haq"], ["asha", "Asha More"]].map(([id, full_name]) => ({ id: id!, full_name, username: id })));
  fresh(ds, "me");
});

describe("the scorers of a tournament, in the app", () => {
  it("are for its organisers to say, beside its sponsors", async () => {
    const page = await menu("tournament", true);
    const taps = page.taps();
    expect(taps.indexOf("Scorers")).toBe(taps.indexOf("Sponsors") - 1);
    page.close();
    expect((await menu("tournament")).has("Scorers")).toBe(false);
  });

  it("are found by name, and score every match that is not over", async () => {
    const page = await sheet();
    expect(page.text()).toContain(MEANS);
    expect(page.text()).toContain("Nobody yet, besides the organisers.");
    await page.find("noor");
    // Nothing is in the way of what was found.
    expect(page.text()).not.toContain(MEANS);
    await page.twice("add-scorer-Noor Haq");
    expect(heard.toasts).toEqual(["Noor Haq can score every match now"]);
    expect([await listed(), await scorers()]).toEqual([["noor"], ["me", "noor"]]);
    expect((await ds.getById("matches", "m0"))!.match_admins).toEqual(["me"]);
    expect(page.text()).toMatch(/They can score every match.*Noor Haq/);

    await page.find("noor");
    expect(page.text()).toContain("Scores this tournament already");
    expect(page.taps()).not.toContain("add-scorer-Noor Haq");
  });

  it("are taken off it again after a question", async () => {
    await ds.update("tournaments", "it", { scorer_ids: ["noor", "asha"] });
    await ds.update("matches", "m1", { match_admins: ["me", "noor", "asha"] });
    const page = await sheet();
    await page.tap("Remove Noor Haq");
    expect(page.text()).toContain("Remove Noor Haq?");
    await page.tap("keep-scorer");
    expect(await listed()).toEqual(["noor", "asha"]);
    await page.tap("Remove Noor Haq");
    await page.twice("remove-scorer");
    expect(heard.toasts).toEqual(["Noor Haq no longer scores this tournament"]);
    expect([await listed(), await scorers()]).toEqual([["asha"], ["me", "asha"]]);
    expect(page.has("Remove Noor Haq")).toBe(false);
  });

  it("may be somebody new: a message to send, again or taken back", async () => {
    const page = await sheet();
    page.type("search", NEW);
    await page.tap("invite-scorer");
    const message = expect.stringMatching(new RegExp(`^Mira Das asks you to score Harbour on OpenScorer\nOpen .*/tournaments/it\\?invite=${NEW} `));
    expect(heard.shared).toEqual([message]);
    expect(heard.toasts).toEqual([`${NEW} can score every match once they have signed in`]);
    await vi.waitFor(() => expect(page.text()).toContain("Invited, not here yet"));
    await page.tap("invited");
    await page.tap("send-again");
    expect(heard.shared).toEqual([message, message]);
    await page.tap("take-back");
    expect(ds.all("invitations")).toMatchObject([{ status: "revoked", scorer_tournament_ids: [] }]);
    expect(page.has("invited")).toBe(false);
  });

  it("keeps what was typed, and says so, when it did not go", async () => {
    const page = await sheet();
    await page.find("noor");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const database = vi.spyOn(ds, "getById").mockRejectedValue(new Error("14 UNAVAILABLE: no answer"));
    await page.tap("add-scorer-Noor Haq");
    await vi.waitFor(() => expect(heard.toasts).toHaveLength(1), 3000);
    database.mockRestore();
    expect(heard.toasts).toEqual(["The database did not answer. Please try again in a moment."]);
    expect(page.has("add-scorer-Noor Haq")).toBe(true);
    await page.tap("add-scorer-Noor Haq");
    expect(await scorers()).toEqual(["me", "noor"]);
  });

  it("stay as they are without a connection, and what was typed is kept", async () => {
    await ds.update("tournaments", "it", { scorer_ids: ["asha"] });
    const page = await sheet();
    await page.find("noor");
    await network(false);
    expect(page.text()).toContain("No signal: this can be changed once it is back.");
    expect(page.text()).toContain("Asha More");
    expect(page.taps()).not.toContain("Remove Asha More");
    await network(true);
    expect(page.has("add-scorer-Noor Haq")).toBe(true);
  });
});
