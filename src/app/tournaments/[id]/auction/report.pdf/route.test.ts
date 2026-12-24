// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuctionData } from "~/lib/auction/types";
import { MemoryDataSource, type DataSource, type Doc } from "~/lib/firebase/datasource";
import { playedAuction } from "~/test/played-auction";

const [CUP, OTHER] = ["850e8400-e29b-41d4-a716-446655440001", "850e8400-e29b-41d4-a716-446655440003"];

/** Between the request and the database is the real thing. */
const asked = vi.hoisted(() => ({ headers: new Headers(), ds: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => asked.headers, cookies: async () => ({ get: () => undefined }) }));
vi.mock("~/lib/firebase/admin", () => ({ getAdminAuth: () => ({}), getAdminFirestore: () => ({}) }));
vi.mock("~/lib/firebase/datasource-admin", () => ({ AdminDataSource: function () { return asked.ds; } }));
const drawn = vi.hoisted(() => vi.fn());
vi.mock("~/lib/pdf/auction-report", async (importOriginal) => {
  const { auctionReportPdf } = await importOriginal<typeof import("~/lib/pdf/auction-report")>();
  return { auctionReportPdf: (...given: Parameters<typeof auctionReportPdf>) => (drawn(...given), auctionReportPdf(...given)) };
});

import type { AuctionReportOptions } from "~/lib/pdf/auction-report";
import { GET } from "./route";

/** The seed with this auction of the first tournament. */
function database({ auction, pool, results }: Partial<AuctionData> = playedAuction()): DataSource {
  const tables = JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
  const own = (doc: object | null | undefined) => (doc ? [{ ...doc, id: CUP }] : []);
  const ds = new MemoryDataSource({ ...tables, auctions: own(auction), auction_pool: own(pool), auction_results: own(results), auction_live: [] });
  asked.ds = ds;
  return ds;
}

const get = (id = CUP, query = "") => {
  asked.headers = new Headers({ "x-forwarded-host": "openscorer.in", "x-forwarded-proto": "https" });
  return GET(new Request(`http://10.0.0.1:8080/tournaments/x/auction/report.pdf${query}`, { headers: asked.headers }), { params: Promise.resolve({ id }) });
};
const options = () => drawn.mock.lastCall![1] as AuctionReportOptions;

beforeEach(() => {
  drawn.mockReset();
  database();
});

describe("GET /tournaments/[id]/auction/report.pdf", () => {
  it("sends the results as a file that opens in place, under the tournament's name of today, and never from a cache", async () => {
    const res = await get();
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="East Coast Cricket Championship 2024 auction results, \d{1,2} \w{3} \d{4}\.pdf"; filename\*=UTF-8''East%20Coast%20/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(options()).toMatchObject({ url: `https://openscorer.in/tournaments/${CUP}/auction`, club: "Metropolitan Cricket Club", zone: "Asia/Kolkata", logos: [null, null] });
  });

  it("says its times in the zone of the reader's phone", async () => {
    await get(CUP, "?tz=America/New_York");
    expect(options().zone).toBe("America/New_York");
  });

  it("says in one line that there is no such tournament", async () => {
    for (const id of ["nope", "a/b", "850e8400-e29b-41d4-a716-446655449999"]) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(await res.text()).toBe("There is no such tournament.");
    }
  });

  it("says so while nobody is in a team, and where there is no auction", async () => {
    const none = await get(OTHER);
    const { auction, pool, results } = playedAuction();
    database({ auction, pool, results: { ...results!, sales: [] } });
    for (const res of [none, await get()]) {
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("This tournament has no auction results yet.");
    }
    expect(drawn).not.toHaveBeenCalled();
  });

  it.each(["tournaments", "auctions", "auction_pool", "auction_results", "auction_live"])("makes no file without everyone in it when %s could not be read", async (table) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ds = database();
    const answer = <T,>(from: string, read: () => Promise<T>) => (from === table ? Promise.reject(new Error("did not answer")) : read());
    asked.ds = {
      kind: "memory",
      getById: (from, id) => answer(from, () => ds.getById(from, id)),
      getByIds: (from, ids) => answer(from, () => ds.getByIds(from, ids)),
      query: (from, ...rest) => answer(from, () => ds.query(from, ...rest)),
    } satisfies Partial<DataSource>;
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("The report could not be made. Try again in a moment.");
    expect(drawn).not.toHaveBeenCalled();
  });
});
