/**
 * Reporting what does not belong here: what can be reported, why, and what is
 * said about it. One place for the website, the phone app and the server.
 */

/** What can be reported, each with a page of its own. */
export const REPORT_KINDS = ["player", "team", "club", "tournament", "match"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** One tap each, in this order. */
export const REPORT_REASONS = {
  rude: "Something rude or hateful",
  picture: "A picture that does not belong here",
  pretends: "Pretends to be somebody else",
  about_me: "It is about me and I do not want it here",
  not_real: "Not real, or spam",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const isReportKind = (value: unknown): value is ReportKind =>
  (REPORT_KINDS as readonly unknown[]).includes(value);

export const isReportReason = (value: unknown): value is ReportReason =>
  (Object.keys(REPORT_REASONS) as unknown[]).includes(value);

/** Its page, the same on the website and in the app. */
export const reportPath = (kind: ReportKind, id: string) => `/${kind === "match" ? "matches" : `${kind}s`}/${id}`;

/** The one line somebody may add. */
export const REPORT_TEXT_MAX = 300;

export const reportTitle = (kind: ReportKind) => `Report this ${kind}`;

/** Above the reasons: one tap is all it takes. */
export const TAP_A_REASON = "Tap a reason to send it. Nobody is told who did.";
export const THANK_YOU = "Thank you. We look at every report.";
export const ADD_A_LINE = "Anything else we should know?";
export const LINE_ADDED = "What you wrote is with it.";

/** After a report on a player, or on something somebody made. */
export const blockToo = (kind: ReportKind, name: string) =>
  kind === "player" ? `Block ${name || "this player"} too` : "Block whoever made this too";

/** What somebody who reads the reports can do about one. */
export const REPORT_ACTS = ["picture", "name", "account", "fine"] as const;
export type ReportAct = (typeof REPORT_ACTS)[number];

export const isReportAct = (value: unknown): value is ReportAct =>
  (REPORT_ACTS as readonly unknown[]).includes(value);

/** What stands where a name was taken off. */
export const NAME_REMOVED = "Name removed";

interface ActWords {
  /** On the button. */
  label: string;
  /** Asked before it is done. */
  ask: string;
  does: string;
  /** Kept in the report, and shown there. */
  done: string;
}

/** Instead of any button on a report about oneself. */
export const YOUR_OWN = "This is your own, so another moderator has to look at it.";

export const ACT_WORDS: Record<ReportAct, ActWords> = {
  picture: {
    label: "Take the picture off",
    ask: "Take the picture off?",
    does: "It goes from every page, and the file is deleted. They can put up another one.",
    done: "Picture taken off",
  },
  name: {
    label: "Take the name off",
    ask: "Take the name off?",
    does: `It becomes "${NAME_REMOVED}", and what is written about it goes too. They can write a new one.`,
    done: "Name taken off",
  },
  account: {
    label: "Block the account",
    ask: "Block the account that made it?",
    does: "Whoever has it is signed out everywhere and cannot sign in again. What they made stays.",
    done: "Account blocked",
  },
  fine: {
    label: "Nothing wrong with it",
    ask: "Nothing wrong with it?",
    does: "Nothing is changed, and the report is closed.",
    done: "Closed, nothing changed",
  },
};
