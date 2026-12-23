#!/usr/bin/env node
/**
 * The scorer's own players, offered before a name is typed: on the seeded
 * live match the bowler picker must list them the moment its search box is
 * touched, add one with a tap (with signal and without), and the team
 * page must add several ticked off the list in one request. Each wait is
 * timed, and each screen is checked for text leaving its box.
 *
 * Run against a production build on the emulators (`npm run build`,
 * `next start`, `./scripts/emulators.sh`, `npm run seed`):
 *
 *   node scripts/squad-regulars.mjs --port 3021
 *
 * It changes the seeded data: a seeded emulator only.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./lib/browser-driver.mjs";
import { signInWithEmulator } from "./lib/emulator-sign-in.mjs";

const argv = process.argv.slice(2);
/** @param {string} name @param {string} fallback */
const arg = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 ? (argv[at + 1] ?? fallback) : fallback;
};
const BASE = `http://localhost:${arg("--port", "3000")}`;
const MATCH = arg("--match", "950e8400-e29b-41d4-a716-446655440003");
/** A team the seeded scorer made, with room in its squad. */
const TEAM = arg("--team", "750e8400-e29b-41d4-a716-446655440003");
const SCORER = { email: "john.smith@email.com", name: "John Smith" };

const DIALOG = `[...document.querySelectorAll("[role=dialog] h2")].some((h) => /Choose the bowler/.test(h.innerText))`;
const nameOf = `(el) => (el.getAttribute("aria-label") || el.innerText || "").replace(/\\s+/g, " ").trim()`;
const SAVING = `!!document.querySelector('[data-save-state="saving"]') || /Not saved|Saving…/.test(document.body.innerText)`;
/** The rows of the "Your players" group now on screen. */
const YOURS = `[...document.querySelectorAll('[role=dialog] [role=group][aria-label="Your players"] button')].filter((b) => b.offsetParent !== null).map((b) => (${nameOf})(b))`;
const chosen = (/** @type {string} */ name) =>
  `!![...document.querySelectorAll("[role=dialog] [role=radio]")].find((r) => r.getAttribute("aria-checked") === "true" && (${nameOf})(r).startsWith(${JSON.stringify(name)}))`;
const SCORE = `(() => { const m = document.body.innerText.match(/\\b(\\d{1,3})\\/(\\d{1,2})\\b/); return m ? Number(m[1]) : null; })()`;

let bad = 0;
/** @param {boolean} ok @param {string} line */
const say = (ok, line) => {
  if (!ok) bad += 1;
  console.log(`${ok ? "ok " : "BAD"} ${line}`);
};

/** @param {import("./lib/browser-driver.mjs").Page} page @param {string} what */
async function noSpills(page, what) {
  const spills = await page.spills();
  say(
    spills.length === 0,
    `${what}: ${spills.length === 0 ? "no text out of its box" : spills.map((s) => `${s.kind} "${s.text.slice(0, 30)}"`).join("; ")}`,
  );
}

/**
 * A finger on the element (a real pointer event, so it takes focus as it
 * does on a phone; a scripted `focus()` does not in a window without it).
 * @param {import("./lib/browser-driver.mjs").Page} page
 * @param {string} selector
 */
async function tap(page, selector) {
  const at = await page.eval(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  for (const type of ["mousePressed", "mouseReleased"]) {
    await page.cdp("Input.dispatchMouseEvent", {
      type,
      x: at.x,
      y: at.y,
      button: "left",
      clickCount: 1,
    });
  }
}

/**
 * One of the scorer's own players made the bowler from the picker.
 * @param {import("./lib/browser-driver.mjs").Page} page
 * @param {boolean} offline
 */
async function pickRegular(page, offline) {
  const label = offline ? "no signal" : "signal   ";
  for (let i = 0; i < 8 && !(await page.eval(DIALOG)); i++) {
    await page.click("1 run", { exact: true });
    await page.sleep(900);
  }
  await page.waitFor(DIALOG, 20_000, "the bowler dialog");
  await page.waitFor(`!(${SAVING})`, 30_000, "the over saved");
  if (offline) {
    await page.cdp("Network.emulateNetworkConditions", {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await page.sleep(400);
  }
  const touched = Date.now();
  await tap(page, "[role=dialog] input[type=search]");
  await page.waitFor(`(${YOURS}).length > 0`, 5_000, "Your players");
  const listed = Date.now() - touched;
  /** @type {string[]} */
  const rows = await page.eval(YOURS);
  say(
    rows.length > 0,
    `${label} "Your players" listed ${listed} ms after the search box was touched, nothing typed: ${rows.map((r) => r.replace(/^Add (.+?) to .*$/, "$1")).join(", ")}`,
  );
  if (!offline) {
    await page.shot("picker-your-players");
    await noSpills(page, "bowler picker at 390 px");
  }
  const name = (rows[0] ?? "").replace(/^Add (.+?) to .*$/, "$1");
  const tapped = Date.now();
  await page.eval(
    `[...document.querySelectorAll('[role=dialog] [role=group][aria-label="Your players"] button')].find((b) => b.offsetParent !== null).click()`,
  );
  await page.waitFor(chosen(name), 30_000, `${name} chosen in the list`);
  const chosenAfter = Date.now() - tapped;
  await page.click("Confirm:");
  await page.waitFor(`!(${DIALOG})`, 30_000, "the dialog closed");
  const before = await page.eval(SCORE);
  await page.click("1 run", { exact: true });
  await page.sleep(300);
  const after = await page.eval(SCORE);
  say(
    after === before + 1,
    `${label} ${name}: chosen ${chosenAfter} ms after one tap, and their first ball shows`,
  );
  if (offline) {
    await page.cdp("Network.emulateNetworkConditions", {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await page.waitFor(`!(${SAVING})`, 60_000, "the queue sent");
    await page.goto(`${BASE}/matches/${MATCH}/score`);
    await page.waitForText("Undo", 60_000);
    await page.sleep(1500);
    say(
      await page.eval(
        `document.body.innerText.includes(${JSON.stringify(name)})`,
      ),
      `${label} after a reload ${name} is the bowler: the server has them`,
    );
  }
}

/** @param {import("./lib/browser-driver.mjs").Page} page */
async function tickSeveral(page) {
  const openSquad = async () => {
    await page.goto(`${BASE}/teams/${TEAM}`);
    await page.waitForText("Squad", 60_000);
    await page.sleep(1200);
    await page.click("Squad", { exact: true });
    await page.waitForText("Add player", 30_000);
  };
  await openSquad();
  const TICKS = `[...document.querySelectorAll('[role=dialog] [role=group][aria-label="Your players"] button')]`;
  for (const width of [320, 390]) {
    await page.size(width, 844, true);
    await page.click("Add player");
    await page.waitFor(`(${TICKS}).length > 0`, 15_000, "the tick list");
    await page.sleep(300);
    if (width === 390) break;
    await noSpills(page, `team page tick list at ${width} px`);
    await page.press("Escape");
    await page.sleep(400);
  }
  const offered = await page.eval(`(${TICKS}).length`);
  const squadBefore = await page.eval(
    `(() => { const m = document.body.innerText.match(/(\\d+) players?/); return m ? Number(m[1]) : null; })()`,
  );
  await page.eval(`(${TICKS}).slice(0, 3).forEach((b) => b.click())`);
  await page.sleep(200);
  await page.shot("team-tick-list");
  await noSpills(page, "team page tick list at 390 px");
  const tapped = Date.now();
  await page.click("Add 3 players to");
  await page.waitFor(
    `/Added: /.test(document.querySelector("[role=dialog]")?.innerText ?? "")`,
    30_000,
    "the three added",
  );
  const took = Date.now() - tapped;
  const left = await page.eval(`(${TICKS}).length`);
  say(
    left === offered - 3,
    `team page: ${offered} of the user's players offered; 3 ticked and added in one request, ${took} ms; ${left} still offered, the box still open`,
  );
  await page.click("Done", { exact: true });
  await page.sleep(1500);
  await openSquad();
  const squadAfter = await page.eval(
    `(() => { const m = document.body.innerText.match(/(\\d+) players?/); return m ? Number(m[1]) : null; })()`,
  );
  say(
    squadBefore !== null && squadAfter === squadBefore + 3,
    `team page: the squad went from ${squadBefore} to ${squadAfter} players`,
  );
}

async function main() {
  const page = await launch({
    shots: join(tmpdir(), "openscorer-squad-regulars"),
  });
  try {
    await signInWithEmulator(page, BASE, SCORER, `/matches/${MATCH}/score`);
    await page.size(390, 844, true);
    await page.waitForText("Undo", 120_000);
    await page.sleep(2500);
    await page.cdp("Network.enable");
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    const mine = await page.eval(
      `fetch("/api/players/mine").then((r) => r.json()).then((b) => b.players.length)`,
    );
    say(mine > 0, `the server lists ${mine} players of the scorer's own teams`);
    await pickRegular(page, false);
    await pickRegular(page, true);
    await tickSeveral(page);
  } catch (err) {
    bad += 1;
    console.log(
      `BAD ${err instanceof Error ? err.message.split("\n")[0] : err}`,
    );
    await page.shot("failed").catch(() => undefined);
  } finally {
    await page.close();
  }
  process.exit(bad ? 1 : 0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
