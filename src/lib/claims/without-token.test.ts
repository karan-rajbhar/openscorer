import { describe, expect, it } from "vitest";
import { withoutToken } from "./without-token";

const TOKEN = "Zx9_-abcDEF0123456789";

describe("the secret of a player's own link", () => {
  it("is left out of its address, whatever comes after it", () => {
    expect(withoutToken(`/join/${TOKEN}`)).toBe("/join/…");
    expect(withoutToken(`https://site.example/join/${TOKEN}?a=1#b`)).toBe("https://site.example/join/…?a=1#b");
  });

  it("is left out where the address is part of another one, or of a text", () => {
    expect(withoutToken(`/auth/login?redirect=%2Fjoin%2F${TOKEN}&next=%2Fmore`)).toBe("/auth/login?redirect=%2Fjoin%2F…&next=%2Fmore");
    const report = JSON.stringify({ message: `Failed to fetch /join/${TOKEN}`, url: `https://site.example/join/${TOKEN}` });
    expect(withoutToken(report)).not.toContain(TOKEN);
    expect(JSON.parse(withoutToken(report))).toEqual({ message: "Failed to fetch /join/…", url: "https://site.example/join/…" });
  });

  it("leaves every other address as it is", () => {
    for (const url of ["/players/p1?me=1", "/teams/t1?tab=squad&me=1", "https://site.example/joined/now"]) expect(withoutToken(url)).toBe(url);
  });
});
