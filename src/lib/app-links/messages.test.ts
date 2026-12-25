/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://openscorer.in/" }
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { auctionRegistrationMessage, auctionRegistrationPath } from "~/components/auction/registration-message";
import { claimMessage } from "~/components/teams/claim-profile-dialog";
import { auctionBoardPath } from "~/lib/auction/report";
import { addMeText, answerPath, groupText, linkText, reminderText, whichPath } from "~/lib/claims/words";
import * as invites from "~/lib/invite-message";
import { channelPath, overlayPath } from "~/lib/overlay/channel-link";
import { lookPicture } from "~/lib/overlay/choices";
import { playerPath } from "~/lib/player-ref";
import { clubLinkText, inviteText } from "../../../mobile/src/clubs/club";
import { landingOf } from "../../../mobile/src/links/where";
import { claimText, squadText, teamLinkText } from "../../../mobile/src/teams/team";
import { siteTab, tabFrom } from "../../../mobile/src/tournaments/page";
import { claim, player } from "../app-claims/made-up";
import { APP_PAGES, taken } from "./__fixtures__/pages";

vi.mock("~/app/teams/actions", () => ({}));

const SITE = "https://openscorer.in";

/**
 * Whoever has the app and taps a link in a message is in the app, on the page
 * the message is about: never on the website.
 */
const ID = "abc123";
const PAGES = [...APP_PAGES].map((page) => page.replace("[id]", ID));
function expectInApp(link: string) {
  const landing = landingOf(link);
  expect(landing, link).toMatchObject({ site: null });
  const page = landing!.page.split("?")[0]!;
  expect(PAGES, link).toContain(page);
  // Else Android never asks the app about it.
  expect(taken(page), link).toBe(true);
}

/** What opens somewhere else, by how its address begins, and why it may. */
const ELSEWHERE: Record<string, string> = {
  "/overlay/auction/": "The auction's big screen: the computer at the projector opens it",
  "/overlay/channel/": "A ground's link: its streaming app keeps it",
  "/overlay/looks/": "A picture",
  "/overlay/": "The score over a stream: the streaming app opens it",
  "/api/": "Nobody opens it: a calendar, a Stream Deck or the app itself asks it",
  "/_next/": "A picture",
};
const elsewhere = (path: string) => Object.keys(ELSEWHERE).find((start) => path.startsWith(start));

describe("a message with a link in it", () => {
  const named = { id: ID, name: "Lakeside Juniors" };
  const match = { id: ID, title: "Lions vs Tigers" };
  const [asha, email] = ["Asha Rao", "dev+1@example.com"];

  // One for each kind there is: a new one is missed here by the type checker.
  const invitations: Record<Exclude<keyof typeof invites, "inviteLink" | "inviteMatchWhen">, string> = {
    inviteMessage: invites.inviteMessage(asha, email, match),
    clubInviteMessage: invites.clubInviteMessage(asha, email, named),
    ownerInviteMessage: invites.ownerInviteMessage(asha, email, "Lions", named),
    streamerInviteMessage: invites.streamerInviteMessage(asha, email, ID),
    tournamentScorerMessage: invites.tournamentScorerMessage(asha, email, named),
    scoringLinkMessage: invites.scoringLinkMessage(match),
  };

  it.each(Object.entries({
    ...invitations,
    "a club's, from the app": inviteText(asha, named, email, SITE),
    "a player's by email": claimMessage(asha, email, named),
    "a player's by email, from the app": claimText(asha, named, email, SITE),
    "a club": clubLinkText(named, SITE),
    "a team": teamLinkText(named, SITE),
    "a squad": squadText(named, [], SITE),
    "a player's own form for an auction": auctionRegistrationMessage("Summer League", SITE + auctionRegistrationPath(ID)),
    "This is me, to a team's group": groupText(named, SITE),
    "This is me, to who runs the team": reminderText(claim("asked", { waitingFor: [{ team: named, people: ["Dev Patel"] }] }), SITE),
    "a player's own link": linkText(player(), `${SITE}/join/${ID}`),
    "who is not in the squad yet": addMeText(named, asha, SITE),
  }))("%s opens in the app", (_, message) => {
    const links = message.match(/https?:\/\/\S+/g) ?? [];
    expect(links).toHaveLength(1);
    expectInApp(links[0]!);
  });

  it.each(["overview", "matches", "table", "stats", "teams"] as const)("a tournament's %s opens in the app", (tab) => {
    expectInApp(`${SITE}/tournaments/${ID}?tab=${siteTab(tab)}`);
    expect(tabFrom(siteTab(tab))).toBe(tab);
  });

  it.each(["/matches/abc123/report", "/matches/abc123/report.pdf", "/clubs/abc123/stats-report?tab=batting", "/clubs/abc123/stats.csv", "/tournaments/abc123/auction/report.pdf"])(
    "%s opens in the app, which makes the file itself",
    (path) => expectInApp(SITE + path),
  );

  it("leads to the sign-in page only when it is to nothing in particular", () => {
    expect(landingOf(invites.inviteLink(email))).toEqual({ page: "/", site: `${SITE}/auth/login?invite=dev%2B1@example.com` });
  });
});

/** What makes a path by itself, by its name in the code. */
const MADE: Record<string, string> = {
  answerPath: answerPath({ id: ID }),
  auctionBoardPath: auctionBoardPath(ID),
  auctionRegistrationPath: auctionRegistrationPath(ID),
  calendarPath: "/api/calendar/club/abc123.ics",
  channelPath: channelPath(ID),
  lookPicture: lookPicture("gold"),
  overlayPath: overlayPath(ID),
  playerPath: playerPath({ id: ID }),
  whichPath: whichPath({ id: ID }),
};

/** Every address of the site that is written in the code of the app and the site: the paths, for one id. */
function addresses(): string[] {
  const found = new Set<string>();
  for (const root of ["src", "mobile/src"]) {
    for (const file of readdirSync(join(process.cwd(), root), { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file) || /\.test\.|__fixtures__/.test(file)) continue;
      const code = readFileSync(join(process.cwd(), root, file), "utf8");
      for (const [, path] of code.matchAll(/\$\{(?:SITE_URL|site|origin|await requestOrigin\(\)|window\.location\.origin)\}((?=\/\w|\$\{\w+\()(?:\$\{[^{}]*\}|[^`\s$\\])+)/g)) {
        found.add(path!.replace(/\$\{(\w+)(\(?)[^{}]*\}/g, (_, name: string, call: string) => (call ? (MADE[name] ?? `${name}?`) : ID)));
      }
    }
  }
  return [...found].sort();
}

describe("an address of the site, wherever it stands in the code", () => {
  const all = addresses();

  it.each(all)("%s opens in the app, or it is known why not", (path) => {
    if (elsewhere(path)) expect(landingOf(SITE + path)!.site).toBe(SITE + path);
    else expectInApp(SITE + path);
  });

  it("is found, and no reason is left over", () => {
    expect(all).toEqual(expect.arrayContaining(["/matches/abc123", "/matches/abc123/score", "/tournaments/abc123/auction", "/teams/abc123?tab=squad", "/players/abc123"]));
    expect(new Set(all.map(elsewhere).filter(Boolean))).toEqual(new Set(Object.keys(ELSEWHERE)));
  });
});
