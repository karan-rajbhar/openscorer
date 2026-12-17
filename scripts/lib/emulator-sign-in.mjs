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
  await page.inPopup(
    "emulator/auth/handler",
    `new Promise((resolve) => {
      const go = () => {
        const add = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Add new account"));
        if (!add) return setTimeout(go, 200);
        add.click();
        setTimeout(() => {
          const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
          set("email-input", ${JSON.stringify(person.email)});
          set("display-name-input", ${JSON.stringify(person.name)});
          setTimeout(() => { document.getElementById("sign-in").click(); resolve(true); }, 300);
        }, 400);
      };
      go();
    })`,
  );
  await page.waitFor(
    `location.origin === ${JSON.stringify(base)} && !location.pathname.startsWith("/auth")`,
    120_000,
    `${person.name} signed in`,
  );
}
