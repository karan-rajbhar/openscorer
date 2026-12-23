#!/usr/bin/env node
/**
 * How long a scorer waits for "Saved": scores balls on the seeded live
 * match as its scorer, on a phone-sized screen, and times each tap until
 * the scoring screen's chip stops saying "Saving…".
 *
 * For "saving feels slow" reports: run it against a production build on
 * the emulators (`npm run build`, `next start`, `./scripts/emulators.sh`,
 * `npm run seed`), plain and then with a phone's network or a pause:
 *
 *   node scripts/scoring-timing.mjs --port 3021
 *   node scripts/scoring-timing.mjs --port 3021 --latency 300
 *   node scripts/scoring-timing.mjs --port 3021 --pause 20
 *
 * --balls N     balls to score (default 12)
 * --latency MS  each request and its answer are held this long (a phone
 *               on a weak signal; default 0)
 * --pause S     seconds of quiet before every third ball (a drinks break:
 *               a connection left idle is where slow saves came from)
 * --idle-drop S the app is reached as a phone reaches production: over
 *               HTTPS and HTTP/2, through a network that silently drops a
 *               connection left quiet for S seconds (use with --pause)
 * --base URL    the app's origin when it is not http://localhost:<port>
 * --flag ARG    an extra Chrome flag (repeatable)
 *
 * It changes the match's data: run it on a seeded emulator, never on a
 * database anyone uses.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./lib/browser-driver.mjs";
import { startIdleDropProxy } from "./lib/idle-drop-proxy.mjs";
import { signInWithEmulator } from "./lib/emulator-sign-in.mjs";

const argv = process.argv.slice(2);
/** @param {string} name @param {string} fallback */
const arg = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 ? (argv[at + 1] ?? fallback) : fallback;
};
const flags = argv.flatMap((a, i) =>
  a === "--flag" ? [argv[i + 1] ?? ""] : [],
);
const PORT = arg("--port", "3000");
const IDLE_DROP = Number(arg("--idle-drop", "0"));
const proxy =
  IDLE_DROP > 0
    ? await startIdleDropProxy({ target: Number(PORT), idleSeconds: IDLE_DROP })
    : null;
// The run's own certificate is let through.
if (proxy) flags.push("--ignore-certificate-errors");
const BASE = proxy?.origin ?? arg("--base", `http://localhost:${PORT}`);
const MATCH = arg("--match", "950e8400-e29b-41d4-a716-446655440003");
const BALLS = Number(arg("--balls", "12"));
const LATENCY = Number(arg("--latency", "0"));
const PAUSE = Number(arg("--pause", "0"));
const SCORER = { email: "john.smith@email.com", name: "John Smith" };

/**
 * Taps the control named `name` and times the save by what the chip knows
 * (`data-save-state`, true from the tap to the server's answer), and
 * whether the scorer was shown a spinner meanwhile ("Saving…", kept for
 * saves that drag). `saved` null: the save was done before a look.
 */
const TAP_AND_TIME = `(name) => new Promise((resolve) => {
  const nameOf = (el) => (el.getAttribute("aria-label") || el.innerText || "").replace(/\\s+/g, " ").trim();
  const button = [...document.querySelectorAll("button,[role=radio],[role=option]")].find((b) => b.offsetParent !== null && !b.disabled && (nameOf(b) === name || nameOf(b).startsWith(name)));
  if (!button) return resolve({ error: "no control named " + name });
  const saving = () => !!document.querySelector('[data-save-state="saving"]') || [...document.querySelectorAll("span")].some((el) => el.childElementCount === 0 && /^Not saved/.test(el.textContent.trim()));
  const spinning = () => [...document.querySelectorAll("span")].some((el) => el.childElementCount === 0 && el.textContent.trim() === "Saving…");
  const t0 = performance.now();
  let shown = null;
  let spinner = null;
  button.click();
  const tick = () => {
    const at = performance.now() - t0;
    const now = saving();
    if (now && shown === null) shown = at;
    if (spinner === null && spinning()) spinner = Math.round(at);
    if (!now && shown !== null) return resolve({ shown: Math.round(shown), saved: Math.round(at), spinner });
    if (!now && at > 600) return resolve({ shown: null, saved: null, spinner });
    if (at > 90000) return resolve({ error: "still saving after 90 s" });
    setTimeout(tick, 10);
  };
  setTimeout(tick, 0);
})`;

/** @param {number[]} values */
function summary(values) {
  if (values.length === 0) return "none";
  const sorted = [...values].sort((a, b) => a - b);
  const at = (/** @type {number} */ q) =>
    sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return `median ${at(0.5)} ms, slowest ${sorted[sorted.length - 1]} ms (${values.length} saves)`;
}

async function main() {
  const page = await launch({
    shots: join(tmpdir(), "openscorer-scoring-timing"),
    args: flags,
  });
  let startedAt = Date.now();
  /** @type {number[]} */
  const balls = [];
  /** @type {number[]} */
  const picks = [];
  try {
    await signInWithEmulator(page, BASE, SCORER, `/matches/${MATCH}/score`);
    await page.size(390, 844, true);
    await page.waitForText("Undo", 120_000);
    startedAt = Date.now();
    await page.sleep(3000);
    if (LATENCY > 0) {
      await page.cdp("Network.enable");
      await page.cdp("Network.emulateNetworkConditions", {
        offline: false,
        latency: LATENCY,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
      });
    }
    /** @param {string} name */
    const tap = (name) =>
      page.eval(`(${TAP_AND_TIME})(${JSON.stringify(name)})`);
    const choosing = () =>
      page.eval(
        `[...document.querySelectorAll("[role=dialog] h2")].some((h) => /Choose the bowler/.test(h.innerText))`,
      );
    for (let ball = 1; ball <= BALLS; ball++) {
      if (await choosing()) {
        // The first bowler who may bowl this over.
        const name = await page.eval(
          `(() => { const b = [...document.querySelectorAll("[role=dialog] [role=radio]")].find((b) => b.offsetParent !== null && !b.disabled && !/Quota used/.test(b.getAttribute("aria-label") || b.innerText)); b?.click(); return b ? (b.getAttribute("aria-label") || b.innerText).replace(/\\s+/g, " ").trim() : null; })()`,
        );
        if (!name) throw new Error("nobody to bowl the next over");
        await page.sleep(300);
        // "Confirm: <name> to bowl"
        const pick = await tap("Confirm:");
        if (pick.error) throw new Error(pick.error);
        console.log(
          `  bowler        ${pick.saved === null ? "saved before a look" : `${pick.saved} ms${pick.spinner === null ? "" : ` (spinner shown from ${pick.spinner} ms)`}`}`,
        );
        if (pick.saved !== null) picks.push(pick.saved);
        await page.sleep(700);
      }
      if (PAUSE > 0 && ball % 3 === 0) {
        console.log(`  (quiet for ${PAUSE} s)`);
        await page.sleep(PAUSE * 1000);
      }
      const timed = await tap(ball % 2 ? "1 run" : "0, Dot");
      if (timed.error) throw new Error(timed.error);
      console.log(
        `  ball ${String(ball).padStart(2)}       ${timed.saved === null ? "saved before a look" : `${timed.saved} ms${timed.spinner === null ? "" : ` (spinner shown from ${timed.spinner} ms)`}`}`,
      );
      if (timed.saved !== null) balls.push(timed.saved);
      await page.sleep(700);
    }
  } finally {
    await page.close();
    proxy?.close();
  }
  if (proxy) {
    console.log(
      `\nThe screen touched the server ${proxy.touches()} time(s) to keep the connection in use (${Math.round((Date.now() - startedAt) / 1000)} s on the scoring screen).`,
    );
    console.log(
      `\nThe network dropped ${proxy.dropped()} idle connection(s) (quiet for over ${IDLE_DROP} s).`,
    );
  }
  console.log(
    `\nTap to "Saved"${LATENCY ? `, each way held ${LATENCY} ms` : ""}${PAUSE ? `, quiet ${PAUSE} s before every third ball` : ""}:`,
  );
  console.log(`  balls:   ${summary(balls)}`);
  console.log(`  bowlers: ${summary(picks)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
