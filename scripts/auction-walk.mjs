#!/usr/bin/env node
/**
 * Walks a tournament's player auction through the app's real screens, as
 * the people who use it (docs/auction-personas.md), against the local
 * emulators: every step is a tap or a field someone would use, in a real
 * headless browser, each person in a browser of their own.
 *
 *   npm run emulators            (terminal 1)
 *   npm run seed                 (fresh demo data: the walk starts from it)
 *   npm run dev:no-tunnel        (terminal 2; or `next start` on a build)
 *   node scripts/auction-walk.mjs [--port 3005] [--out <dir>]
 *
 * It stops at the first step that does not turn out as expected, saying
 * which, with a screenshot of the screen it was on. Screenshots of the
 * main screens land in <out> (default: <tmp>/auction-walk).
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./lib/browser-driver.mjs";
import { signInWithEmulator } from "./lib/emulator-sign-in.mjs";

/** @typedef {import("./lib/browser-driver.mjs").Page} Page */

const argv = process.argv.slice(2);
/** @param {string} name @param {string} fallback */
const arg = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 ? (argv[at + 1] ?? fallback) : fallback;
};
const BASE = `http://localhost:${arg("--port", "3005")}`;
const OUT = arg("--out", join(tmpdir(), "auction-walk"));

// The seeded tournament and people (firebase/seed/data.json).
const T = "850e8400-e29b-41d4-a716-446655440003";
const ORGANISER = { email: "john.smith@email.com", name: "John Smith" };
const OWNER = { email: "sarah.johnson@email.com", name: "Sarah Johnson" };
const NEW_OWNER = { email: "farhan.owner@example.com", name: "Farhan Shaikh" };
const STRIKERS = "Metropolitan Strikers";
const THUNDER = "Metropolitan Thunder";
const TITANS = "Riverside Titans";
const WARRIORS = "Riverside Warriors";

const TAB = `${BASE}/tournaments/${T}?tab=auction`;
const BOARD = `${BASE}/tournaments/${T}/auction`;
const RUN = `${BOARD}/run`;
const PHONE = /** @type {const} */ ([412, 880, true]);
const sleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms));

/**
 * As long as a person looks before they tap: what has just changed on the
 * screen takes no tap yet (`src/lib/auction/aim.ts`).
 */
const look = () => sleep(800);

/** @type {Page[]} */
const browsers = [];
/** @param {string} who */
async function open(who) {
  const page = await launch({ shots: OUT });
  browsers.push(page);
  await page.size(...PHONE);
  return Object.assign(page, { who });
}

let stepNo = 0;
/** @param {string} who @param {string} what */
function step(who, what) {
  stepNo += 1;
  console.log(`${String(stepNo).padStart(2)}. ${who}: ${what}`);
}
/** @param {Page} page @param {string} name */
async function shot(page, name, full = false) {
  console.log(`      ${await page.shot(name, { full })}`);
}

/**
 * @param {Page} page
 * @param {{ email: string, name: string }} person
 * @param {string} next where to land afterwards
 */
async function signIn(page, person, next) {
  await signInWithEmulator(page, BASE, person, next);
  await page.size(...PHONE);
}

/**
 * One of the auctioneer's tools, behind the ⋯ button.
 * @param {Page} page
 * @param {string} name
 */
async function tool(page, name) {
  await page.click("Auction tools");
  await page.click(name, { exact: true });
}

/**
 * Waits for the screen between two players: the main button of a drawn
 * order, or the list to tap in.
 * @param {Page} page
 */
async function betweenPlayers(page) {
  await page.waitFor(
    `document.getElementById("next-odds") || /Tap the next player/.test(document.body.innerText)`,
    60_000,
    "the next player's choice",
  );
}

/**
 * Changes one rule, from the list of rules, in its own dialog.
 * @param {Page} page
 * @param {string} title
 * @param {() => Promise<void>} change
 */
async function rule(page, title, change) {
  await page.click(title, { role: "button" });
  await page.waitFor(
    `document.querySelector("[role=dialog] form")`,
    30_000,
    `the form of ${title}`,
  );
  await change();
  await page.click("Save", { exact: true });
  await page.waitFor(
    `!document.querySelector("[role=dialog] form")`,
    30_000,
    `${title} saved`,
  );
}

/**
 * Brings a player up: by name, wherever they are in the list, or by the
 * main button, or the first of the list.
 * @param {Page} page
 * @param {string} [player]
 */
async function bringUp(page, player) {
  await betweenPlayers(page);
  if (player) {
    await page.eval(
      `[...document.querySelectorAll("button")].find((b) => /^Show all /.test(b.innerText))?.click()`,
    );
    await sleep(150);
    await page.click(`Bring up ${player}`);
  } else {
    await page.eval(
      `(document.querySelector('[aria-describedby="next-odds"]') ?? [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.innerText).startsWith("Bring up "))).click()`,
    );
  }
  await page.waitForText("Tap the team that bids", 60_000);
  await look();
}

/**
 * Puts a finger down on a button and leaves it there. Lifted by what this
 * answers, on the same spot, whatever the button says by then.
 * @param {Page} page
 * @param {string} name
 */
async function fingerOn(page, name) {
  const spot = await page.eval(
    `(() => { const box = [...document.querySelectorAll("button")].filter((b) => b.innerText.includes(${JSON.stringify(name)})).map((b) => b.getBoundingClientRect()).find((r) => r.width > 0); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`,
  );
  const mouse = (/** @type {string} */ type) =>
    page.cdp("Input.dispatchMouseEvent", {
      type,
      ...spot,
      button: "left",
      clickCount: 1,
    });
  await mouse("mousePressed");
  return () => mouse("mouseReleased");
}

/**
 * One player from the block to an outcome on the auctioneer's screen: the
 * teams bid in turn, the last one gets the player; nobody: unsold.
 * @param {Page} page
 * @param {string[]} bidders
 */
async function lot(page, bidders) {
  await bringUp(page);
  for (const team of bidders) {
    await page.click(team, { role: "button" });
    await page.waitFor(
      `[...document.querySelectorAll("button")].some((b) => b.innerText.includes(${JSON.stringify(team)}) && b.innerText.includes("Holds the bid"))`,
      30_000,
      `${team} holds the bid`,
    );
  }
  if (bidders.length === 0) await page.click("Unsold", { exact: true });
  else await page.click("Sold to ");
  await betweenPlayers(page);
}

/**
 * Opens a part of the organiser's Auction tab: Rules, Teams, Players...
 * @param {{ click: (name: string, options?: { role?: string, within?: string }) => Promise<void> }} page
 * @param {string} name
 */
const part = (page, name) =>
  // Within the auction's own parts: the tournament's tabs have a Teams too.
  page.click(name, { role: "[role=tab]", within: "#auction-parts" });

async function main() {
  // ------------------------------------------------------------ organiser
  const organiser = await open("organiser");
  step(
    "Organiser",
    "signs in and sets the auction up from the tournament's tab, removes it again and sets it up anew",
  );
  await signIn(organiser, ORGANISER, `/tournaments/${T}?tab=auction`);
  await organiser.goto(TAB);
  await organiser.waitForText("Run a player auction", 120_000);
  await organiser.click("Set up the auction");
  await organiser.waitForText("Not started", 60_000);

  await organiser.click("Remove the auction", { exact: true });
  await organiser.waitForText("Its rules go with it.", 30_000);
  await shot(organiser, "00-remove");
  await organiser.click("Remove", { exact: true, within: "[role=dialog]" });
  await organiser.waitForText("The auction is removed", 60_000);
  await organiser.click("Set up the auction");
  await organiser.waitForText("Not started", 60_000);

  step(
    "Organiser",
    "sets the rules: purse, squads, bid steps, owners bidding with a clock",
  );
  await part(organiser, "Rules");
  // The squad first: a purse must afford the squad as it stands.
  await rule(organiser, "Squad size", async () => {
    await organiser.fill("Smallest squad", "3");
    await organiser.fill("Largest squad", "6");
  });
  await rule(organiser, "Purse and base price", async () => {
    await organiser.fill("Purse per team", "10000");
    await organiser.fill("Base price", "200");
  });
  await rule(organiser, "Bid steps", async () => {
    await organiser.click("Same step every time", { role: "label" });
    await organiser.fill("Each bid adds", "100");
  });
  await rule(organiser, "Who bids", async () => {
    await organiser.click("Team owners may bid from their own phones", {
      role: "label",
    });
    await organiser.fill("Clock for each bid", "20");
    await organiser.click("Sell by itself when the clock runs out", {
      role: "label",
    });
    await shot(organiser, "01-rules", true);
  });
  await organiser.waitForText(
    "Owners bid from their own phones, 20 seconds a bid",
    30_000,
  );

  step("Organiser", "adds a category, Marquee, on the Auction tab");
  await part(organiser, "Categories");
  await organiser.click("Add category");
  await organiser.fill("Category name", "Marquee");
  await organiser.fill("Most per team", "1");
  await organiser.click("Save category");
  await organiser.waitForText("Marquee added", 30_000);
  // The rules say it too.
  await part(organiser, "Rules");
  await organiser.waitForText("Marquee", 30_000);

  step(
    "Organiser",
    "fills the pool: four teams' squads, someone new by name, and a pasted list",
  );
  for (const team of [STRIKERS, THUNDER, TITANS, WARRIORS]) {
    await part(organiser, "Players");
    await organiser.click("Add players", { exact: true });
    await organiser.waitForText("Add players to the pool");
    await organiser.click(`${team}'s squad`);
    await organiser.waitFor(
      `!document.querySelector('[aria-busy="true"]')`,
      60_000,
      "squad added",
    );
    await organiser.sleep(500);
    await organiser.click("Done", { exact: true });
  }
  await organiser.waitFor(
    `/Players\\s*30/.test(document.querySelector("#auction-pool")?.innerText ?? "")`,
    30_000,
    "30 players in the pool",
  );

  await organiser.click("Add players", { exact: true });
  await organiser.fill("Search players", "Imran Qureshi");
  await organiser.click("Add “Imran Qureshi” as a new player");
  await organiser.waitForText(
    "Imran Qureshi added to the pool as a new player",
    45_000,
  );
  // A list as it comes in a chat. Two are new; the third is already in
  // the pool, so it is held back with the reason instead of made twice.
  await organiser.click("Paste a list of names");
  await organiser.fill(
    "New players, one name on each line",
    "1. Kabir Vohra\n2. Zoya Farooqui\n3. Aaron Green",
  );
  await organiser.click("Add 3 new players");
  await organiser.waitForText("2 new players added to the pool", 60_000);
  await organiser.waitForText("1 name not added", 30_000);
  await organiser.waitForText("Aaron Green is already in the pool");
  await shot(organiser, "02a-pasted-names");
  await organiser.click("Leave Aaron Green out");
  await organiser.click("Done", { exact: true });
  await organiser.waitFor(
    `/Players\\s*33/.test(document.querySelector("#auction-pool")?.innerText ?? "")`,
    30_000,
    "the new players in the pool",
  );

  step(
    "Organiser",
    "puts a player in the Marquee category and places a captain before the start",
  );
  await part(organiser, "Categories");
  await organiser.click("Marquee", { role: "summary" });
  await organiser.click("Add players to Marquee");
  await organiser.fill("Find a player to put in Marquee", "Aaron");
  await organiser.click("Put Aaron Green in Marquee");
  await organiser.waitForText("Aaron Green is in Marquee", 20_000);
  await organiser.click("Done", {
    exact: true,
    within: "section[aria-labelledby=auction-categories]",
  });
  await part(organiser, "Players");
  await organiser.click("Alex Davis: category, price and more");
  await organiser.click("Place in a team");
  await organiser.choose("Team", STRIKERS);
  await organiser.click("Place player");
  await organiser.waitForText("Strikers · 0 pts", 30_000);

  step("Organiser", "opens registration for players without an account");
  await part(organiser, "Registration");
  await organiser.click("Open registration");
  await organiser.waitForText("Close registration", 30_000);
  await shot(organiser, "02-tab-setup", true);

  // --------------------------------------------------------------- player
  const visitor = await open("visitor");
  step("Player without an account", "registers through the link, signed out");
  await visitor.goto(`${BOARD}/register`);
  await visitor.waitForText("Your name", 120_000);
  await visitor.fill("Your name", "Aman Verma");
  await visitor.click("Bowler", { role: "label" });
  await visitor.fill("Note", "Free on Sundays");
  await shot(visitor, "03-register-form", true);
  await visitor.click("Register", { within: "form" });
  await visitor.waitFor(
    `/Sent\\.|will add you/.test(document.body.innerText)`,
    30_000,
    "the registration's confirmation",
  );
  await shot(visitor, "04-register-sent");

  step("Organiser", "approves the registration as a new player");
  await organiser.click("Refresh");
  await organiser.click("Review Aman Verma");
  await organiser.click("Add as a new player");
  await part(organiser, "Players");
  await organiser.waitFor(
    `/Players\\s*34/.test(document.querySelector("#auction-pool")?.innerText ?? "")`,
    45_000,
    "the registered player in the pool",
  );

  step(
    "Organiser",
    "finds the registered player is on OpenScorer already, and merges the two",
  );
  await part(organiser, "Players");
  await organiser.click("Aman Verma: category, price and more");
  await organiser.click("Already on OpenScorer?");
  await organiser.fill("Search players", "Amit");
  await organiser.click("Amit Patel: merge Aman Verma into them");
  await organiser.waitForText("This cannot be undone");
  await shot(organiser, "05-merge-confirm");
  await organiser.click("Merge into Amit Patel");
  await organiser.waitForText("Aman Verma is Amit Patel from now on", 60_000);
  await organiser.waitFor(
    `/Players\\s*33/.test(document.querySelector("#auction-pool")?.innerText ?? "")`,
    45_000,
    "one player where there were two",
  );

  step("Organiser", "updates every player's figures before the auction");
  await organiser.click("Update figures");
  await organiser.waitForText("players' figures updated", 60_000);

  step(
    "Organiser",
    "names an owner who is on OpenScorer, and invites one who is not",
  );
  await part(organiser, "Teams");
  await organiser.click("Add owner", { nth: 3 });
  await organiser.waitForText(`Add an owner for ${WARRIORS}`);
  await organiser.fill("Email", OWNER.email);
  await organiser.click("Add owner", { within: "[role=dialog]" });
  await organiser.waitForText(OWNER.name, 30_000);
  await organiser.click("Add owner", { nth: 2 });
  await organiser.waitForText(`Add an owner for ${TITANS}`);
  await organiser.fill("Email", NEW_OWNER.email);
  await organiser.click("Add owner", { within: "[role=dialog]" });
  await organiser.waitForText("They are not on OpenScorer yet", 30_000);
  await shot(organiser, "05b-owner-invite");
  await organiser.click("Done", { exact: true });
  await organiser.waitForText(NEW_OWNER.email, 30_000);
  await organiser.waitForText("Not signed in yet", 30_000);

  // --------------------------------------------------------------- owners
  const owner = await open("owner");
  step(
    "Team owner",
    "signs in; the auctioneer's screen is not hers, the board is",
  );
  await signIn(owner, OWNER, `/tournaments/${T}/auction/run`);
  await owner.goto(RUN);
  await owner.waitForText(
    "Only the tournament's organisers can run its auction",
    120_000,
  );
  await owner.goto(BOARD);
  await owner.waitForText("The auction has not started", 120_000);

  step("Team owner", "stars the players she wants, on her phone alone");
  await owner.click("Still to come");
  for (const name of ["Aaron Green", "Carlos Rodriguez"]) {
    await owner.click(`Shortlist ${name}`);
  }
  await owner.waitForText("Your shortlist", 10_000);
  await owner.waitForText("2 to come", 10_000);
  await shot(owner, "05c-owner-shortlist", true);

  const newOwner = await open("new owner");
  step(
    "Invited owner",
    "signs in for the first time with the invited email and becomes an owner",
  );
  await signIn(newOwner, NEW_OWNER, `/tournaments/${T}/auction`);
  await newOwner.goto(BOARD);
  await newOwner.waitForText("The auction has not started", 120_000);
  await organiser.waitForText(NEW_OWNER.name, 60_000);

  step("Spectator", "opens the board without signing in");
  await visitor.goto(BOARD);
  await visitor.waitForText("The auction has not started", 120_000);

  // ---------------------------------------------------------- the bidding
  step("Organiser", "starts the auction and brings up the first player");
  await organiser.goto(RUN);
  await organiser.waitForText("Ready to start", 120_000);
  await organiser.click("Start the auction");
  await betweenPlayers(organiser);
  await bringUp(organiser, "Aaron Green");

  step(
    "Team owner",
    "sees the player's figures and what a win would leave, then bids",
  );
  await owner.waitForText("Bid 200 pts", 60_000);
  await owner.waitForText("On your shortlist", 10_000);
  await owner.waitForText("If you win this player at", 30_000);
  await owner.waitForText("Most you can bid", 30_000);
  await owner.waitForText("Strike rate", 30_000);
  await shot(owner, "06-owner-bid", true);
  await look();
  await owner.click("Bid 200 pts");
  await owner.waitForText("You hold the bid", 30_000);

  step(
    "Invited owner",
    "outbids her from his phone, though a bid from the room moves the price under the finger first",
  );
  await newOwner.waitForText("Bid 300 pts", 30_000);
  await organiser.waitForText(`Sold to ${WARRIORS} for 200 pts`, 30_000);
  await look();
  const lift = await fingerOn(newOwner, "Bid 300 pts");
  await organiser.click(THUNDER, { role: "button" });
  await newOwner.waitForText("Bid 400 pts", 30_000);
  await lift();
  await newOwner.waitForText("Now 400 pts. Tap again", 10_000);
  await shot(newOwner, "06a-price-moved");
  await look();
  await newOwner.click("Bid 400 pts");
  await newOwner.waitForText("You hold the bid", 30_000);

  await owner.waitFor(
    `document.querySelector('[aria-label="Your bid"]')?.innerText.includes("Outbid by ${TITANS} at 400 pts")`,
    30_000,
    "who outbid her, in her bar",
  );
  await shot(owner, "06b-owner-outbid");

  step("Spectator", "sees the bid arrive without reloading");
  await visitor.waitFor(
    `document.body.innerText.includes("400 pts") && document.body.innerText.includes("Held by")`,
    30_000,
    "the standing bid on the spectator's board",
  );
  await shot(visitor, "07-spectator-board", true);

  step("Organiser", "takes a bid called in the room, then sells");
  await organiser.waitForText(`Sold to ${TITANS} for 400 pts`, 30_000);
  await look();
  await organiser.click(THUNDER, { role: "button" });
  await organiser.waitForText(`Sold to ${THUNDER} for 500 pts`, 30_000);
  await shot(organiser, "08-auctioneer", true);
  await organiser.click(`Sold to ${THUNDER} for 500 pts`);
  await organiser.waitForText(`sold to ${THUNDER} for 500 pts`, 60_000);
  await owner.waitForText(`sold to ${THUNDER} for 500 pts`, 30_000);

  step(
    "Organiser",
    "brings up a player nobody bids for: the clock passes them by itself",
  );
  await bringUp(organiser);
  await organiser.waitForText("went unsold", 60_000);

  step(
    "Organiser",
    "sells one, takes the sale back with a key, and sells to the other bidder",
  );
  await bringUp(organiser);
  await organiser.click(STRIKERS, { role: "button" });
  await organiser.waitForText(`Sold to ${STRIKERS} for 200 pts`, 30_000);
  await organiser.click("Sold to ");
  await organiser.waitForText(`sold to ${STRIKERS} for 200 pts`, 60_000);
  // From the keyboard, as at a laptop beside the projector: U takes the
  // sale back, S sells.
  await organiser.press("u");
  await organiser.waitForText(`Sold to ${STRIKERS} for 200 pts`, 60_000);
  await look();
  await organiser.click(WARRIORS, { role: "button" });
  await organiser.waitForText(`Sold to ${WARRIORS} for 300 pts`, 30_000);
  await organiser.press("s");
  await organiser.waitForText(`sold to ${WARRIORS} for 300 pts`, 60_000);

  step("Organiser", "runs more players through, every team buying");
  for (const bidders of [
    [TITANS],
    [STRIKERS, WARRIORS],
    [THUNDER],
    [TITANS, STRIKERS],
    [WARRIORS],
  ]) {
    await lot(organiser, bidders);
  }

  step(
    "Organiser",
    "changes the rules from his screen between players, without a pause (amounts as money), then pauses and resumes",
  );
  await tool(organiser, "Change the rules");
  await organiser.waitForText("Auction rules");
  await rule(organiser, "Purse and base price", async () => {
    await organiser.click("Money", { role: "label" });
  });
  await organiser.press("Escape");
  await owner.waitForText("₹", 30_000);
  await shot(owner, "09-board-in-money", true);
  await betweenPlayers(organiser);
  await tool(organiser, "Pause");
  await organiser.waitForText("The auction is paused", 60_000);
  await organiser.click("Resume", { exact: true });
  await betweenPlayers(organiser);

  step("Organiser", "finishes the auction");
  await tool(organiser, "Finish the auction");
  await organiser.click("Finish", { exact: true });
  await organiser.waitForText("The auction has finished", 60_000);

  // ------------------------------------------------------------ afterwards
  step("Organiser", "records a trade, reading it back first");
  await organiser.goto(TAB);
  await organiser.waitForText("After the bidding", 120_000);
  await part(organiser, "Results");
  await organiser.click("Record a trade");
  await organiser.choose("Team", STRIKERS);
  await organiser.click("Alex Davis", { role: "label" });
  await organiser.eval(
    `(() => { const labels = [...document.querySelectorAll("label")].filter((l) => l.innerText.trim() === "Team"); document.getElementById(labels[1].htmlFor).focus(); })()`,
  );
  await organiser.press("Enter");
  await organiser.waitFor(
    `document.querySelector('[role="option"]')`,
    10_000,
    "the second team's options",
  );
  await organiser.press("Enter");
  await organiser.click("Record the trade");
  await organiser.waitForText("Record this trade?", 20_000);
  await shot(organiser, "10-trade-confirm", true);
  await organiser.click("Yes, record it");
  await organiser.waitForText("Trade recorded", 60_000);

  step(
    "Organiser",
    "copies the squads to the teams he runs, and is told which he does not",
  );
  await organiser.click("Copy squads to the teams");
  await organiser.click("Copy squads", { exact: true });
  await organiser.waitFor(
    `/added to squads|already match/.test(document.body.innerText)`,
    90_000,
    "squads copied",
  );
  await organiser.waitForText("Not copied: Riverside", 30_000);
  await shot(organiser, "11-tab-after", true);

  step(
    "Team owner",
    "runs the other club's teams and copies their squads herself",
  );
  await owner.goto(TAB);
  await owner.waitForText("Copy my team's squad", 120_000);
  await owner.click("Copy my team's squad");
  await owner.waitFor(
    `/added to squads|already match/.test(document.body.innerText)`,
    90_000,
    "her squads copied",
  );

  step(
    "Spectator",
    "reads the result: the board, the report and the big screen",
  );
  await visitor.goto(BOARD);
  await visitor.waitForText("Finished", 120_000);
  await visitor.size(1100, 1400, false);
  await visitor.goto(`${BOARD}/report`);
  await visitor.waitForText("Auction results", 120_000);
  // The report builds its PDF once the page is idle. Wait for it before
  // anything else: a full-page screenshot resizes the page under the
  // build and breaks it, and leaving mid-build logs an error of our own.
  await visitor.waitFor(
    `[...document.querySelectorAll("button")].some((b) => b.innerText.includes("Share PDF") && !b.disabled)`,
    60_000,
    "the report's PDF ready to share",
  );
  await shot(visitor, "12-report", true);
  await visitor.size(1920, 1080, false);
  await visitor.goto(`${BASE}/overlay/auction/${T}?bg=night`);
  await visitor.waitForText("Final squads", 60_000);
  await shot(visitor, "13-big-screen-squads");
}

let failed = false;
try {
  await main();
  console.log(`\nAll ${stepNo} steps went as expected. Screenshots: ${OUT}`);
} catch (err) {
  failed = true;
  console.error(
    `\nStep ${stepNo} did not go as expected:\n${err instanceof Error ? err.message.slice(0, 2000) : err}`,
  );
  for (const [i, page] of browsers.entries()) {
    const file = await page
      .shot(`failed-${i}`, { full: true })
      .catch(() => null);
    const at = await page.url().catch(() => "?");
    console.error(`  browser ${i}: ${at}${file ? `\n    ${file}` : ""}`);
  }
} finally {
  for (const page of browsers) {
    const errors = [...new Set(page.logs)].filter(
      (l) => !/React DevTools|favicon|Failed to load resource/.test(l),
    );
    if (errors.length)
      console.log(
        `\nbrowser errors:\n${errors
          .slice(-5)
          .map((l) => l.slice(0, 300))
          .join("\n")}`,
      );
    await page.close();
  }
}
process.exit(failed ? 1 : 0);
