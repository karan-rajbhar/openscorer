// @vitest-environment node
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { sha256 } from "./sha256";

const node = (text: string) => createHash("sha256").update(text).digest("hex");

it("is SHA-256, for a text of any length and in any script", () => {
  // Around 55, 64 and 119 bytes another block is needed.
  for (let n = 0; n < 200; n++) {
    const text = Array.from({ length: n }, (_, i) => String.fromCharCode(32 + ((i * 7 + n) % 95))).join("");
    expect(sha256(text)).toBe(node(text));
  }
  for (const text of ["विराट कोहली", "Zoë 🏏", "squad-new-player:team-1:1766000000000_ab12cd3", "x".repeat(5000)]) {
    expect(sha256(text)).toBe(node(text));
  }
});
