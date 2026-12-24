// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { reportRoute } from "./response";

/** Reports that are done when told to, and which of them were begun. */
function reports() {
  const begun: string[] = [];
  const end = new Map<string, { done: () => void; fail: () => void }>();
  const get = reportRoute(async (id) => {
    begun.push(id);
    await new Promise<void>((done, fail) => end.set(id, { done, fail: () => fail(new Error("It could not be read")) }));
    return new Response(id);
  });
  const ask = (id: string) => get(new Request(`https://example.com/${id}`), { params: Promise.resolve({ id }) });
  const settled = () => new Promise((go) => setTimeout(go, 0));
  return { begun, end, ask, settled };
}

describe("reports asked for at the same time", () => {
  it("are made two at a time, in the order they were asked for, and each gets its own", async () => {
    const { begun, end, ask, settled } = reports();
    const asked = ["a", "b", "c", "d"].map(ask);
    await settled();
    expect(begun).toEqual(["a", "b"]);
    end.get("b")!.done();
    await settled();
    expect(begun).toEqual(["a", "b", "c"]);
    for (const id of ["a", "c"]) end.get(id)!.done();
    await settled();
    end.get("d")!.done();
    expect(await Promise.all(asked.map(async (r) => (await r).text()))).toEqual(["a", "b", "c", "d"]);
  });

  it("one that fails says so and gives its place on; the line is empty afterwards", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { begun, end, ask, settled } = reports();
    const [bad, , next] = ["bad", "good", "next"].map(ask);
    await settled();
    end.get("bad")!.fail();
    expect((await bad!).status).toBe(503);
    await settled();
    expect(begun).toEqual(["bad", "good", "next"]);
    end.get("good")!.done();
    end.get("next")!.done();
    expect((await next!).status).toBe(200);
    // Two places again, not one or three.
    void ["x", "y", "z"].map(ask);
    await settled();
    expect(begun.slice(3)).toEqual(["x", "y"]);
    for (const id of ["x", "y"]) end.get(id)!.done();
    await settled();
    end.get("z")!.done();
    said.mockRestore();
  });
});
