/** Asking for a yes, in the same words on the site and in the app. */
export const ASK = {
  title: "Do you accept our terms?",
  note: "They say what is allowed here, and what we do with your data. We ask once, and again only when something important changes.",
  read: [
    { to: "/terms", title: "Terms", note: "What is allowed, and what is not" },
    { to: "/privacy", title: "Privacy policy", note: "What we know, and who can see it" },
  ],
  yes: "Accept and go on",
  /** `where`: the page with those buttons is called something else on the site. */
  no: (where: string) => `Under 18? Ask a parent or guardian first. If you would rather not accept, you can sign out or delete your account ${where}.`,
} as const;

/** The terms in a breath, on Home every three months: India's IT Rules want people reminded that often. */
export const RULES = {
  title: "The rules, in short",
  note: "Clean pictures, real names, no insults. Breaking the rules can end an account, and what is a crime we report to the police.",
  read: "Read them",
  ok: "OK",
} as const;
