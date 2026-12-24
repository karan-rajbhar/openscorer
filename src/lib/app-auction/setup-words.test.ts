import { describe, expect, it } from "vitest";
import { defaultRules } from "~/lib/auction/rules";
import type { AuctionTeam, PoolPlayer } from "~/lib/auction/types";
import { PARTS } from "../../../mobile/src/auction/links";
import { PART_TITLE, partNote } from "../../../mobile/src/auction/setup/words";

const teams = ["Ash Rooks", "Bay Crows"].map((name, i) => ({ id: `t${i}`, name, owners: [] }) as unknown as AuctionTeam);
const auction = { rules: defaultRules(), teams, registration_open: false };
const pool = { players: [{ id: "p1", name: "Ola Reed" } as PoolPlayer] };

describe("the parts of an auction's set-up", () => {
  it("each say what there is of them", () => {
    expect(partNote("teams", auction, pool)).toBe("2 teams");
    expect(partNote("players", auction, pool)).toContain("1 player:");
    expect(partNote("players", auction, null)).toContain("None yet");
    expect(partNote("categories", auction, pool)).toContain("None.");
    const categories = [{ id: "c1", name: "Captains" }, { id: "c2", name: "Under 19" }] as typeof auction.rules.categories;
    expect(partNote("categories", { ...auction, rules: { ...auction.rules, categories } }, pool)).toBe("Captains, Under 19");
    expect(partNote("registration", { ...auction, registration_open: true }, pool)).toContain("Open");
  });

  it("have a name each, and never speak of the website", () => {
    for (const part of PARTS) expect(PART_TITLE[part] + partNote(part, auction, pool)).not.toMatch(/website|site/i);
  });
});
