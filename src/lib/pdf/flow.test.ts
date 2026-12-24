// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { place, type Item, type Section, type Strip } from "./flow";
import type { Block, Box } from "./paper";

vi.mock("server-only", () => ({}));

const TOP = { first: 28, later: 52 };
const BOTTOM = 813.89;

const named = new Map<Box, string>();
/** A block of a height, by its name. */
function of(name: string, h: number): Block {
  const box: Box = { h, base: 0, draw: () => undefined };
  named.set(box, name);
  return () => box;
}
const table = (name: string, rows: number, h: number): Strip => ({ head: of(`${name}:`, 20), rows: Array.from({ length: rows }, (_, i) => of(`${name}${i + 1}`, h)) });
const put = (...sections: (Section | Item[])[]) => place(sections.map((s) => (Array.isArray(s) ? { items: s } : s))).map((p) => ({ ...p, name: named.get(p.box)! }));
const page = (all: ReturnType<typeof put>, n: number) => all.filter((p) => p.page === n).map((p) => p.name);

describe("blocks on pages", () => {
  it("come under each other, sections further apart", () => {
    expect(put([of("a", 100), of("b", 50)], [of("c", 10)]).map((p) => p.y)).toEqual([TOP.first, TOP.first + 107, TOP.first + 169]);
  });

  it("start a page when they do not fit, without a gap at its top", () => {
    const all = put([of("a", 700)], [of("b", 90)]);
    expect(all.map((p) => [p.page, p.y])).toEqual([[1, TOP.first], [2, TOP.later]]);
  });

  it("are whole: a table goes to the next page and takes its title along", () => {
    const all = put([of("a", 500)], [of("title", 30), table("t", 10, 30)]);
    expect(page(all, 1)).toEqual(["a"]);
    expect(page(all, 2)).toHaveLength(12);
  });

  it("go on over the pages when they are a long list: the head again, no row in two, the last two together", () => {
    const all = put([of("a", 300)], [table("t", 40, 30)]);
    expect(page(all, 1).slice(0, 3)).toEqual(["a", "t:", "t1"]);
    expect(page(all, 2)[0]).toBe("t:");
    expect(all.filter((p) => p.name !== "t:").map((p) => p.name)).toEqual(["a", ...Array.from({ length: 40 }, (_, i) => `t${i + 1}`)]);
    for (const p of all) expect(p.y + p.box.h).toBeLessThanOrEqual(BOTTOM);
    // 25 rows are what the first page has room for, and one alone would be left.
    const ends = put([table("e", 26, 30)]);
    expect(page(ends, 2)).toEqual(["e:", "e25", "e26"]);
  });

  it("do not begin a list with less than three rows under its head", () => {
    expect(page(put([of("a", 680)], [table("t", 40, 30)]), 1)).toEqual(["a"]);
  });

  it("fill the foot of a page with a later section that may stand there", () => {
    const all = put([of("a", 500)], [table("t", 12, 30)], { items: [of("too high", 400)], fills: "any page" }, { items: [of("filler", 100)], fills: "any page" }, [of("last", 10)]);
    expect(page(all, 1)).toEqual(["a", "filler"]);
    expect(page(all, 2).slice(0, 2)).toEqual(["t:", "t1"]);
    expect(page(all, 2).at(-1)).toBe("t12");
  });

  it("sign the first page or the last, and none between", () => {
    const signed = (first: number) => put([of("a", first)], [of("b", 600)], [of("c", 600)], { items: [of("sign", 100)], fills: "first page" }).find((p) => p.name === "sign")!.page;
    expect(signed(500)).toBe(1);
    expect(signed(720)).toBe(3);
  });

  it("leave out what is only there to fill room when it would cost a page", () => {
    const filled = (h: number) => put([of("a", h)], [of("b", h)], { items: [of("spare", 150)], fills: "any page", spare: true }).map((p) => `${p.page} ${p.name}`);
    expect(filled(600)).toEqual(["1 a", "1 spare", "2 b"]);
    expect(filled(700)).toEqual(["1 a", "2 b"]);
  });

  it("let a section begin with its first table when nothing else fills the page", () => {
    const all = put([of("a", 400)], [of("title", 30), table("bat", 10, 20), table("bowl", 10, 20)]);
    expect(page(all, 1)).toContain("bat10");
    expect(page(all, 2).slice(0, 2)).toEqual(["bowl:", "bowl1"]);
  });

  it("say whose they are where a section goes on, and only there", () => {
    const continued = of("continued", 12);
    const all = put([of("a", 400)], { items: [of("title", 30), table("bat", 10, 20), table("bowl", 10, 20)], continued });
    expect(page(all, 1)).not.toContain("continued");
    expect(all.find((p) => p.name === "continued")).toMatchObject({ page: 2, y: TOP.later });
    expect(all.find((p) => p.name === "bowl:")).toMatchObject({ page: 2, y: TOP.later + 12 + 7 });
    // It begins on the second page: nothing goes on there.
    expect(put([of("a", 700)], { items: [table("t", 5, 30)], continued }).map((p) => p.name)).not.toContain("continued");
  });

  it("go over the page in the middle of a table rather than leave nearly half of it empty", () => {
    const all = put([of("a", 380)], [table("t", 16, 30)]);
    expect(page(all, 1).at(-1)).toMatch(/^t\d/);
    expect(page(all, 2)[0]).toBe("t:");
    expect(page(put([of("a", 500)], [table("t", 16, 30)]), 1)).toEqual(["a"]);
  });

  it("run in columns, down one and then the next, as low as they can be", () => {
    const list = { ...table("t", 7, 30), across: 2 };
    const all = put([list], [of("under", 10)]);
    expect(all.map((p) => p.name)).toEqual(["t:", "t1", "t2", "t3", "t4", "t:", "t5", "t6", "t7", "under"]);
    const [one, other] = all.filter((p) => p.name === "t:");
    expect([other!.x - one!.x, other!.y]).toEqual([(539.28 - 14) / 2 + 14, TOP.first]);
    expect(all.at(-1)!.y).toBe(TOP.first + 20 + 4 * 30 + 12);
    // Rows of different heights: no column is left much longer than the other.
    const uneven = put([{ rows: [of("a", 90), of("b", 30), of("c", 30), of("d", 30)], across: 2 }]);
    expect(uneven.map((p) => [p.name, p.y])).toEqual([["a", 28], ["b", 28], ["c", 58], ["d", 88]]);
  });

  it("have what only their first head says there and nowhere else: how many there are", () => {
    const all = put([of("a", 300)], [{ ...table("t", 60, 30), again: of("t again:", 20), across: 2 }]);
    expect(all.filter((p) => p.name.endsWith(":")).map((p) => `${p.page} ${p.name}`)).toEqual(["1 t:", "1 t again:", "2 t again:", "2 t again:"]);
  });

  it("begin right under the head that stands over them, whichever it is", () => {
    const all = put([{ ...table("t", 60, 30), again: of("t again:", 32) }]);
    const under = (head: string, row: string) => all.find((p) => p.name === row)!.y - all.find((p) => p.name === head)!.y;
    expect(under("t:", "t1")).toBe(20);
    expect(under("t again:", page(all, 2)[1]!)).toBe(32);
    // Beside each other they begin on one line.
    const columns = put([{ ...table("c", 4, 30), again: of("c again:", 32), across: 2 }]);
    expect(columns.filter((p) => p.name === "c1" || p.name === "c3").map((p) => p.y - TOP.first)).toEqual([32, 32]);
  });

  it("run in columns on every page for itself: whoever reads goes on on the next one", () => {
    const all = put([of("a", 300)], [{ ...table("t", 60, 30), across: 2 }]);
    // 15 in a column under the rest of the first page.
    expect(page(all, 1)).toEqual(["a", "t:", ...Array.from({ length: 15 }, (_, i) => `t${i + 1}`), "t:", ...Array.from({ length: 15 }, (_, i) => `t${i + 16}`)]);
    expect(page(all, 2).slice(0, 2)).toEqual(["t:", "t31"]);
    expect(page(all, 2).filter((n) => n === "t:")).toHaveLength(2);
    for (const p of all) expect(p.y + p.box.h).toBeLessThanOrEqual(BOTTOM);
  });

  it("stand side by side, and each column goes on for itself when no page holds them", () => {
    const beside = put([{ columns: [[table("l", 5, 30)], [of("r", 40), table("s", 3, 30)]], shares: [3, 2] }], [of("under", 10)]);
    const left = beside.find((p) => p.name === "l1")!;
    const right = beside.find((p) => p.name === "r")!;
    expect(right.x).toBeGreaterThan(left.x + 300);
    expect(right.y).toBe(TOP.first);
    expect(beside.at(-1)!.y).toBe(TOP.first + 170 + 12);
    const long = put([{ columns: [[table("l", 30, 40)], [table("s", 3, 30)]], shares: [1, 1] }], [of("under", 10)]);
    expect(page(long, 2)[0]).toBe("l:");
    expect(long.at(-1)!.page).toBe(2);
    expect(long.at(-1)!.y).toBeGreaterThan(long.find((p) => p.name === "l30")!.y);
  });
});
