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
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
 * @typedef {object} Spill
 * @property {"outside its surface" | "wider than its box" | "off the screen" | "cut with no ellipsis" | "page scrolls sideways"} kind
 * @property {string} text the words concerned
 * @property {string} where the element holding them (tag and classes)
 * @property {number} by how many pixels
 * @property {{ x: number, y: number, width: number, height: number }} box in page coordinates
 */

/**
 * Finds text that leaves its surface. Every piece of text is measured
 * line by line (a Range's client rects) and compared with the nearest
 * thing drawn around it (something with a border, a background or a
 * shadow), unless something nearer clips it; clipped text must say so
 * with an ellipsis or a line clamp, or be inside a scroller. Text must
 * also stay inside its own block (a long word that cannot wrap runs out
 * of its paragraph and under whatever is beside it, a close button say).
 */
const SPILLS = `(() => {
  const vw = document.documentElement.clientWidth;
  const found = [];
  const seen = new Set();
  const style = (el) => getComputedStyle(el);
  const drawn = (cs) =>
    parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0 ||
    (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") ||
    cs.boxShadow !== "none";
  const add = (kind, el, text, by, rect) => {
    const key = kind + "|" + text;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({
      kind,
      text: text.replace(/\\s+/g, " ").trim().slice(0, 90),
      where: el.tagName.toLowerCase() + "." + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(/\\s+/).slice(0, 8).join("."),
      by: Math.round(by),
      box: { x: Math.max(0, Math.round(rect.left + scrollX) - 24), y: Math.max(0, Math.round(rect.top + scrollY) - 24), width: Math.round(Math.min(rect.width, 900)) + 48, height: Math.round(Math.min(rect.height, 500)) + 48 },
    });
  };
  if (document.documentElement.scrollWidth > vw + 1) {
    found.push({ kind: "page scrolls sideways", text: "", where: "html", by: document.documentElement.scrollWidth - vw, box: { x: 0, y: 0, width: vw, height: 400 } });
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent;
    if (!text || !text.trim()) continue;
    const el = node.parentElement;
    if (!el || el.closest("script, style, noscript, nextjs-portal, [data-sonner-toaster], [aria-hidden='true']")) continue;
    // What a closed fold holds is not on show (its summary is).
    let folded = false;
    for (let d = el.closest("details"); d && !folded; d = d.parentElement && d.parentElement.closest("details")) {
      const summary = d.querySelector(":scope > summary");
      if (!d.open && !(summary && summary.contains(el))) folded = true;
    }
    if (folded) continue;
    const cs = style(el);
    // A line of text is a little taller than its line box in most fonts,
    // more so with a tight leading: that is not text cut off.
    const slack = Math.max(2.5, parseFloat(cs.fontSize) * 0.2);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (rects.length === 0) continue;
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    // Screen-reader-only text takes a pixel.
    const own = el.getBoundingClientRect();
    if (own.width <= 2 && own.height <= 2) continue;
    let clipped = false;
    let done = false;
    let boxed = false;
    for (let a = el; a && a !== document.documentElement && !done; a = a.parentElement) {
      const acs = style(a);
      // Its own block: the first ancestor that is not inline.
      if (!boxed && acs.display !== "inline" && acs.display !== "contents") {
        boxed = true;
        const br = a.getBoundingClientRect();
        // On a scaled canvas (the big screen) padding is scaled too.
        const scale = a.offsetWidth > 0 ? br.width / a.offsetWidth : 1;
        const inL = br.left + (parseFloat(acs.borderLeftWidth) + parseFloat(acs.paddingLeft)) * scale;
        const inR = br.right - (parseFloat(acs.borderRightWidth) + parseFloat(acs.paddingRight)) * scale;
        const over = Math.max(right - inR, inL - left);
        if (over > 1.5 && acs.overflowX === "visible") {
          add("wider than its box", a, text, over, br);
        }
      }
      if (acs.opacity === "0" || acs.display === "none") { done = true; break; }
      const ar = a.getBoundingClientRect();
      if (ar.width <= 2 && ar.height <= 2) { done = true; break; }
      const clipsX = acs.overflowX !== "visible";
      const clipsY = acs.overflowY !== "visible";
      if (clipsX || clipsY) {
        const scrolls = /auto|scroll/.test(acs.overflowX + acs.overflowY);
        const overX = clipsX ? Math.max(right - ar.right, ar.left - left) : 0;
        const overY = clipsY ? Math.max(bottom - ar.bottom, ar.top - top) : 0;
        const says = acs.textOverflow === "ellipsis" || cs.textOverflow === "ellipsis" || acs.webkitLineClamp !== "none";
        if ((overX > 1.5 || overY > slack) && !scrolls && !says) {
          add("cut with no ellipsis", a, text, Math.max(overX, overY), ar);
        }
        if (overX > 1.5 || overY > slack || scrolls) clipped = true;
        if (clipsX && clipsY) { done = true; break; }
      }
      if (a !== el && drawn(acs) && !clipped) {
        const overX = Math.max(right - ar.right, ar.left - left);
        const overY = Math.max(bottom - ar.bottom, ar.top - top);
        const over = Math.max(overX, overY);
        if (overX > 1.5 || overY > slack) add("outside its surface", a, text, over, { left: Math.min(left, ar.left), top: Math.min(top, ar.top), width: Math.max(right, ar.right) - Math.min(left, ar.left), height: Math.max(bottom, ar.bottom) - Math.min(top, ar.top) });
        done = true;
      }
    }
    // In a row that scrolls sideways (a phone's tabs) text off the screen
    // is a swipe away, not lost: its own surface (a tab) ends the walk
    // above before the row is reached, so the row is looked for here.
    let sideways = false;
    for (let a = el.parentElement; a && a !== document.documentElement && !sideways; a = a.parentElement) {
      sideways = /auto|scroll/.test(style(a).overflowX);
    }
    if (!clipped && !sideways && (right > vw + 1.5 || left < -1.5)) {
      add("off the screen", el, text, Math.max(right - vw, -left), { left, top, width: right - left, height: bottom - top });
    }
  }
  return found;
})()`;

/**
 * @param {{ shots: string, args?: string[] }} options where screenshots
 *   are written, and extra Chrome flags (a repro's own: a host mapping, a
 *   self-signed certificate let through)
 */
export async function launch({ shots, args = [] }) {
  mkdirSync(shots, { recursive: true });
  const port = 9400 + Math.floor(Math.random() * 400);
  // A profile of this run's own, made here and removed on close.
  const profile = mkdtempSync(join(tmpdir(), "openscorer-walk-chrome-"));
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
      ...args,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  // A run that fails, is stopped or times out never reaches `close`: its
  // browser goes with it, or it would run on for hours.
  process.once("exit", () => chrome.kill());
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => process.exit(1));
  }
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
     * A DevTools protocol command of the caller's own (a slow network:
     * `Network.emulateNetworkConditions`).
     */
    cdp: send,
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
        // A tab (Radix) is chosen as the pointer goes down, before the click.
        `(() => { const el = ${find}; el.scrollIntoView({block: "center"}); if (el.getAttribute("role") === "tab") el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 })); el.click(); })()`,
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
     * Presses a key on what has focus: a named key, or one letter or digit.
     * @param {string} key "Enter", "ArrowDown", "ArrowUp", "Escape", "Tab", " ", or a single a-z / 0-9
     */
    async press(key) {
      /** @type {Record<string, number>} */
      const codes = {
        Enter: 13,
        ArrowDown: 40,
        ArrowUp: 38,
        Escape: 27,
        Tab: 9,
        " ": 32,
      };
      const typed = /^[a-z0-9]$/.test(key);
      if (!typed && !(key in codes)) throw new Error(`No such key: ${key}`);
      const code = typed ? key.toUpperCase().charCodeAt(0) : codes[key];
      const base = {
        key,
        code: typed
          ? /\d/.test(key)
            ? `Digit${key}`
            : `Key${key.toUpperCase()}`
          : key === " "
            ? "Space"
            : key,
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
        ...(key === "Enter" ? { text: "\r" } : typed ? { text: key } : {}),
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
     * @param {{ full?: boolean, clip?: { x: number, y: number, width: number, height: number } | null }} [options]
     *   `full`: the whole page, not the window; `clip`: one part of it
     * @returns {Promise<string>}
     */
    async shot(name, { full = false, clip = null } = {}) {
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
      if (clip) {
        // A part of the page, in page coordinates (scrolled or not).
        params.clip = { ...clip, scale: 1 };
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
    /**
     * Text that does not stay inside what holds it, as someone looking at
     * the screen would see it: outside its card, button or dialog, off the
     * side of the screen, or cut off with no ellipsis to say so.
     * @returns {Promise<Spill[]>}
     */
    async spills() {
      await page.eval("document.fonts.ready.then(() => true)");
      // A long list out of sight has a guessed height until it is drawn
      // (`content-visibility: auto`): measured as somebody who scrolls there
      // sees it.
      return page.eval(`(() => {
        const drawn = new CSSStyleSheet();
        drawn.replaceSync("* { content-visibility: visible !important }");
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, drawn];
        try {
          return ${SPILLS};
        } finally {
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== drawn);
        }
      })()`);
    },
    async close() {
      ws.close();
      const gone = new Promise((resolve) => chrome.once("exit", resolve));
      chrome.kill();
      await Promise.race([gone, sleep(3000)]);
      // Only the folder this run made for itself. Chrome's helpers may
      // still be writing to it for a moment: tried a few times, and left
      // for the system's own clean-up of its temporary folder otherwise
      // (a run's result never depends on it).
      try {
        rmSync(profile, {
          recursive: true,
          force: true,
          maxRetries: 8,
          retryDelay: 250,
        });
      } catch {
        // Left behind.
      }
    },
  };
  return page;
}
