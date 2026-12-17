/**
 * Signs a browser in through the Auth emulator's Google pop-up, as the
 * README says a person does: "Add new account", an email, a name.
 */

/** @typedef {import("./browser-driver.mjs").Page} Page */

/**
 * @param {Page} page
 * @param {string} base the app's origin, e.g. http://localhost:3005
 * @param {{ email: string, name: string }} person
 * @param {string} next the path to land on afterwards
 */
export async function signInWithEmulator(page, base, person, next) {
  await page.size(1280, 900, false);
  await page.goto(`${base}/auth/login?redirect=${encodeURIComponent(next)}`);
  await page.waitForText("Continue with Google", 120_000);
  await page.click("Continue with Google");
  // Each step waits for what it needs, not a fixed time. The pop-up's form
  // is in its HTML before its script has run: a click then does nothing.
  // Ready is when the script has named the provider ("Sign in with
  // Google.com", not "Provider"), and a field counts once it shows.
  await page.inPopup(
    "emulator/auth/handler",
    `new Promise((resolve, reject) => {
      const until = Date.now() + 25000;
      const wait = (find, then, what) => {
        const el = find();
        if (el) return then(el);
        if (Date.now() > until) return reject(new Error("no " + what + " in the emulator's pop-up"));
        setTimeout(() => wait(find, then, what), 150);
      };
      const set = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
      const shown = (id) => { const el = document.getElementById(id); return el && el.offsetParent !== null ? el : null; };
      const buttons = () => [...document.querySelectorAll("button")];
      const ready = () => document.readyState === "complete" && buttons().some((b) => /Sign in with Google/i.test(b.innerText));
      wait(() => ready() && buttons().find((b) => b.innerText.includes("Add new account") && b.offsetParent !== null), (add) => {
        add.click();
        wait(() => shown("email-input") && shown("display-name-input"), () => {
          set(document.getElementById("email-input"), ${JSON.stringify(person.email)});
          set(document.getElementById("display-name-input"), ${JSON.stringify(person.name)});
          wait(() => { const b = shown("sign-in"); return b && !b.disabled ? b : null; }, (button) => {
            button.click();
            resolve(true);
          }, "Sign in button");
        }, "account form");
      }, "Add new account");
    })`,
  );
  await page.waitFor(
    `location.origin === ${JSON.stringify(base)} && !location.pathname.startsWith("/auth")`,
    120_000,
    `${person.name} signed in`,
  );
}
