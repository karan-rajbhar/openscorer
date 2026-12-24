import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { getRedirectUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import {
  appRedirects,
  appRewrites,
  FRAME_HEADERS_SOURCE,
  firebaseAuthProxyRewrites,
} from "./lib/next-rewrites.mjs";

// Not next.config.mjs itself: App Hosting replaces it at build time with a
// wrapper exporting only the default config (see next-rewrites.mjs).
async function rewrites() {
  return appRewrites();
}

describe("next.config rewrites", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("proxies Firebase auth helpers to firebaseapp.com in production", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_USE_EMULATOR", "false");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "openscorer-prod");

    const { beforeFiles } = await rewrites();
    expect(beforeFiles).toEqual([
      {
        source: "/__/auth/:path*",
        destination:
          "https://openscorer-prod.firebaseapp.com/__/auth/:path*",
      },
      {
        source: "/__/firebase/:path*",
        destination:
          "https://openscorer-prod.firebaseapp.com/__/firebase/:path*",
      },
    ]);
  });

  it("adds no proxy when using the emulators", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_USE_EMULATOR", "true");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "demo-openscorer");

    expect((await rewrites()).beforeFiles).toEqual([]);
  });

  it("adds no proxy without a project id", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_USE_EMULATOR", "false");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "");

    expect(firebaseAuthProxyRewrites()).toEqual([]);
  });

  it("keeps the @handle profile rewrite", async () => {
    expect((await rewrites()).afterFiles).toEqual([
      {
        source: "/:handle(@[a-zA-Z0-9_]{3,30})",
        destination: "/players/:handle",
      },
    ]);
  });
});

describe("next.config redirects", () => {
  const sentTo = async (path: string) =>
    getRedirectUrl(await unstable_getResponseFromNextConfig({ url: `https://openscorer.in${path}`, nextConfig: { redirects: async () => appRedirects() } }));

  // Links people have sent, and apps installed before the reports were files, still ask for these pages.
  it("sends the pages the reports were to the PDF, with what they were asked for", async () => {
    expect(await sentTo("/matches/m1/report")).toBe("https://openscorer.in/matches/m1/report.pdf");
    expect(await sentTo("/clubs/c1/stats-report?tab=batting&tz=Europe%2FLondon")).toBe("https://openscorer.in/clubs/c1/stats-report.pdf?tab=batting&tz=Europe%2FLondon");
    expect(await sentTo("/tournaments/t1/auction/report")).toBe("https://openscorer.in/tournaments/t1/auction/report.pdf");
  });

  it("sends them to what is there", () => {
    for (const { destination } of appRedirects()) {
      expect(existsSync(join(process.cwd(), "src/app", destination.replace(":id", "[id]"), "route.ts")), destination).toBe(true);
    }
  });

  it("leaves every other page alone, the files themselves too", async () => {
    for (const path of ["/matches/m1", "/matches/m1/report.pdf", "/matches/m1/report/print", "/clubs/c1/report", "/clubs/c1/stats.csv", "/tournaments/t1/report", "/tournaments/t1/auction"]) {
      expect(await sentTo(path), path).toBeNull();
    }
  });
});

describe("next.config frame headers", () => {
  // Compiled the way Next.js matches a header `source`.
  const framed = getPathMatch(FRAME_HEADERS_SOURCE);

  it("keeps app pages unframeable", () => {
    expect(framed("/matches/abc")).toBeTruthy();
    expect(framed("/clubs/abc")).toBeTruthy();
  });

  it("lets streaming tools frame match overlays and channel links", () => {
    expect(framed("/overlay/abc")).toBe(false);
    expect(framed("/overlay/abc/")).toBe(false);
    expect(framed("/overlay/channel/main-ground")).toBe(false);
    expect(framed("/__/auth/handler")).toBe(false);
  });

  it("lets streaming tools frame an auction's big screen, and only it", () => {
    expect(framed("/overlay/auction/abc")).toBe(false);
    expect(framed("/overlay/auction/abc/")).toBe(false);
    expect(framed("/overlay/auction/demo")).toBe(false);
    expect(framed("/overlay/auction/abc/anything")).toBeTruthy();
    expect(framed("/overlay/auction/abc/control")).toBeTruthy();
    expect(framed("/overlay/channel/main-ground/anything")).toBeTruthy();
    // The pages that act for someone are never framed.
    expect(framed("/tournaments/abc/auction")).toBeTruthy();
  });

  it("keeps control rooms and the stream setup page unframeable", () => {
    expect(framed("/overlay/abc/control")).toBeTruthy();
    expect(framed("/overlay/test/control")).toBeTruthy();
    expect(framed("/matches/abc/stream")).toBeTruthy();
  });
});
