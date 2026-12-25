import { OFFICER, SUPPORT_EMAIL, type LegalText } from "./text";

const MAIL = `[${SUPPORT_EMAIL}](mailto:${SUPPORT_EMAIL})`;

export const TERMS: LegalText = {
  title: "Terms",
  lead: "The rules for OpenScorer and its phone app Scorer. You accept them when you sign in.",
  sections: [
    {
      title: "The short version",
      body: [
        [
          "Score what happened, and be fair to the others.",
          "Put in only what everybody may see.",
          "No hate, no threats, nothing sexual, no betting.",
          "What you put in stays yours.",
        ],
      ],
    },
    {
      title: "Who may use it?",
      body: [
        "Anybody may look at scores, without an account.",
        "For an account you must be 18, or have a yes from a parent or guardian, who then accepts these terms for you. Nobody under 13 may have one.",
      ],
    },
    {
      title: "Your account",
      body: [
        "You sign in with Google. Use your own name, or the one your team knows you by. Keep the account to yourself: what is done with it counts as done by you.",
        "You can [delete your account](/account/delete) at any time.",
      ],
    },
    {
      title: "Whose is what you put in?",
      body: [
        "It stays yours: your photos, your words, your team's picture. Put in only what is yours, or what you were allowed to use.",
        "You let us keep it and show it to everybody, free of charge: on our pages, in scorecards, in files people save and on streams. You also let others share it. We use it to run OpenScorer and Scorer, and for nothing else.",
        "That ends when you delete it. Matches stay when others played in them too. The [Privacy policy](/privacy) says what happens to your name then.",
      ],
    },
    {
      title: "What is not allowed?",
      body: [
        "None of this may be in a name, a picture, a comment, a stream or anywhere else here:",
        [
          "Hate: running people down for their religion, caste, colour, language, country, sex, disability or whom they love",
          "Threats and bullying, or getting others to do it",
          "Anything sexual. Whatever is sexual about a child we report to the police.",
          "Violence: pictures of it, or calls for it",
          "Photos or private details of other people without their yes, such as a phone number or an address",
          "Pretending to be somebody else, or another team or club",
          "Spam, and ads that have nothing to do with the match",
          "Wrong scores, made to mislead people",
          "Betting or playing for money with scores, matches or auctions",
          "Getting into other people's accounts, getting round our limits, or slowing the site down on purpose",
          "Anything else that is against the law",
        ],
      ],
    },
    {
      title: "Adding other people",
      body: [
        "You may type in who plays in your team or your match. Use the name they are known by, and nothing else about them.",
        "Ask them before you add a photo of them or type in their email address. If somebody does not want to be here, take them out, or show them the [Privacy policy](/privacy): it says how they get their name taken off.",
      ],
    },
    {
      title: "Children's names and photos",
      body: [
        "Ask a parent or guardian before you add anybody under 18. Without their yes, type a first name at most, and no photo.",
      ],
    },
    {
      title: "What happens when something is reported?",
      body: [
        "Every player, team, club, tournament and match has \"Report\" behind the three dots on its page. You need no account to use it. We look at every report.",
        "A picture reported as naked or sexual is hidden at once, until we have looked at it. If nothing is wrong with it, we put it back.",
        "What breaks these terms we take down: a picture, a name, or more. We can block the account that made it, and then nobody can sign in with it. What is a crime we report to the police.",
        `You can also write to ${MAIL}, about a report or anything else that is wrong here. ${OFFICER} looks after complaints and is the Grievance Officer. [Contact and complaints](/contact) says how soon you hear from us.`,
        "If you think we got it wrong, tell us so in the same way.",
      ],
    },
    {
      title: "Are the auctions for real money?",
      body: [
        "No. A player auction is a game with points or made-up money. Nobody pays anything here, and nobody owes anybody anything afterwards.",
      ],
    },
    {
      title: "Can you count on it?",
      body: [
        "People type in the scores, and people make mistakes. We do not promise that a score is right. Whoever scores a match can correct it.",
        "We do not promise that OpenScorer or Scorer always works either. If a match matters a lot, keep a paper scorebook as well.",
        "OpenScorer is free. As far as the law allows, we do not pay for damage that comes from a wrong score, from something that got lost or from a time when it did not work.",
      ],
    },
    {
      title: "Can this change, or end?",
      body: [
        "OpenScorer, Scorer and these terms can change. The day at the top says when the terms last did. When something important changes, we ask you to accept them again.",
        "You can stop at any time. We can block accounts that break these terms. If we ever have to end OpenScorer, we say so here first.",
      ],
    },
    {
      title: "Which law counts?",
      body: [
        "The law of India, and its courts. If you live somewhere else, you keep the rights that the law there gives you in any case.",
      ],
    },
    {
      title: "How do you reach us?",
      body: [
        `Write to ${MAIL}. ${OFFICER}, an independent developer in India, runs OpenScorer and Scorer.`,
      ],
    },
  ],
};
