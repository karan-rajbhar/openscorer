import { OFFICER, SUPPORT_EMAIL, type LegalText } from "./text";

const MAIL = `[${SUPPORT_EMAIL}](mailto:${SUPPORT_EMAIL})`;

/** Every sentence is about something the code does. `keeps-true.test.ts` watches what would make one of them wrong. */
export const PRIVACY: LegalText = {
  title: "Privacy policy",
  lead: "What OpenScorer and its phone app Scorer know about you, who can see it, and what you can do about it.",
  sections: [
    {
      title: "The short version",
      body: [
        [
          "Cricket here is public. Anybody can see names, photos, scores and statistics, and search engines can find them.",
          "Your email address is not public.",
          "There are no ads. We sell nothing about you to anybody.",
          "You can [delete your account](/account/delete) whenever you like.",
        ],
      ],
    },
    {
      title: "Who are we?",
      body: [
        `OpenScorer is the website openscorer.in. Scorer is its app for phones. Both show the same matches. ${OFFICER}, an independent developer in India, makes and runs them.`,
        `Questions, wishes and complaints about your data go to ${MAIL}. ${OFFICER} answers them and is the Grievance Officer: see [Contact and complaints](/contact).`,
      ],
    },
    {
      title: "What do we know about you?",
      body: [
        "You can follow matches without an account. We do not ask who you are.",
        "When you sign in with Google, Google tells us:",
        [
          "your name",
          "your email address",
          "the address of your Google photo",
          "a code for your account, so that we know you again",
        ],
        "We never see your Google password.",
        "What you add yourself, if you want to:",
        [
          "your city, your role in the team, how you bat and how you bowl",
          "photos you choose: of yourself, your team or your club, or a sponsor's logo",
          "the matches, balls, comments, teams, clubs, tournaments, auctions and streams you make",
          "names of other players, and an email address when you invite somebody",
          "how to reach your club: phone, email, place and links",
        ],
        "What comes from using it:",
        [
          "whom and what you follow, and whom you blocked",
          "reports you send us",
          "which player you said you are with \"That's me\", who agreed, and what moved to you",
          "how many matches, players, invitations and so on you made today, to stop spam",
          "which version of our terms you accepted, and when",
        ],
        "We do not ask for your own phone number, your home address or your date of birth, and we do not follow where you are.",
        "We use all this to show the cricket, to know who may change what, to keep spam out and to find faults. For nothing else.",
      ],
    },
    {
      title: "What does the phone app ask for?",
      body: [
        [
          "The camera, only when you tap \"Take a photo\".",
          "Photos: your phone shows its own picker, and we get only the ones you choose.",
          "Notifications, only when you switch on \"Score on the lock screen\". Your phone makes them itself.",
        ],
        "It never asks for your location, your contacts or your microphone.",
      ],
    },
    {
      title: "What can everybody see?",
      body: [
        "All of this is public, also for people without an account. Search engines such as Google can show it too.",
        [
          "Your name, your @name, your photo, your city, your role, and how you bat and bowl",
          "Matches, scorecards and statistics with your name in them, and who made and who scores each match",
          "Teams, clubs and tournaments, and who is in them",
          "Auctions: the players, the prices and who may bid for which team",
          "A club's phone number, email address, place and links, if somebody filled them in",
        ],
        "So put in only what everybody may read.",
      ],
    },
    {
      title: "What is not public?",
      body: [
        [
          "Your email address. But somebody who is signed in and already knows it can type it in to add or invite you, and then sees your name.",
          "Invitations. The people who run that match, tournament, club, team or auction can see the address that was typed in.",
          "What you follow, and whom you blocked. Nobody is told.",
          "Who sent us a report. Whoever looks into it is not shown that either.",
          "What you send in to be in an auction, such as your role and a note. Its organisers read it. Once they take you in, your name, your role and how you play are public there. The note is not.",
        ],
      ],
    },
    {
      title: "Do we write down what you look at?",
      body: [
        "Not with your name. Our server notes every request, as all servers do: the time, the address of the page, your network address (IP address), and which browser or app it was.",
        "When something breaks, the site or the app also sends us what went wrong and on which page, without your name. The site measures how fast its pages are, without knowing whose visit it was.",
        "This helps us to find faults and to stop attacks. These notes are deleted after 30 days.",
      ],
    },
    {
      title: "What stays on your phone or in your browser?",
      body: [
        "The site uses cookies only once you sign in. Two keep you signed in, each for up to 14 days. A third is there if you blocked somebody. It says that you did, not whom, and lasts for up to a year. There are no cookies for ads or for counting visitors.",
        "So that you stay signed in and can score without a signal, your phone or browser also keeps:",
        [
          "who is signed in",
          "balls that have not been sent yet",
          "the last few matches you scored",
          "players you picked lately, which player you said you are, your shortlist for an auction, and your settings",
          "names you pasted for an auction or a team, until they are in it",
          "whom you blocked, so that your lists leave them out",
          "who last accepted our terms here, and when you last saw the rules",
          "in the app, what you last opened from the search",
          "what you reported without being signed in",
        ],
        "When you sign out, the matches, the players, pasted names and whom you blocked are cleared. Balls that have not been sent stay until they are sent.",
      ],
    },
    {
      title: "Who else gets it?",
      body: [
        "Nobody buys it, and nobody gets it for advertising. These two work for us:",
        [
          "Google runs the computers we use: for signing in, for scores and names, for pictures, and for our server and its notes.",
          "Cloudflare looks after our web address and passes on the mail you send us.",
        ],
        "If your picture is the one from your Google account, the site and the app load it straight from Google. Google then sees that a phone or a computer asked for it.",
        "WhatsApp, maps, calendars and a club's own links open only when you tap them. From there on, their rules count, not ours.",
        "If the law makes us give something to a court or to the police, we do.",
      ],
    },
    {
      title: "Where is it kept, and for how long?",
      body: [
        "Scores, names and your account are kept on Google's computers in Singapore. Pictures, and what Google needs to sign you in, are kept in the United States.",
        [
          "Your account: until you delete it.",
          "Matches and tournaments: until the people who run them delete them.",
          "A team: until whoever made it, or runs its club, deletes it. One that has played stays with its matches.",
          `A club: there is no button to delete one. Write to ${MAIL}.`,
          "Your own photo: when you change it or take it off, the old one is deleted at once.",
          `A team's or a club's picture: when somebody who runs it changes it or takes it off, our pages no longer show it, but the file stays. Write to ${MAIL} and we delete it. The pictures of a deleted team go with it.`,
          "A picture that was taken off because of a report: 180 days, as India's rules ask, where only we can open it. Then it is deleted.",
          "What you sent in for an auction: until the auction or its tournament is deleted.",
          "Invitations and reports: they stay in our records after they are settled.",
          "The notes of our server: 30 days.",
        ],
        "What was deleted can still be in our safety copies for up to 14 days. Google clears a deleted sign-in from its own copies within 180 days, and keeps the network addresses of sign-ins for a few weeks.",
      ],
    },
    {
      title: "What can you do?",
      body: [
        [
          "Change your name, photo and the rest, or take your photo off: tap \"Edit profile\".",
          "Sign out on every phone and computer at once: in Settings in the app, under More on the site.",
          "Block somebody: tap the three dots on their page. They can no longer add you to a team, a club or an auction or make you a scorer, and what they ask does not reach you. Your lists and searches leave out them and what they made, but not your own matches. Only whoever scores a match can still put you in it, so that the game goes on. The list is under [People you blocked](/blocked).",
          "Report what should not be here: tap the three dots on its page.",
          "Leave a team or a club: on its page.",
          `Get a copy of what we have about you, or have something put right: write to ${MAIL}.`,
          "Leave for good: [delete your account](/account/delete).",
        ],
      ],
    },
    {
      title: "What happens when you delete your account?",
      body: [
        "It happens at once, and nobody can undo it. This goes:",
        [
          "the account you sign in with, and your email address",
          "your name, @name, photo, city, role, and how you bat and bowl",
          "your settings, what you follow, who follows you and whom you blocked",
          "your place in teams and clubs, and your say over matches, streams and auctions",
          "invitations to your email address, and unanswered ones you sent, unless others run that match, tournament, club or auction too",
        ],
        "This stays: matches with their scores, and teams, clubs, tournaments and auctions. They belong to the others in them too. A club you own goes to the admin who has been there longest. Your name is taken out: \"Former player\" stands there instead, with no photo and no page. The numbers of a match do not change.",
        "We keep the code of the account: where it stood, without your name, and in a note with the day it was deleted. A picture of you that was taken off because of a report stays its 180 days, with that code beside it.",
        "If you sign in again later, you start with an empty profile.",
      ],
    },
    {
      title: "Your name is here, but you never signed up?",
      body: [
        "Whoever scores a match or runs a team can type in who played. That makes a page with the name and the scores. We take phone numbers, email addresses and links out of such names.",
        "If it is you:",
        [
          "Make the page yours. Sign in, open it and tap \"That's me\". Sometimes the captain has to say yes first. Then you decide about the name and the photo.",
          "Or have your name taken off. Tap the three dots on the page, then \"Report\", and say that it is about you. You need no account for that.",
          `Or write to ${MAIL}.`,
        ],
        "The scores stay, because they belong to the match. \"Name removed\" then stands beside them.",
      ],
    },
    {
      title: "What about children?",
      body: [
        "Nobody under 13 may have an account. Whoever is under 18 needs a yes from a parent or guardian first.",
        "Children play cricket too, so a child's name can be in a match that somebody else scores. Whoever adds a child needs a yes from a parent or guardian, for the name and for a photo.",
        `Parents and guardians: write to ${MAIL} and we take your child's name or photo off.`,
      ],
    },
    {
      title: "How is it kept safe?",
      body: [
        "Everything is encrypted on its way between you and us. Nobody can change a score, a name or a picture directly: our server first checks who is asking and whether they may.",
        "Do you think somebody else is using your account? Sign out on all devices, change your Google password, and write to us.",
      ],
    },
    {
      title: "What if this text changes?",
      body: [
        "The day at the top says when it last changed. When something important changes, we ask you to accept it the next time you open OpenScorer or Scorer.",
        "What you may and may not do here is in the [Terms](/terms).",
      ],
    },
  ],
};
