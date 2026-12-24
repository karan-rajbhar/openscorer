// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDataSource, type DataSource, type Doc } from "~/lib/firebase/datasource";

const CLUB = "650e8400-e29b-41d4-a716-446655440001";
const [MEMBER, STRANGER] = ["550e8400-e29b-41d4-a716-446655440004", "stranger"];

/** Between the request and the database is the real thing: who asks is read from its headers. */
const asked = vi.hoisted(() => ({ headers: new Headers(), cookie: undefined as string | undefined, ds: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => asked.headers, cookies: async () => ({ get: () => (asked.cookie ? { value: asked.cookie } : undefined) }) }));
vi.mock("~/lib/firebase/admin", () => ({ getAdminAuth: () => ({}), getAdminFirestore: () => ({}) }));
vi.mock("~/lib/firebase/datasource-admin", () => ({ AdminDataSource: function () { return asked.ds; } }));
vi.mock("~/lib/firebase/session", () => ({
  sessionCookieValue: (get: (name: string) => string | undefined) => get("__session"),
  getUserFromSessionCookie: async (cookie?: string) => (cookie ? { id: cookie } : null),
  getUserFromIdToken: async (token: string) => ({ id: token.split(".")[1]! }),
}));
const drawn = vi.hoisted(() => vi.fn());
vi.mock("~/lib/pdf/club-report", async (importOriginal) => {
  const { clubReportPdf } = await importOriginal<typeof import("~/lib/pdf/club-report")>();
  return { clubReportPdf: (...given: Parameters<typeof clubReportPdf>) => (drawn(...given), clubReportPdf(...given)) };
});

import type { ClubReportOptions } from "~/lib/pdf/club-report";
import { GET as csv } from "../stats.csv/route";
import { GET } from "./route";

const seed = () => JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;
function database(change: (tables: Record<string, Doc[]>) => void = () => undefined): DataSource {
  const tables = seed();
  change(tables);
  const ds = new MemoryDataSource(tables);
  asked.ds = ds;
  return ds;
}
/** The same, but for what `fails` says. */
function databaseBut(fails: (table: string, id?: string) => boolean): void {
  const ds = database();
  const answer = <T,>(read: () => Promise<T>, table: string, id?: string) => (fails(table, id) ? Promise.reject(new Error("did not answer")) : read());
  asked.ds = {
    kind: "memory",
    getById: (from, id) => answer(() => ds.getById(from, id), from, id),
    getByIds: (from, ids) => answer(() => ds.getByIds(from, ids), from),
    query: (from, ...rest) => answer(() => ds.query(from, ...rest), from),
  } satisfies Partial<DataSource>;
}
const isPrivate = (tables: Record<string, Doc[]>) => {
  for (const club of tables.clubs!) club.is_public = false;
};

/** `by`: who asks, with the app's token or the site's cookie. */
const get = (id = CLUB, query = "", by: { token?: string; cookie?: string } = {}, route = GET) => {
  asked.headers = new Headers({ "x-forwarded-host": "openscorer.in", "x-forwarded-proto": "https", ...(by.token && { authorization: `Bearer app.${by.token}.signed` }) });
  asked.cookie = by.cookie;
  return route(new Request(`http://10.0.0.1:8080/clubs/x/stats-report.pdf${query}`, { headers: asked.headers }), { params: Promise.resolve({ id }) });
};
const options = () => drawn.mock.lastCall![1] as ClubReportOptions;

beforeEach(() => {
  drawn.mockReset();
  database();
});

describe("GET /clubs/[id]/stats-report.pdf", () => {
  it("sends the statistics as a file that opens in place, under a name to find it by, and never from a cache", async () => {
    const res = await get();
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="Metropolitan Cricket Club statistics, \d{1,2} \w{3} \d{4}\.pdf"; filename\*=UTF-8''Metropolitan%20Cricket%20Club%20statistics%2C%20/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(options().url).toBe(`https://openscorer.in/clubs/${CLUB}`);
  });

  it("draws one leaderboard when asked for it, in the zone of the reader's phone", async () => {
    const res = await get(CLUB, "?tab=bowling&tz=America/New_York");
    expect(res.headers.get("content-disposition")).toContain(`filename="Metropolitan Cricket Club bowling, `);
    expect(options()).toMatchObject({ tab: "bowling", zone: "America/New_York" });
    await get(CLUB, "?tab=nonsense");
    expect(options()).toMatchObject({ tab: null, zone: "Asia/Kolkata" });
  });

  it("is there for the members of a club that is not public, on the site and in the app, and for nobody else", async () => {
    database(isPrivate);
    expect((await get(CLUB, "", { token: MEMBER })).status).toBe(200);
    expect((await get(CLUB, "", { cookie: MEMBER })).status).toBe(200);
    // A token speaks for itself: whoever the cookie knows does not help it.
    for (const by of [{}, { token: STRANGER }, { cookie: STRANGER }, { token: STRANGER, cookie: MEMBER }]) {
      expect((await get(CLUB, "", by)).status, JSON.stringify(by)).toBe(404);
    }
  });

  it("says in one line that there is none, and alike for a club that is not public", async () => {
    // Firestore throws at a slash in an id.
    databaseBut((_, id) => id?.includes("/") ?? false);
    const missing = [await get("nope"), await get("a/b"), await get("650e8400-e29b-41d4-a716-446655449999")];
    database(isPrivate);
    for (const res of [...missing, await get()]) {
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(await res.text()).toBe("There is no such club, or it is not public.");
    }
  });

  it.each(["clubs", "matches", "innings", "leaderboards"])("makes no file without the figures when %s could not be read", async (table) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    databaseBut((from) => from === table);
    for (const res of [await get(), await get(CLUB, "", {}, csv)]) {
      expect(res.status).toBe(503);
      expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(await res.text()).toBe("The report could not be made. Try again in a moment.");
    }
    expect(drawn).not.toHaveBeenCalled();
  });
});
