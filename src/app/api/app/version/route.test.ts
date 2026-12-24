// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const github = vi.fn();
vi.stubGlobal("fetch", github);

/** As GitHub answers `/releases/latest`: with the way to the newest one. */
const leadsTo = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const RELEASES = "https://github.com/karan-rajbhar/openscorer/releases";

/** A server that has just started: it has asked nobody yet. */
async function server() {
  vi.resetModules();
  return (await import("./route")).GET;
}

beforeEach(() => {
  vi.useRealTimers();
  github.mockReset();
});

describe("GET /api/app/version", () => {
  it("names the newest app and where to get it", async () => {
    github.mockResolvedValue(leadsTo(`${RELEASES}/tag/v1.0.21`));
    const res = await (await server())();
    expect(await res.json()).toEqual({ android: { version: "1.0.21", url: `${RELEASES}/download/v1.0.21/Scorer.apk` } });
    expect(github).toHaveBeenCalledWith(`${RELEASES}/latest`, expect.objectContaining({ method: "HEAD", redirect: "manual" }));
    expect(res.headers.get("cache-control")).toMatch(/^public, .*s-maxage=600/);
  });

  it("asks GitHub once in ten minutes, however many phones ask", async () => {
    vi.useFakeTimers();
    github.mockResolvedValue(leadsTo(`${RELEASES}/tag/v1.0.21`));
    const GET = await server();
    await Promise.all([GET(), GET(), GET()]);
    await GET();
    expect(github).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10 * 60_000 + 1);
    github.mockResolvedValue(leadsTo(`${RELEASES}/tag/v1.0.22`));
    expect(await (await GET()).json()).toMatchObject({ android: { version: "1.0.22" } });
    expect(github).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["no answer", () => Promise.reject(new TypeError("fetch failed"))],
    ["no release yet", () => Promise.resolve(leadsTo(RELEASES))],
    ["too many questions", () => Promise.resolve(new Response(null, { status: 429 }))],
    ["a name that is no version", () => Promise.resolve(leadsTo(`${RELEASES}/tag/v1.0.21-beta`))],
  ])("says that it does not know, and asks again a minute later: %s", async (_, answer) => {
    vi.useFakeTimers();
    github.mockImplementation(answer);
    const GET = await server();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ android: null });
    expect(res.headers.get("cache-control")).toBe("no-store");

    github.mockResolvedValue(leadsTo(`${RELEASES}/tag/v1.0.21`));
    // Many phones ask, and it may be that we asked too much.
    vi.advanceTimersByTime(59_000);
    expect(await (await GET()).json()).toEqual({ android: null });
    expect(github).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    expect(await (await GET()).json()).toMatchObject({ android: { version: "1.0.21" } });
  });

  it("goes on naming the last one it knew when GitHub does not answer", async () => {
    vi.useFakeTimers();
    github.mockResolvedValue(leadsTo(`${RELEASES}/tag/v1.0.21`));
    const GET = await server();
    await GET();
    vi.advanceTimersByTime(60 * 60_000);
    github.mockRejectedValue(new TypeError("fetch failed"));
    expect(await (await GET()).json()).toMatchObject({ android: { version: "1.0.21" } });
  });
});
