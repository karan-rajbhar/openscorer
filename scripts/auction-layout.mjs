#!/usr/bin/env node
/**
 * Looks at every screen and dialog of the auction for text that does not
 * stay inside what holds it: outside its card or button, off the side of
 * the screen, or cut off with no ellipsis. It runs an auction with the
 * longest names and the largest amounts a league would have, and measures
 * each screen at phone, tablet and desktop widths in a real browser.
 *
 *   npm run emulators            (terminal 1)
 *   npm run seed                 (fresh demo data: the check starts from it)
 *   npm run dev:no-tunnel        (terminal 2; or `next start` on a build)
 *   node scripts/auction-layout.mjs [--port 3005] [--out <dir>]
 *
 * Every finding is printed with the screen, the width, the words and what
 * holds them, and a close-up is saved in <out>. Exit code 1 if any.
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
const OUT = arg("--out", join(tmpdir(), "auction-layout"));

// The seeded tournament and people (firebase/seed/data.json).
const T = "850e8400-e29b-41d4-a716-446655440003";
const ORGANISER = { email: "john.smith@email.com", name: "John Smith" };
const OWNER = { email: "sarah.johnson@email.com", name: "Sarah Johnson" };
const STRIKERS = "Metropolitan Strikers";
const THUNDER = "Metropolitan Thunder";
const TITANS = "Riverside Titans";
const WARRIORS = "Riverside Warriors";

// The longest things a league would type.
const LONG_NAME = "Thiruvenkatachari Balasubramaniam Krishnamoorthy Iyengar";
const ONE_WORD = "Wolfeschlegelsteinhausenbergerdorff";
const LISTED = "Venkatanarasimharajuvaripeta Subrahmanyeswara";
const CATEGORY = "Marquee overseas all-rounders";
const REGISTRANT = "Bartholomew Maximilian Fitzgerald-Montgomery the Third Jr";
const NOTE =
  "Opening bat and part-time wicketkeeper, free every Sunday except the first of the month. Stats: https://example.com/players/bartholomew-maximilian-fitzgerald-montgomery/career-summary?season=2026";
const LONG_EMAIL =
  "a.very.long.email.address.for.the.team.owner@cricket.example.com";

const TAB = `${BASE}/tournaments/${T}?tab=auction`;
const BOARD = `${BASE}/tournaments/${T}/auction`;
const RUN = `${BOARD}/run`;
/** Phones small and usual, a tablet, a laptop, a desktop. */
const WIDTHS = [320, 360, 412, 768, 1280, 1440];
const sleep = (/** @type {number} */ ms) =>
  new Promise((r) => setTimeout(r, ms));

/** @type {Page[]} */
const browsers = [];
async function open() {
  const page = await launch({ shots: OUT });
  browsers.push(page);
  await page.size(412, 880, true);
  return page;
}

/** @type {Array<{ screen: string, width: number, kind: string, text: string, where: string, by: number }>} */
const findings = [];
let screens = 0;

/**
 * Measures the screen as it stands at each width, and puts the phone back.
 * @param {Page} page
 * @param {string} screen a name for what is on show
 * @param {{ widths?: number[], height?: number }} [options]
 */
async function check(page, screen, { widths = WIDTHS, height = 900 } = {}) {
  screens += 1;
  let bad = 0;
  for (const width of widths) {
    await page.size(width, height, width < 700);
    // Every fold open: what it holds is measured too.
    await page.eval(
      `document.querySelectorAll("details").forEach((d) => { d.open = true; })`,
    );
    await sleep(350);
    const spills = await page.spills();
    for (const [i, spill] of spills.entries()) {
      bad += 1;
      findings.push({ screen, width, ...spill });
      console.log(
        `   ${screen} at ${width}: ${spill.kind} by ${spill.by}px: "${spill.text}"\n      in ${spill.where}`,
      );
      if (i < 3) {
        await page.shot(`spill-${screen}-${width}-${i + 1}`, {
          clip: spill.box,
        });
      }
    }
    if (width === 360 || width === 1280) {
      // From the top, unless a dialog is open over the page.
      await page.eval(
        `void (document.querySelector("[role=dialog]") || window.scrollTo(0, 0))`,
      );
      await page.shot(`${screen}-${width}`);
    }
  }
  console.log(`${bad === 0 ? "ok " : "BAD"} ${screen}`);
  await page.size(412, 880, true);
  await sleep(200);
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
  // As long as a person looks: what has just changed takes no tap yet
  // (`src/lib/auction/aim.ts`).
  await sleep(800);
}

/**
 * One player from the block to a team (the last bidder), or unsold.
 * @param {Page} page
 * @param {string[]} bidders
 * @param {string} [player] whom to bring up; the next one otherwise
 */
async function lot(page, bidders, player) {
  await bringUp(page, player);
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

/** @param {Page} page @param {string} name */
async function addByName(page, name) {
  await page.fill("Search players", name);
  await page.waitFor(
    `[...document.querySelectorAll("button")].some((b) => b.innerText.includes("as a new player") && !b.disabled)`,
    45_000,
    "the new-player button",
  );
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
  const organiser = await open();
  await signInWithEmulator(
    organiser,
    BASE,
    ORGANISER,
    `/tournaments/${T}?tab=auction`,
  );
  await organiser.size(412, 880, true);
  await organiser.goto(TAB);
  await organiser.waitForText("Run a player auction", 120_000);
  await check(organiser, "tab-before-setup");
  await organiser.click("Set up the auction");
  await organiser.waitForText("Not started", 60_000);

  // Rules: money, in crores, with a long category name.
  await part(organiser, "Rules");
  await rule(organiser, "Squad size", async () => {
    await organiser.fill("Smallest squad", "2");
    await organiser.fill("Largest squad", "4");
    await check(organiser, "rules-squads");
  });
  await rule(organiser, "Purse and base price", async () => {
    await organiser.click("Money", { role: "label" });
    await organiser.fill("Purse per team", "100000000");
    await organiser.fill("Base price", "2000000");
    await check(organiser, "rules-money");
  });
  // Bigger steps at higher prices, worked out from a step of five lakh.
  await rule(organiser, "Bid steps", async () => {
    await organiser.click("Same step every time", { role: "label" });
    await organiser.fill("Each bid adds", "500000");
    await organiser.click("Bigger steps at higher prices", { role: "label" });
    await organiser.waitForText("From the base price, bids go");
    await check(organiser, "rules-steps");
    // A mistake, said under its field.
    await organiser.fill("Each bid adds", "0");
    await organiser.click("Save", { exact: true });
    await organiser.waitForText("A bid step is a whole amount above 0");
    await check(organiser, "rules-steps-mistake");
    await organiser.fill("Each bid adds", "500000");
  });
  await rule(organiser, "Who bids", async () => {
    await organiser.click("Team owners may bid from their own phones", {
      role: "label",
    });
    await organiser.fill("Clock for each bid", "120");
    await check(organiser, "rules-bids");
  });
  await organiser.waitForText("Owners bid from their own phones", 30_000);
  await check(organiser, "tab-rules-set");

  // A category with a long name, on its own section of the tab.
  await part(organiser, "Categories");
  await organiser.click("Add category");
  await organiser.fill("Category name", CATEGORY);
  await organiser.fill("Most per team", "1");
  await check(organiser, "category-form");
  await organiser.click("Save category");
  // The rules say it once it is saved.
  await part(organiser, "Rules");
  await organiser.waitForText(CATEGORY, 30_000);

  // The pool: four squads, long names typed, and a pasted list.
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
    await organiser.click("Done", { exact: true });
  }
  await organiser.click("Add players", { exact: true });
  await check(organiser, "add-dialog");
  await addByName(organiser, LONG_NAME);
  await check(organiser, "add-dialog-long-name");
  await organiser.click("as a new player");
  await organiser.waitForText("added to the pool as a new player", 45_000);
  await addByName(organiser, ONE_WORD);
  await check(organiser, "add-dialog-one-long-word");
  await organiser.click("as a new player");
  await organiser.waitFor(
    `document.querySelector('[aria-label="Search players"]').value === ""`,
    45_000,
    "the second new player added",
  );
  // One new, two who are in the pool, and one who may be one of them.
  await organiser.click("Paste a list of names");
  await organiser.fill(
    "One name on each line",
    `1. ${LISTED}\n2. Aaron Green\n3. ${ONE_WORD}\n4. Aaron`,
  );
  await check(organiser, "add-dialog-paste");
  await organiser.click("Check 4 names");
  await organiser.waitForText("1 to decide", 60_000);
  await check(organiser, "add-dialog-list");
  await organiser.click("Decide 1 name");
  await check(organiser, "add-dialog-who");
  await organiser.click("Leave them out");
  await sleep(800);
  await organiser.click("Add 1 player");
  await organiser.waitForText("1 player added to the pool", 60_000);
  await organiser.click("Done", { exact: true });

  await organiser.click(`${LONG_NAME}: category, price and more`);
  await organiser.waitForText("Place in a team");
  await organiser.choose("Category", CATEGORY);
  await check(organiser, "player-dialog");
  await organiser.click("Save", { exact: true, within: "[role=dialog]" });
  await organiser.waitForText(CATEGORY, 20_000);
  // Players put in it from the category itself.
  await part(organiser, "Categories");
  await organiser.click(CATEGORY, { role: "summary" });
  await organiser.click(`Add players to ${CATEGORY}`);
  await check(organiser, "category-picker");
  await organiser.fill(`Find a player to put in ${CATEGORY}`, "Venkat");
  await organiser.click(LISTED, {
    within: "section[aria-labelledby=auction-categories]",
  });
  await check(organiser, "category-picker-ticked");
  await organiser.click(`Put 1 player in ${CATEGORY}`);
  await organiser.waitForText(`1 player put in ${CATEGORY}`, 20_000);
  await check(organiser, "tab-categories");
  await part(organiser, "Players");
  await organiser.click(`${ONE_WORD}: category, price and more`);
  await organiser.click("Place in a team");
  await check(organiser, "place-dialog");
  await organiser.choose("Team", STRIKERS);
  await organiser.click("Place player");
  await organiser.waitForText("1 placed", 30_000);

  // Registration: the link, a long registration, its review.
  await part(organiser, "Registration");
  await organiser.click("Open registration");
  await organiser.waitForText("Close registration", 30_000);
  await check(organiser, "tab-registration-open");
  const visitor = await open();
  await visitor.goto(`${BOARD}/register`);
  await visitor.waitForText("Your name", 120_000);
  await visitor.fill("Your name", REGISTRANT);
  await visitor.click("Bowler", { role: "label" });
  await visitor.fill("Note", NOTE);
  await check(visitor, "register-form");
  await visitor.click("Register", { within: "form" });
  await visitor.waitFor(
    `/Sent\\.|will add you/.test(document.body.innerText)`,
    30_000,
    "the registration's confirmation",
  );
  await check(visitor, "register-sent");
  await organiser.click("Refresh");
  await organiser.waitForText(REGISTRANT.slice(0, 30), 30_000);
  await check(organiser, "tab-registrations");
  await organiser.click(`Review ${REGISTRANT}`);
  await sleep(400);
  await check(organiser, "registration-review");
  await organiser.click("Add as a new player");
  await organiser.waitFor(
    `!document.body.innerText.includes("Add as a new player")`,
    45_000,
    "the registration approved",
  );

  // The registered player may be someone on OpenScorer: the merge, looked
  // at in both its steps, and left.
  await part(organiser, "Players");
  await organiser.click(`${REGISTRANT}: category, price and more`);
  await organiser.click("Already on OpenScorer?");
  await sleep(1500);
  await check(organiser, "merge-dialog-search");
  await organiser.fill("Search players", "Ryan");
  await organiser.click(`Ryan Martinez: merge ${REGISTRANT} into them`);
  await organiser.waitForText("This cannot be undone");
  await check(organiser, "merge-dialog-confirm");
  await organiser.click("Back", { exact: true });
  await organiser.click("Cancel", { exact: true });

  // Owners: one on OpenScorer, one invited by a long email.
  await part(organiser, "Teams");
  await organiser.click("Add owner", { nth: 3 });
  await organiser.waitForText(`Add an owner for ${WARRIORS}`);
  await organiser.fill("Email", OWNER.email);
  await check(organiser, "owner-dialog");
  await organiser.click("Add owner", { within: "[role=dialog]" });
  await organiser.waitForText(OWNER.name, 30_000);
  await organiser.click("Add owner", { nth: 2 });
  await organiser.waitForText(`Add an owner for ${TITANS}`);
  await organiser.fill("Email", LONG_EMAIL);
  await organiser.click("Add owner", { within: "[role=dialog]" });
  await organiser.waitForText("They are not on OpenScorer yet", 30_000);
  await check(organiser, "owner-invited-dialog");
  await organiser.click("Done", { exact: true });
  await organiser.waitForText("Not signed in yet", 30_000);
  await check(organiser, "tab-ready");
  await part(organiser, "Players");
  await check(organiser, "tab-players");

  // The auctioneer's screen, the owner's phone and the board, mid-bid.
  const owner = await open();
  await signInWithEmulator(owner, BASE, OWNER, `/tournaments/${T}/auction`);
  await owner.size(412, 880, true);
  await owner.goto(BOARD);
  await owner.waitForText("The auction has not started", 120_000);
  await check(owner, "board-before-start");
  await owner.click("Still to come");
  await owner.click(`Shortlist ${LONG_NAME}`);
  await owner.waitForText("Your shortlist", 10_000);
  await owner.click("Your shortlist");
  await check(owner, "board-owner-shortlist");

  await organiser.goto(RUN);
  await organiser.waitForText("Ready to start", 120_000);
  await check(organiser, "run-ready");
  await organiser.click("Start the auction");
  await betweenPlayers(organiser);
  await check(organiser, "run-between-players");
  await bringUp(organiser, LONG_NAME);
  await check(organiser, "run-on-the-block");
  await owner.waitForText("Bid ", 60_000);
  await check(owner, "board-owner-may-bid");
  await organiser.click(TITANS, { role: "button" });
  await organiser.waitForText(`Sold to ${TITANS}`, 30_000);
  await check(organiser, "run-bid-standing");
  await organiser.click("Other amount");
  await sleep(400);
  await check(organiser, "run-another-amount");
  await organiser.press("Escape");
  await owner.waitForText(TITANS, 30_000);
  await check(owner, "board-owner-outbid");
  await visitor.goto(BOARD);
  await visitor.waitForText(LONG_NAME.slice(0, 20), 120_000);
  await check(visitor, "board-live");
  await organiser.click("Sold to ");
  await betweenPlayers(organiser);
  await check(organiser, "run-after-a-sale");
  await check(visitor, "board-after-a-sale");

  // A player with figures: the card's tiles, the fold, and the owner's
  // table of what a win would leave, with crores in it.
  await bringUp(organiser, "Ryan Martinez");
  await organiser.click(THUNDER, { role: "button" });
  await organiser.waitForText(`Sold to ${THUNDER}`, 30_000);
  await check(organiser, "run-player-with-figures");
  await owner.waitForText("If you win this player at", 60_000);
  await check(owner, "board-owner-figures");
  await organiser.click("Sold to ");
  await betweenPlayers(organiser);

  await lot(organiser, [THUNDER, WARRIORS], LISTED);
  await lot(organiser, [THUNDER]);
  await lot(organiser, [STRIKERS]);
  await lot(organiser, []);
  await lot(organiser, [WARRIORS, TITANS]);
  await check(visitor, "board-several-sold");
  await organiser.click("Auction tools");
  await sleep(300);
  await check(organiser, "run-tools-open");
  await organiser.click("Big screen", { exact: true });
  await sleep(300);
  await check(organiser, "run-big-screen");
  await organiser.press("Escape");
  await tool(organiser, "Pause");
  await organiser.waitForText("The auction is paused", 60_000);
  await check(organiser, "run-paused");
  await check(visitor, "board-paused");
  await organiser.click("Resume", { exact: true });
  await betweenPlayers(organiser);
  await tool(organiser, "Finish the auction");
  await sleep(300);
  await check(organiser, "run-finish-confirm");
  await organiser.click("Finish", { exact: true });
  await organiser.waitForText("The auction has finished", 60_000);
  await check(organiser, "run-finished");

  // Afterwards: the tab, a trade read back, the board.
  await organiser.goto(TAB);
  await organiser.waitForText("After the bidding", 120_000);
  await check(organiser, "tab-finished");
  await part(organiser, "Results");
  await organiser.click("Record a trade");
  await organiser.choose("Team", TITANS);
  await organiser.click(LONG_NAME, { role: "label" });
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
  await sleep(300);
  await check(organiser, "trade-dialog");
  await organiser.click("Record the trade");
  await organiser.waitForText("Record this trade?", 20_000);
  await check(organiser, "trade-read-back");
  await organiser.click("Yes, record it");
  await organiser.waitForText("Trade recorded", 60_000);
  await check(organiser, "tab-after-a-trade");

  await visitor.goto(BOARD);
  await visitor.waitForText("Finished", 120_000);
  await check(visitor, "board-finished");
  await owner.goto(TAB);
  await owner.waitForText("Copy my team's squad", 120_000);
  await check(owner, "tab-as-a-team-owner");

  // The big screen is a fixed canvas: a hall projector and a stream.
  const canvases = { widths: [1280, 1920], height: 1080 };
  await visitor.size(1920, 1080, false);
  await visitor.goto(`${BASE}/overlay/auction/${T}?bg=night`);
  await visitor.waitForText("Final squads", 60_000);
  await check(visitor, "big-screen-final-squads", canvases);
  for (const state of [
    "bidding",
    "nobid",
    "paused",
    "sold",
    "unsold",
    "purses",
    "squads",
    "waiting",
  ]) {
    await visitor.goto(`${BASE}/overlay/auction/demo?state=${state}&bg=night`);
    await sleep(1500);
    await check(visitor, `big-screen-demo-${state}`, canvases);
  }
}

let failed = false;
try {
  await main();
} catch (err) {
  failed = true;
  console.error(
    `\nThe check stopped:\n${err instanceof Error ? err.message.slice(0, 2000) : err}`,
  );
  for (const [i, page] of browsers.entries()) {
    const file = await page
      .shot(`stopped-${i}`, { full: true })
      .catch(() => null);
    const at = await page.url().catch(() => "?");
    console.error(`  browser ${i}: ${at}${file ? `\n    ${file}` : ""}`);
  }
} finally {
  for (const page of browsers) await page.close();
}
console.log(
  findings.length === 0
    ? `\n${screens} screens measured: all text stays inside what holds it.`
    : `\n${screens} screens measured, ${findings.length} findings. Close-ups: ${OUT}`,
);
process.exit(failed || findings.length > 0 ? 1 : 0);
