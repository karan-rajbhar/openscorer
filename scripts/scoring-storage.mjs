#!/usr/bin/env node
/**
 * Scoring on a phone whose storage is in a bad way: the scoring screen of
 * the seeded live match is opened, a ball is scored and the page loaded
 * again, each time with the device's storage broken a different way. In
 * every one the screen must open promptly, the ball must show at once and
 * the server must have it.
 *
 *   full-copies  localStorage full of other matches' copies (12 Dec 2026:
 *                picks showed, were never queued, so never sent)
 *   full-other   localStorage full of what the app cannot free
 *   idb-hang     the app's IndexedDB never answers (an iPhone back from
 *                the background)
 *   idb-refused  the app's IndexedDB cannot be opened (site data blocked)
 *   idb-all      no IndexedDB on the phone answers, Firebase's own neither:
 *                its client cannot start, so nothing that goes through it
 *                (the browser's own check of who may score) gets an answer.
 *                A scorer who is signed in must still score: who they are
 *                comes from the session cookie, and whether they may score
 *                from the server, with the scoring state.
 *
 * Run against a production build on the emulators (`npm run build`,
 * `next start`, `./scripts/emulators.sh`, `npm run seed`):
 *
 *   node scripts/scoring-storage.mjs --port 3021
 *   node scripts/scoring-storage.mjs --port 3021 --only idb-hang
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
const ONLY = arg("--only", "");
/** The screen must be ready to score within this (a healthy one: 1 to 2 s). */
const OPEN_BUDGET_MS = Number(arg("--open-budget", "5000"));
const SCORER = { email: "john.smith@email.com", name: "John Smith" };

/** Fills localStorage to the brim with entries named `prefix<n>`. */
const fill = (
  /** @type {string} */ prefix,
  /** @type {string} */ value,
) => `(() => {
  const big = ${value};
  let n = 0;
  try { for (;;) { localStorage.setItem(${JSON.stringify(prefix)} + n, big); n++; } } catch {}
  // To the last characters, so that nothing more fits.
  for (const size of [10000, 1000, 100, 10, 1]) {
    try { for (let i = 0; ; i++) localStorage.setItem("fill_" + size + "_" + i, "x".repeat(size)); } catch {}
  }
  return n;
})()`;

/** @type {Array<{ name: string, what: string, before?: string, onLoad?: string }>} */
const VARIANTS = [
  {
    name: "full-copies",
    what: "localStorage full of other matches' copies",
    // As the scoring screen kept them, saved a minute ago.
    before: fill(
      "cric_match_cache_other-match-",
      `JSON.stringify({ match: { id: "x", pad: "x".repeat(200000) }, cachedAt: Date.now() - 60000 })`,
    ),
  },
  {
    name: "full-other",
    what: "localStorage full of what the app cannot free",
    before: fill("not_the_apps_", `"x".repeat(200000)`),
  },
  {
    name: "idb-hang",
    what: "the app's IndexedDB never answers",
    // A real request whose events nobody is allowed to hear.
    onLoad: `(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...rest) {
        if (name !== "openscorer-device") return open.call(this, name, ...rest);
        const request = open.call(this, "never-" + Math.random());
        request.addEventListener = () => undefined;
        return request;
      };
    })()`,
  },
  {
    name: "idb-all",
    what: "no IndexedDB on the phone answers (Firebase's neither)",
    onLoad: `(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function () {
        const request = open.call(this, "never-" + Math.random());
        request.addEventListener = () => undefined;
        Object.defineProperty(request, "onsuccess", { set() {}, get() { return null; } });
        Object.defineProperty(request, "onerror", { set() {}, get() { return null; } });
        Object.defineProperty(request, "onupgradeneeded", { set() {}, get() { return null; } });
        return request;
      };
    })()`,
  },
  {
    name: "idb-refused",
    what: "the app's IndexedDB cannot be opened",
    onLoad: `(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...rest) {
        if (name !== "openscorer-device") return open.call(this, name, ...rest);
        throw new DOMException("The operation is insecure.", "SecurityError");
      };
    })()`,
  },
];

const SCORE = `(() => { const m = document.body.innerText.match(/\\b(\\d{1,3})\\/(\\d{1,2})\\b/); return m ? Number(m[1]) : null; })()`;
const READY = `[...document.querySelectorAll("button")].some((b) => b.offsetParent !== null && /Undo last ball/.test(b.getAttribute("aria-label") || b.innerText))`;
const SAVING = `!!document.querySelector('[data-save-state="saving"]') || /Not saved|Saving…/.test(document.body.innerText)`;

/** @param {(typeof VARIANTS)[number]} variant */
async function run(variant) {
  const page = await launch({
    shots: join(tmpdir(), "openscorer-scoring-storage"),
  });
  /** @type {string[]} */
  const problems = [];
  try {
    await signInWithEmulator(page, BASE, SCORER, "/matches");
    await page.size(390, 844, true);
    if (variant.before) await page.eval(variant.before);
    if (variant.onLoad) {
      await page.cdp("Page.addScriptToEvaluateOnNewDocument", {
        source: variant.onLoad,
      });
    }
    /** Opens the scoring screen; how long until it can be scored on. */
    const open = async () => {
      const started = Date.now();
      await page.goto(`${BASE}/matches/${MATCH}/score`);
      await page.waitFor(READY, 60_000, "the scoring screen");
      return Date.now() - started;
    };
    const opened = await open();
    if (opened > OPEN_BUDGET_MS) {
      problems.push(`took ${opened} ms to open (over ${OPEN_BUDGET_MS} ms)`);
    }
    await page.sleep(1500);
    // The bowler for a new over, when the last run left one to choose.
    if (
      await page.eval(`!!document.querySelector("[role=dialog] [role=radio]")`)
    ) {
      await page.eval(
        `[...document.querySelectorAll("[role=dialog] [role=radio]")].find((b) => !b.disabled && !/Quota used/.test(b.getAttribute("aria-label") || b.innerText))?.click()`,
      );
      await page.sleep(300);
      await page.click("Confirm:");
      await page.sleep(1500);
    }
    const before = await page.eval(SCORE);
    await page.click("1 run", { exact: true });
    await page.sleep(150);
    const shown = await page.eval(SCORE);
    if (shown !== before + 1) {
      problems.push(`the run did not show at once (${before} then ${shown})`);
    }
    await page.waitFor(`!(${SAVING})`, 30_000, "the ball saved");
    // Read again from the server: what it has is what counts.
    await open();
    await page.sleep(1500);
    const after = await page.eval(SCORE);
    if (after !== before + 1) {
      problems.push(
        `the server did not get the run (${before} before, ${after} after a reload)`,
      );
    }
    console.log(
      `${problems.length ? "BAD" : "ok "} ${variant.name.padEnd(12)} ${variant.what}: opened in ${opened} ms, ${before} to ${after}`,
    );
    for (const problem of problems) console.log(`      ${problem}`);
  } finally {
    await page.close();
  }
  return problems.length === 0;
}

async function main() {
  let bad = 0;
  for (const variant of VARIANTS) {
    if (ONLY && variant.name !== ONLY) continue;
    try {
      if (!(await run(variant))) bad += 1;
    } catch (err) {
      bad += 1;
      console.log(
        `BAD ${variant.name.padEnd(12)} ${variant.what}: ${err instanceof Error ? err.message.split("\n")[0] : err}`,
      );
    }
  }
  console.log(
    bad
      ? `\n${bad} of the storage states broke scoring.`
      : "\nScoring held in every storage state.",
  );
  process.exit(bad ? 1 : 0);
}

void main();
