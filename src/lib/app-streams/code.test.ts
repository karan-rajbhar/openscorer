import QRCode from "qrcode";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getLinkCode } from "~/app/overlay/link-code";
import { squaresPath } from "../../../mobile/src/streams/code";

/** The dark squares of a path, as a picture of rows again. */
function drawn(path: string, size: number): string[] {
  const rows = Array.from({ length: size }, () => Array<string>(size).fill("0"));
  for (const [, x, y, wide] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) rows[Number(y)]!.fill("1", Number(x), Number(x) + Number(wide));
  return rows.map((row) => row.join(""));
}

describe("a link as a code to scan", () => {
  const link = "https://site.test/overlay/33333333-2222-4333-8444-000000000001?fit=1";

  it("is worked out by the server and drawn by the app, square by square", async () => {
    const { data, error } = await getLinkCode(link);
    expect(error).toBeNull();
    const { modules } = QRCode.create(link, { errorCorrectionLevel: "M" });
    expect(data).toHaveLength(modules.size);
    expect(data!.map((row) => row.length)).toEqual(data!.map(() => modules.size));
    expect(data!.join("")).toBe([...modules.data].map(Number).join(""));
    expect(drawn(squaresPath(data!), modules.size)).toEqual(data);
  });

  it("is there for links alone, and for short ones", async () => {
    for (const none of [null, 7, {}, "", "hello", "javascript:alert(1)", `https://site.test/${"x".repeat(400)}`]) {
      expect(await getLinkCode(none as string)).toEqual({ data: null, error: "Something went wrong. Try again" });
    }
  });
});
