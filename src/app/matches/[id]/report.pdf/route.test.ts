// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
const server: { client: unknown } = { client: null };
vi.mock("~/lib/firebase/server", () => ({ createServerClient: async () => server.client }));
const drawn = vi.hoisted(() => vi.fn());
vi.mock("~/lib/pdf/match-report", async (importOriginal) => {
  const { matchReportPdf } = await importOriginal<typeof import("~/lib/pdf/match-report")>();
  return { matchReportPdf: (...given: Parameters<typeof matchReportPdf>) => (drawn(...given), matchReportPdf(...given)) };
});

import { MemoryDataSource, type Doc } from "~/lib/firebase/datasource";
import { serverClientFor } from "~/lib/firebase/server-client";
import { publicDownloadUrl } from "~/lib/firebase/storage";
import { invalidateMatchCache } from "~/lib/match-cache";
import type { MatchReportOptions } from "~/lib/pdf/match-report";
import { GET } from "./route";

const T20 = "950e8400-e29b-41d4-a716-446655440001";
const seed = () => JSON.parse(readFileSync(join(process.cwd(), "firebase/seed/data.json"), "utf8")) as Record<string, Doc[]>;

/** The seed's database; `change` may edit it first. */
function database(change: (tables: Record<string, Doc[]>) => void = () => undefined) {
  const tables = seed();
  change(tables);
  const client = serverClientFor({ ds: new MemoryDataSource(tables), db: null, getUser: async () => null });
  server.client = client;
  return client;
}

const get = (id = T20, query = "") =>
  GET(new Request(`http://10.0.0.1:8080/matches/${id}/report.pdf${query}`, { headers: { "x-forwarded-host": "openscorer.in", "x-forwarded-proto": "https" } }), {
    params: Promise.resolve({ id }),
  });
const options = () => drawn.mock.lastCall![1] as MatchReportOptions;

beforeEach(() => {
  vi.unstubAllGlobals();
  drawn.mockReset();
  invalidateMatchCache();
  database();
});

describe("GET /matches/[id]/report.pdf", () => {
  it("sends the report as a file that opens in place, under a name to find it by, and never from a cache", async () => {
    const res = await get();
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="[\w ]+ v [\w ]+, 20 Jul 2024\.pdf"; filename\*=UTF-8''[\w%]+%20v%20[\w%]+%2C%2020%20Jul%202024\.pdf$/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("content-length")).toBe(`${bytes.length}`);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(options().url).toBe(`https://openscorer.in/matches/${T20}`);
  });

  it("says times in the zone of the reader's phone, and in the site's for anything that is none", async () => {
    await get(T20, "?tz=America/New_York");
    expect(options().zone).toBe("America/New_York");
    for (const query of ["", "?tz=", "?tz=Mars/Base", "?tz=%2B05:30"]) {
      await get(T20, query);
      expect(options().zone, query).toBe("Asia/Kolkata");
    }
  });

  it("keeps a name in any script, with a plain one for readers that know only ASCII", async () => {
    database((tables) => {
      for (const team of tables.teams!) team.name = "O'गली (A)";
    });
    const said = (await get()).headers.get("content-disposition")!;
    expect(said).toContain(`filename="match-report.pdf"`);
    const name = said.split("UTF-8''")[1]!;
    expect(name).toMatch(/^[\w%.~-]+$/);
    expect(decodeURIComponent(name)).toBe("O'गली (A) v O'गली (A), 20 Jul 2024.pdf");
  });

  it("says in one line that there is no such match", async () => {
    for (const id of ["nope", "950e8400-e29b-41d4-a716-446655449999"]) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
      expect(await res.text()).toBe("There is no such match.");
    }
  });

  it("makes no report without the balls when they could not be read", async () => {
    const client = database();
    server.client = { ...client, from: client.from.bind(client), rpc: async () => ({ data: null, error: { message: "did not answer" } }) };
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("The report could not be made. Try again in a moment.");
    expect(drawn).not.toHaveBeenCalled();
  });

  it("does not leave the balls on the match that others read from the cache", async () => {
    const { getMatch } = await import("~/app/matches/queries");
    const before = JSON.stringify(await getMatch(T20));
    await get();
    expect(JSON.stringify(await getMatch(T20))).toBe(before);
  });
});

describe("the logos in a report", () => {
  const logo = publicDownloadUrl("team-logos/kites.webp", "token");
  const withLogo = (url: string) => database((tables) => {
    for (const team of tables.teams!) team.logo_url = url;
  });
  const answer = (body: BodyInit, status = 200) => vi.fn(async () => new Response(body, { status }));

  it("are drawn from the WebP that was uploaded", async () => {
    const webp = await sharp({ create: { width: 300, height: 200, channels: 4, background: "#123456" } }).webp().toBuffer();
    const fetched = answer(new Uint8Array(webp));
    vi.stubGlobal("fetch", fetched);
    withLogo(logo);
    expect((await get()).status).toBe(200);
    expect(fetched).toHaveBeenCalledWith(logo, expect.anything());
    const { format, width, height } = await sharp(options().logos![0]!).metadata();
    expect({ format, square: width === height }).toEqual({ format: "png", square: true });
  });

  it("give way to letters when they cannot be read, and a foreign address is not opened", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [url, fetched] of [[logo, answer("not a picture")], [logo, answer("gone", 404)], [logo, vi.fn(async () => Promise.reject(new Error("no answer")))]] as const) {
      vi.stubGlobal("fetch", fetched);
      withLogo(url);
      expect((await get()).status).toBe(200);
      expect(options().logos).toEqual([null, null]);
      invalidateMatchCache();
    }
    const never = answer("");
    vi.stubGlobal("fetch", never);
    withLogo("https://example.com/logo.png");
    expect((await get()).status).toBe(200);
    expect(never).not.toHaveBeenCalled();
  });
});
