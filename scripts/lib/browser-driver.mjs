/**
 * A small headless-browser driver over the DevTools protocol, for walking
 * the app's real screens against the local emulators (`auction-walk.mjs`).
 * No test framework and no extra dependency: an installed Chrome /
 * Chromium / Edge (or CHROME_PATH) and Node's own WebSocket.
 *
 * Each `launch()` is a browser of its own with an empty profile, so several
 * people (an organiser, an owner, someone signed out) can be on at once.
 * Elements are found the way a person finds them: by their visible name.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * @typedef {{ id?: number, method?: string, params?: any, result?: any,
 *   error?: { message: string } }} Message
 * @typedef {Awaited<ReturnType<typeof launch>>} Page
 */

/** @param {number} ms @returns {Promise<void>} */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** @returns {string} */
function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) {
    throw new Error(
      "No Chrome found. Set CHROME_PATH to a Chrome or Chromium binary.",
    );
  }
  return found;
}

/** JavaScript that finds a form control by its label, placeholder or name. */
/** @param {string} label */
function fieldFinder(label) {
  return `(() => {
    const want = ${JSON.stringify(label)};
    for (const l of document.querySelectorAll("label")) {
      if (l.innerText.replace(/\\s+/g, " ").trim().startsWith(want) && l.htmlFor) {
        const el = document.getElementById(l.htmlFor);
        if (el && el.getBoundingClientRect().width > 0) return el;
      }
    }
    return document.querySelector(\`[aria-label="\${want}"],[placeholder="\${want}"]\`);
  })()`;
}

/**
 * @param {{ shots: string }} options where screenshots are written
 */
export async function launch({ shots }) {
  mkdirSync(shots, { recursive: true });
  const port = 9400 + Math.floor(Math.random() * 400);
  const profile = join(tmpdir(), `cricscore-walk-chrome-${port}-${Date.now()}`);
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      // The emulator's sign-in opens in a pop-up.
      "--disable-popup-blocking",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      "--window-size=420,900",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  /** @returns {Promise<Array<{ type: string, url: string, webSocketDebuggerUrl: string }>>} */
  const targets = async () =>
    (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  /** @type {{ webSocketDebuggerUrl: string } | null} */
  let target = null;
  for (let i = 0; i < 100 && !target; i++) {
    try {
      target = (await targets()).find((t) => t.type === "page") ?? null;
    } catch {
      // Starting.
    }
    if (!target) await sleep(100);
  }
  if (!target) throw new Error("Chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  /** @type {Map<number, (msg: Message) => void>} */
  const pending = new Map();
  /** @type {string[]} */
  const logs = [];
  ws.onmessage = (e) => {
    /** @type {Message} */
    const msg = JSON.parse(String(e.data));
    const reply = msg.id ? pending.get(msg.id) : undefined;
    if (msg.id && reply) {
      reply(msg);
      pending.delete(msg.id);
    } else if (msg.method === "Runtime.consoleAPICalled") {
      const text = msg.params.args
        .map((/** @type {any} */ a) => a.value ?? a.description ?? "")
        .join(" ");
      if (msg.params.type === "error") logs.push(`console.error: ${text}`);
    } else if (msg.method === "Runtime.exceptionThrown") {
      const details = msg.params.exceptionDetails;
      logs.push(
        `exception: ${details?.exception?.description ?? details?.text}`,
      );
    }
  };
  /**
   * @param {string} method
   * @param {object} [params]
   * @returns {Promise<any>}
   */
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      id += 1;
      pending.set(id, (msg) =>
        msg.error
          ? reject(new Error(`${method}: ${msg.error.message}`))
          : resolve(msg.result),
      );
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");

  const page = {
    /** Errors the page logged or threw. */
    logs,
    sleep,
    /**
     * @param {number} width
     * @param {number} height
     * @param {boolean} [mobile] a phone: touch, twice the pixels
     */
    async size(width, height, mobile = false) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      });
      await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    },
    /**
     * Runs JavaScript in the page and answers its value.
     * @param {string} expression
     * @returns {Promise<any>}
     */
    async eval(expression) {
      const result = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails) {
        const details = result.exceptionDetails;
        throw new Error(
          `eval failed: ${details.exception?.description ?? details.text}`,
        );
      }
      return result.result.value;
    },
    /** @param {string} url */
    async goto(url) {
      await send("Page.navigate", { url });
      await sleep(400);
      await page.waitFor(
        `document.readyState === "complete"`,
        60_000,
        `load ${url}`,
      );
    },
    /** @returns {Promise<string>} */
    url: () => page.eval("location.href"),
    /**
     * Waits until the expression is truthy in the page.
     * @param {string} expression
     * @param {number} [timeout]
     * @param {string} [what] said when it never happens
     */
    async waitFor(expression, timeout = 20_000, what = expression) {
      const until = Date.now() + timeout;
      while (Date.now() < until) {
        try {
          const ok = await page.eval(
            `(() => { try { return !!(${expression}); } catch (e) { return false; } })()`,
          );
          if (ok) return;
        } catch {
          // Navigating.
        }
        await sleep(150);
      }
      const text = await page
        .eval("document.body ? document.body.innerText.slice(0, 1500) : ''")
        .catch(() => "");
      throw new Error(
        `timed out waiting for ${what}\n--- page text ---\n${text}`,
      );
    },
    /**
     * @param {string} text
     * @param {number} [timeout]
     */
    waitForText(text, timeout) {
      return page.waitFor(
        `document.body.innerText.includes(${JSON.stringify(text)})`,
        timeout,
        `text "${text}"`,
      );
    },
    /**
     * Whether the page shows this text now.
     * @param {string} text
     * @returns {Promise<boolean>}
     */
    has(text) {
      return page.eval(
        `document.body.innerText.includes(${JSON.stringify(text)})`,
      );
    },
    /**
     * Clicks a visible, enabled control with this name: the first, or the
     * `nth` (from 0) where several share it; `within` narrows it to a part
     * of the page (a CSS selector, such as `[role=dialog]`).
     * @param {string} name
     * @param {{ role?: string, exact?: boolean, timeout?: number,
     *   nth?: number, within?: string }} [options]
     */
    async click(
      name,
      {
        role = "button,a,[role=radio],[role=tab],summary",
        exact = false,
        timeout = 20_000,
        nth = 0,
        within = "",
      } = {},
    ) {
      const find = `(() => {
        const want = ${JSON.stringify(name)};
        const scopes = ${JSON.stringify(within)} ? [...document.querySelectorAll(${JSON.stringify(within)})] : [document];
        const nameOf = (el) => (el.getAttribute("aria-label") || el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim();
        const els = scopes.flatMap((scope) => [...scope.querySelectorAll(${JSON.stringify(role)})]).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && !el.disabled;
        });
        return els.filter((el) => ${exact ? "nameOf(el) === want" : "nameOf(el).includes(want)"})[${nth}] || null;
      })()`;
      await page.waitFor(find, timeout, `clickable "${name}"`);
      await page.eval(
        `(() => { const el = ${find}; el.scrollIntoView({block: "center"}); el.click(); })()`,
      );
      await sleep(250);
    },
    /**
     * Types into the field with this label (or placeholder / aria-label).
     * @param {string} label
     * @param {string} value
     */
    async fill(label, value) {
      const find = fieldFinder(label);
      await page.waitFor(find, 15_000, `field "${label}"`);
      await page.eval(`(() => {
        const el = ${find};
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      })()`);
      await sleep(150);
    },
    /**
     * Presses a key on what has focus.
     * @param {"Enter" | "ArrowDown" | "ArrowUp" | "Escape" | "Tab" | " "} key
     */
    async press(key) {
      const codes = {
        Enter: 13,
        ArrowDown: 40,
        ArrowUp: 38,
        Escape: 27,
        Tab: 9,
        " ": 32,
      };
      const base = {
        key,
        code: key === " " ? "Space" : key,
        windowsVirtualKeyCode: codes[key],
        nativeVirtualKeyCode: codes[key],
        ...(key === "Enter" ? { text: "\r" } : {}),
      };
      await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
      await sleep(120);
    },
    /**
     * Chooses `option` in the drop-down labelled `label`, with the keyboard
     * as someone without a mouse would (the app's selects open on a key or
     * a pointer press, not on a scripted click).
     * @param {string} label
     * @param {string} option
     */
    async choose(label, option) {
      const trigger = fieldFinder(label);
      await page.waitFor(trigger, 15_000, `drop-down "${label}"`);
      await page.eval(`${trigger}.focus()`);
      await page.press("Enter");
      await page.waitFor(
        `document.querySelector('[role="option"]')`,
        10_000,
        `options of "${label}"`,
      );
      /** @type {string[]} */
      const names = await page.eval(
        `[...document.querySelectorAll('[role="option"]')].map((o) => o.innerText.replace(/\\s+/g, " ").trim())`,
      );
      const wanted = names.find((name) => name.includes(option));
      if (!wanted) {
        throw new Error(
          `"${label}" has no option "${option}" (has: ${names.join(", ")})`,
        );
      }
      for (let i = 0; i < names.length + 2; i += 1) {
        const at = await page.eval(
          `(document.querySelector('[role="option"][data-highlighted]')?.innerText ?? "").replace(/\\s+/g, " ").trim()`,
        );
        if (at === wanted) break;
        await page.press("ArrowDown");
      }
      await page.press("Enter");
      await sleep(250);
    },
    /**
     * A screenshot into the shots folder; answers its path.
     * @param {string} name
     * @param {{ full?: boolean }} [options] the whole page, not the window
     * @returns {Promise<string>}
     */
    async shot(name, { full = false } = {}) {
      await page.eval("document.fonts.ready.then(() => true)");
      await page.eval(
        "document.querySelectorAll('nextjs-portal').forEach((e) => e.remove())",
      );
      await sleep(350);
      /** @type {Record<string, unknown>} */
      const params = { format: "png" };
      if (full) {
        const { width, height } = await page.eval(
          "({ width: document.documentElement.clientWidth, height: Math.min(document.documentElement.scrollHeight, 6000) })",
        );
        params.clip = { x: 0, y: 0, width, height, scale: 1 };
        params.captureBeyondViewport = true;
      }
      const { data } = await send("Page.captureScreenshot", params);
      const file = join(shots, `${name}.png`);
      writeFileSync(file, Buffer.from(data, "base64"));
      return file;
    },
    /**
     * Runs JavaScript in another page of this browser (a pop-up) whose URL
     * contains `part`.
     * @param {string} part
     * @param {string} expression
     * @param {number} [timeout]
     * @returns {Promise<any>}
     */
    async inPopup(part, expression, timeout = 30_000) {
      const until = Date.now() + timeout;
      let found = null;
      while (Date.now() < until && !found) {
        found =
          (await targets()).find(
            (t) => t.type === "page" && t.url.includes(part),
          ) ?? null;
        if (!found) await sleep(200);
      }
      if (!found) throw new Error(`no pop-up with "${part}"`);
      const popup = new WebSocket(found.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        popup.onopen = resolve;
        popup.onerror = reject;
      });
      const result = await new Promise((resolve) => {
        popup.onmessage = (e) => {
          /** @type {Message} */
          const msg = JSON.parse(String(e.data));
          if (msg.id === 1) resolve(msg.result);
        };
        popup.send(
          JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: { expression, awaitPromise: true, returnByValue: true },
          }),
        );
      });
      popup.close();
      return result?.result?.value;
    },
    async close() {
      ws.close();
      chrome.kill();
    },
  };
  return page;
}
