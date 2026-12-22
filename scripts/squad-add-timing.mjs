#!/usr/bin/env node
/**
 * How long play waits while a scorer adds someone who is missing from the
 * squad: on the seeded live match, at the end of an over, a new name is
 * typed into the bowler picker, added, chosen and confirmed, and each wait
 * is timed. Then the same with the phone offline.
 *
 * Run against a production build on the emulators (`npm run build`,
 * `next start`, `./scripts/emulators.sh`, `npm run seed`):
 *
 *   node scripts/squad-add-timing.mjs --port 3021
 *   node scripts/squad-add-timing.mjs --port 3021 --latency 300
 *
 * --latency MS  each request and its answer are held this long (a phone
 *               on a weak signal; default 0)
 *
 * It changes the match's data: a seeded emulator only.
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
const LATENCY = Number(arg("--latency", "0"));
const SCORER = { email: "john.smith@email.com", name: "John Smith" };

const DIALOG = `[...document.querySelectorAll("[role=dialog] h2")].some((h) => /Choose the bowler/.test(h.innerText))`;
const nameOf = `(el) => (el.getAttribute("aria-label") || el.innerText || "").replace(/\\s+/g, " ").trim()`;
/** The "Add <name>" button of the picker, when it can be pressed. */
const addButton = (/** @type {string} */ name) =>
  `[...document.querySelectorAll("[role=dialog] button")].find((b) => b.offsetParent !== null && !b.disabled && (${nameOf})(b).includes("Add “${name}”")) ?? null`;
/** The picker's row for `name`, once it is the one chosen. */
const chosen = (/** @type {string} */ name) =>
  `!![...document.querySelectorAll("[role=dialog] [role=radio]")].find((r) => r.getAttribute("aria-checked") === "true" && (${nameOf})(r).startsWith(${JSON.stringify(name)}))`;
const SAVING = `!!document.querySelector('[data-save-state="saving"]') || /Not saved|Saving…/.test(document.body.innerText)`;

/**
 * @param {import("./lib/browser-driver.mjs").Page} page
 * @param {string} name the new bowler
 * @param {boolean} offline
 */
async function addBowler(page, name, offline) {
  // Two legal balls end the seeded over; the bowler dialog follows.
  for (let i = 0; i < 6 && !(await page.eval(DIALOG)); i++) {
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
    await page.sleep(500);
  }
  const typed = Date.now();
  await page.fill("Search or add a bowler", name);
  let taps = 1;
  // "Add <name>" can be pressed (it waits for the search of who exists).
  try {
    await page.waitFor(`!!(${addButton(name)})`, 15_000, `Add “${name}”`);
  } catch {
    const why = await page.eval(
      `[...document.querySelectorAll("[role=dialog] p")].map((p) => p.innerText).filter((t) => /connection|offline|needs/i.test(t)).join(" | ")`,
    );
    return { ok: false, why: why || "the Add button never came" };
  }
  const offered = Date.now() - typed;
  const tapped = Date.now();
  await page.eval(`(${addButton(name)}).click()`);
  taps += 1;
  await page.waitFor(chosen(name), 60_000, `${name} chosen in the list`);
  const chosenAfter = Date.now() - tapped;
  await page.click("Confirm:");
  taps += 1;
  await page.waitFor(`!(${DIALOG})`, 60_000, "the dialog closed");
  const playOn = Date.now() - typed;
  // And a ball by the new bowler shows.
  const before = await page.eval(
    `(() => { const m = document.body.innerText.match(/\\b(\\d{1,3})\\/(\\d{1,2})\\b/); return m ? Number(m[1]) : null; })()`,
  );
  await page.click("1 run", { exact: true });
  await page.sleep(300);
  const after = await page.eval(
    `(() => { const m = document.body.innerText.match(/\\b(\\d{1,3})\\/(\\d{1,2})\\b/); return m ? Number(m[1]) : null; })()`,
  );
  return {
    ok: true,
    offered,
    chosenAfter,
    playOn,
    taps,
    scored: after === before + 1,
  };
}

async function main() {
  const page = await launch({
    shots: join(tmpdir(), "openscorer-squad-add-timing"),
  });
  let bad = 0;
  try {
    await signInWithEmulator(page, BASE, SCORER, `/matches/${MATCH}/score`);
    await page.size(390, 844, true);
    await page.waitForText("Undo", 120_000);
    await page.sleep(2500);
    if (LATENCY > 0) {
      await page.cdp("Network.enable");
      await page.cdp("Network.emulateNetworkConditions", {
        offline: false,
        latency: LATENCY,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
    } else {
      await page.cdp("Network.enable");
    }
    for (const [label, name, offline] of /** @type {const} */ ([
      ["online", `Zed Newman ${Date.now() % 1000}`, false],
      ["offline", `Yan Offline ${Date.now() % 1000}`, true],
    ])) {
      const r = await addBowler(page, name, offline);
      if (!r.ok) {
        bad += 1;
        console.log(`BAD ${label.padEnd(8)} could not add: ${r.why}`);
      } else {
        if (!r.scored) bad += 1;
        console.log(
          `${r.scored ? "ok " : "BAD"} ${label.padEnd(8)} "Add" offered after ${r.offered} ms; chosen ${r.chosenAfter} ms after the tap; play on ${r.playOn} ms after typing (${r.taps} taps)${r.scored ? "" : "; the next ball did not show"}`,
        );
      }
      if (offline) {
        // Back online: what was added without signal must reach the server.
        await page.cdp("Network.emulateNetworkConditions", {
          offline: false,
          latency: LATENCY,
          downloadThroughput: -1,
          uploadThroughput: -1,
        });
        if (r.ok) {
          try {
            await page.waitFor(`!(${SAVING})`, 60_000, "the queue sent");
            await page.goto(`${BASE}/matches/${MATCH}/score`);
            await page.waitForText("Undo", 60_000);
            await page.sleep(1500);
            const there = await page.eval(
              `document.body.innerText.includes(${JSON.stringify(name)})`,
            );
            console.log(
              there
                ? `ok  ${label.padEnd(8)} after a reload ${name} is the bowler: the server has them`
                : `BAD ${label.padEnd(8)} after a reload ${name} is not there`,
            );
            if (!there) bad += 1;
          } catch (err) {
            bad += 1;
            console.log(
              `BAD ${label.padEnd(8)} ${err instanceof Error ? err.message.split("\n")[0] : err}`,
            );
          }
        }
      }
    }
  } finally {
    await page.close();
  }
  process.exit(bad ? 1 : 0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
