// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unstable_doesMiddlewareMatch as isAsked } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { SESSION_COOKIE_NAME } from "~/lib/firebase/session-cookie";
import { invitedTo } from "~/lib/invited";
import { config, proxy } from "./proxy";

const SITE = "https://openscorer.example.com";

/** Where the guard sends the request (without the site's name), or null when the page opens. */
function sentTo(path: string, signedIn: boolean): string | null {
  if (!isAsked({ config, url: SITE + path })) return null;
  const request = new NextRequest(SITE + path, {
    headers: signedIn ? { cookie: `${SESSION_COOKIE_NAME}=x` } : {},
  });
  const to = proxy(request).headers.get("location");
  return to && to.replace(SITE, "");
}

/** Every source file under a folder, but the tests. */
const sources = (dir: string) =>
  readdirSync(join(process.cwd(), dir), { recursive: true })
    .map(String)
    .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
    .map((file) => readFileSync(join(process.cwd(), dir, file), "utf8"));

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

    const redirects = sources("src/app").flatMap((page) => page.match(/redirect\(\s*[`"]\/auth\/login[^;]*;/g) ?? []);
    expect(redirects.length).toBeGreaterThan(1);
    for (const redirect of redirects) expect(redirect).toContain("&again=1");
    // Everywhere else the browser clears such a cookie; under `/overlay` nothing asks who is signed in.
    const links = sources("src/app/overlay").flatMap((page) => page.match(/\/auth\/login.*/g) ?? []);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toContain("&again=1");
  });
});

describe("an invitation to a page (`?invite=`)", () => {
  it("leads signed out to the sign-in page, which knows the email and the way back", () => {
    for (const [link, back] of [
      ["/matches/m1/score?invite=new%2B1@example.com", "/matches/m1/score"],
      ["/clubs/c1?invite=new%2B1@example.com", "/clubs/c1"],
      ["/teams/t1?tab=squad&invite=new%2B1@example.com", "/teams/t1?tab=squad"],
      ["/tournaments/t1?invite=new%2B1@example.com", "/tournaments/t1"],
      ["/tournaments/t1/auction?invite=new%2B1@example.com", "/tournaments/t1/auction"],
      ["/matches/m1/stream?invite=new%2B1@example.com", "/matches/m1/stream"],
      ["/overlay/m1/control?invite=new%2B1@example.com", "/overlay/m1/control"],
    ] as const) {
      const to = new URL(sentTo(link, false)!, SITE);
      expect(to.pathname).toBe("/auth/login");
      expect(to.searchParams.get("invite")).toBe("new+1@example.com");
      expect(to.searchParams.get("next")).toBe(back);
    }
  });

  // One that is missing here would open signed out, and say nothing of the email.
  it("is known for every page a message leads to", () => {
    const pages = sources("src")
      .flatMap((file) => [...file.matchAll(/inviteLink\(\w+, `([^`]+)`\)/g)])
      .map(([, page]) => page!.replace(/\$\{[^}]+\}/g, "x1"));
    expect(pages).toEqual(expect.arrayContaining(["/clubs/x1", "/teams/x1?tab=squad", "/tournaments/x1/auction"]));
    for (const page of pages) {
      const to = new URL(sentTo(invitedTo(page, "ravi@example.com"), false)!, SITE);
      expect(to.searchParams.get("next")).toBe(page);
    }
  });

  it("opens the page for whoever is signed in", () => {
    expect(sentTo("/clubs/c1?invite=ravi@example.com", true)).toBeNull();
    expect(sentTo("/matches/m1/score?invite=ravi@example.com", true)).toBeNull();
  });

  it("holds nobody up who has none, or only words in its place", () => {
    expect(sentTo("/clubs/c1?invite=ask%20ravi", false)).toBeNull();
    for (const page of ["/clubs/c1", "/matches/m1/score", "/teams/t1?tab=squad", "/matches/m1?invite=ravi@example.com", "/clubs/c1/stats?invite=ravi@example.com"]) {
      expect(isAsked({ config, url: SITE + page })).toBe(false);
    }
  });
});

describe("signed out", () => {
  it("opens the sign-in page, and asks to sign in for one's own pages", () => {
    expect(sentTo("/auth/login?redirect=/matches/m1", false)).toBeNull();
    // It has an `invite` of its own: asked for that email there, it would lead to itself for ever.
    expect(sentTo("/auth/login?invite=ravi@example.com", false)).toBeNull();
    expect(sentTo("/dashboard", false)).toBe("/auth/login?redirect=%2Fdashboard");
    expect(sentTo("/invitations", false)).toBe("/auth/login?redirect=%2Finvitations");
    expect(sentTo("/blocked", false)).toBe("/auth/login?redirect=%2Fblocked");
    expect(sentTo("/dashboard", true)).toBeNull();
  });
});
