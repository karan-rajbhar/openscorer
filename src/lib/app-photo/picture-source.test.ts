import { describe, expect, it } from "vitest";
import { mayBeClear, pictureSource } from "../../../mobile/src/ui/picture-source";

const SITE = "https://site.test";
const stored = (name: string) => `https://firebasestorage.googleapis.com/v0/b/b/o/team-logos%2Ft1%2F${name}?alt=media&token=x`;

describe("a stored picture on the phone", () => {
  it("is asked for as WebP: as a JPEG a see-through logo turns black", () => {
    const { uri, headers } = pictureSource(SITE, stored("logo-1.webp"), 40);
    expect(headers).toEqual({ Accept: "image/webp" });
    const asked = new URL(uri);
    expect(asked.origin + asked.pathname).toBe(`${SITE}/_next/image`);
    expect(asked.searchParams.get("url")).toBe(stored("logo-1.webp"));
    // Not under the address of the JPEG the phone may have kept.
    expect(asked.searchParams.get("as")).toBe("webp");
  });

  it("comes in one of the widths the service has", () => {
    const width = (size: number) => new URL(pictureSource(SITE, stored("logo-1.png"), size).uri).searchParams.get("w");
    expect([22, 48, 49, 100, 101].map(width)).toEqual(["128", "128", "256", "256", "640"]);
  });

  it("is itself when it is a drawing, which the service refuses, or on the phone already", () => {
    for (const url of [stored("logo-1.svg"), "https://x.test/crest.SVG", "file:///cache/photo.webp"]) {
      expect(pictureSource(SITE, url, 40)).toEqual({ uri: url });
    }
  });

  it("comes from Google when it is Google's photo of somebody: our service takes only what was uploaded here", () => {
    const googles = "https://lh3.googleusercontent.com/a/ACg8ocK_x-1";
    // Made there in any size; the one in a profile is a small one.
    expect(pictureSource(SITE, `${googles}=s96-c`, 40)).toEqual({ uri: `${googles}=s128-c` });
    expect(pictureSource(SITE, `${googles}=s96-c`, 112)).toEqual({ uri: `${googles}=s640-c` });
    expect(pictureSource(SITE, googles, 40)).toEqual({ uri: googles });
    // Not everything that is called so.
    expect(pictureSource(SITE, "https://script.googleusercontent.com/x=s96-c", 40).uri).toContain("/_next/image?");
  });

  it("may be see-through unless it is a JPEG", () => {
    expect(["logo-1.jpg", "logo-1.jpeg", "LOGO.JPG"].map((name) => mayBeClear(stored(name)))).toEqual([false, false, false]);
    expect(["logo-1.png", "logo-1.webp", "logo-1.svg", "logo-1.jpg.webp"].map((name) => mayBeClear(stored(name)))).toEqual([true, true, true, true]);
  });
});
