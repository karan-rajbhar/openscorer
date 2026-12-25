import { OFFICER, SUPPORT_EMAIL, type LegalText } from "./text";

const MAIL = `[${SUPPORT_EMAIL}](mailto:${SUPPORT_EMAIL})`;

/** Whom to write to, and how to complain: the times are those of India's rules (`OFFICER`), so they are kept, not only named. */
export const CONTACT: LegalText = {
  title: "Contact and complaints",
  lead: "Where to write, who looks after it, and how soon you hear from us.",
  sections: [
    {
      title: "Is something wrong on a page?",
      body: [
        "Tap the three dots on that page and choose \"Report\". You need no account for it, and nobody is told who did it. So a report gets no answer.",
        `To hear from us, write to ${MAIL}. Say which page it is, best with a link to it, and what is wrong there.`,
      ],
    },
    {
      title: "Who looks after complaints?",
      body: [
        `${OFFICER}, who makes and runs OpenScorer and Scorer. India's rules for websites and apps call this the Grievance Officer.`,
        `Write to ${MAIL}.`,
      ],
    },
    {
      title: "How soon do you hear from us?",
      body: [
        "When you write to us, we tell you within 24 hours that your complaint has arrived. Within 7 days we tell you what came of it.",
        "Pictures of somebody naked, somebody who pretends to be you and whatever can harm a child come first.",
      ],
    },
    {
      title: "What if you do not agree?",
      body: [
        "Write to us again and say why. In India you can also turn to the Grievance Appellate Committee of the government within 30 days, at gac.gov.in.",
      ],
    },
    {
      title: "Is it something else?",
      body: [`Questions, wishes and mistakes in the app go to the same address: ${MAIL}.`],
    },
  ],
};
