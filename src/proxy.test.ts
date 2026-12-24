// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { SESSION_COOKIE_NAME } from "~/lib/firebase/session-cookie";
import { proxy } from "./proxy";

const SITE = "https://openscorer.example.com";

/** Where the guard sends the request (without the site's name), or null when the page opens. */
function sentTo(path: string, signedIn: boolean): string | null {
  const request = new NextRequest(SITE + path, {
    headers: signedIn ? { cookie: `${SESSION_COOKIE_NAME}=x` } : {},
  });
  const to = proxy(request).headers.get("location");
  return to && to.replace(SITE, "");
}

describe("the sign-in page, opened by somebody signed in", () => {
  it("goes on to where the link leads, as an invitation in a chat does", () => {
    const old = `/auth/login?invite=ravi@example.com&next=${encodeURIComponent("/matches/m1/score")}`;
    expect(sentTo(old, true)).toBe("/matches/m1/score");
    expect(
      sentTo(`/auth/login?redirect=${encodeURIComponent("/teams/t1?tab=squad#top")}`, true),
    ).toBe("/teams/t1?tab=squad#top");
  });

  it("goes home with nowhere to go on to, and never to another site", () => {
    expect(sentTo("/auth/login", true)).toBe("/dashboard");
    expect(sentTo("/auth/login?invite=ravi@example.com", true)).toBe("/dashboard");
    for (const query of [
      "redirect=/%5Cevil.example",
      "next=/%09/evil.example",
      "next=//evil.example",
      "next=https://evil.example/x",
      "redirect=javascript:alert(1)",
      "next=/.//evil.example",
      "next=/x/..//evil.example/y",
      "next=/.%5C/evil.example",
      "redirect=/%2e//evil.example",
    ]) {
      expect(sentTo(`/auth/login?${query}`, true)).toBe("/dashboard");
    }
  });

  // The cookie is there but the session behind it is over: the page sends
  // them here, and going on would lead back to it, round and round.
  it("opens for a page that found the session over", () => {
    expect(sentTo("/auth/login?redirect=/invitations&again=1", true)).toBeNull();

    const pages = readdirSync(join(process.cwd(), "src/app"), { recursive: true })
      .map(String)
      .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
      .map((file) => readFileSync(join(process.cwd(), "src/app", file), "utf8"));
    const redirects = pages.flatMap((page) => page.match(/redirect\(\s*[`"]\/auth\/login[^;]*;/g) ?? []);
    expect(redirects.length).toBeGreaterThan(1);
    for (const redirect of redirects) expect(redirect).toContain("&again=1");
  });
});

describe("signed out", () => {
  it("opens the sign-in page, and asks to sign in for one's own pages", () => {
    expect(sentTo("/auth/login?redirect=/matches/m1", false)).toBeNull();
    expect(sentTo("/dashboard", false)).toBe("/auth/login?redirect=%2Fdashboard");
    expect(sentTo("/invitations", false)).toBe("/auth/login?redirect=%2Finvitations");
    expect(sentTo("/dashboard", true)).toBeNull();
  });
});
