# OpenScorer on Google Play

What the owner does by hand, in this order, with the answers ready to copy. Google's rules were read at the source on 24 December 2026 and change now and then: where a form says something else than this page, the form is right.

## What is ready

| Google asks for | Where it is |
|---|---|
| A privacy policy, on the web and in the app | `https://openscorer.in/privacy`; in the app under More, Settings |
| Terms, accepted before somebody puts anything in | `https://openscorer.in/terms`; under the sign-in button, and asked once of everybody who was here before |
| A way to delete the account, in the app and on the web | More, Settings, "Delete your account"; `https://openscorer.in/account/delete` |
| Reporting what others wrote, and blocking people | "⋯" on every player, team, club, tournament and match; "People you blocked" in Settings; the reports are read under More, Reports. A picture reported as naked or sexual is hidden at once, until somebody has looked |
| Somebody to write to, and who looks after complaints (the Grievance Officer of India's rules, `OFFICER` in `src/lib/legal/text.ts`) | support@openscorer.in; `https://openscorer.in/contact`; in the app under More |
| A file for Android 16 (API 36), also for 32-bit phones | the workflow below |
| No other way to update than the store | the store's file does not offer the one on the Releases page (`FROM_PLAY` in `mobile/src/bridge/env.ts`) |

Who reads the reports is written into the database once, by hand: Firebase console, Firestore, collection `moderators`, a document whose id is the person's own user id (Authentication, Users, "User UID"), with any field in it.

India's IT Rules give so long for each: 2 hours for something naked or sexual and for somebody who pretends to be somebody else, 36 hours for what is hateful, for a picture that does not belong here and for what is about the person who writes, 7 days for the rest. The list says until when and has the most urgent first. A hidden picture waits for a decision without a clock, but its owner may miss it. Nothing rings by itself: open the list every day, or have the log send a mail for `[report]`. A report about a child also goes to the police, at cybercrime.gov.in or 1930. What is taken off is kept for 180 days, should they ask for it, and is deleted the next time somebody opens the list after that.

## 1. The file

On GitHub: Actions, "Android app", Run workflow, branch `main`, tick "For Google Play". After about a quarter of an hour `Scorer-for-Google-Play` is at the bottom of the run's page; unzip it: `Scorer.aab`. It is signed. Its number goes up with every run, so a file for a new upload always comes from a new run. Make it after the newest app on the Releases page: a phone that has that one takes nothing older from the store.

## 2. The app in the Play Console

Create app: name `OpenScorer – Cricket Scorer`, default language English (India), App, Free. The two declarations below it (the programme's policies, the export laws of the United States) are yours to accept.

## 3. The key: before the first release

**The one step that is hard to take back.** For a new app Google makes a key of its own. Then the store's app would not install over the one from our Releases page (whoever has that would have to remove it first, and lose balls not sent yet), Google sign-in would refuse it, and links would not open in it. So Google gets the key the app has always been signed with:

1. In the app's menu open the page "Play app signing" (Google has it under "Protected with Play", Manage Play app signing; before that it was called App integrity) and choose "Change key".
2. Choose the app signing key of your own, from a Java keystore. The page gives a small program (`pepk.jar`) and the line to run it with. The key's name in the keystore (alias) is `openscorer`. It asks for the password of the keystore and for the key's: both are the same one, in the file beside the keystore.
3. Upload the file it makes.
4. Check: the SHA-1 the page shows under "App signing key" is `D2:09:DB:34:DC:7C:79:FA:11:30:D3:11:17:85:38:F6:84:F4:87:26`. If it is another one, stop: nothing may be released yet.

This can be changed until something is released to an open test or to everybody, and not after that. If Google's own key is there for good one day: every SHA-1 and SHA-256 of that page goes into the Firebase console (Project settings, the Android app) and the SHA-256 into `src/lib/app-links/asset-links.ts`.

## 4. The forms ("App content")

| Form | Answer |
|---|---|
| Privacy policy | `https://openscorer.in/privacy` |
| App access | "All or some functionality is restricted": scoring needs a sign-in. The note for the reviewer: *Everything can be looked at without signing in. To score a match or make a team: More, Sign in, Continue with Google. Any Google account works; no invitation, payment or approval is needed.* If they still ask for a login, make a new Google account for them, without two-step verification |
| Ads | No |
| Content rating | Your email; category "All other app types". Violence, fear, sexuality, language, drugs: no. People can put in content of their own that others see (names, photos): **yes**. They can be reported and blocked: yes. It shares where somebody is: no. Things can be bought: no. Gambling, real or played: no (a player auction uses made-up points and nothing can be won) |
| Target audience | 13 to 15, 16 to 17, 18 and over. Not made for children |
| News, health, government, financial features | No to each |
| Advertising ID | No |
| Data safety | The next table |

**Data safety.** Collects data: yes. Encrypted on the way: yes. If it asks how accounts are made: OAuth (Google). Can be deleted on request: yes, `https://openscorer.in/account/delete`. Shared with others: no for each (Google and Cloudflare work for us; what somebody makes public they show themselves).

| Google's name for it | Collected | Must it be given | Why |
|---|---|---|---|
| Name | yes | with an account | App functionality, Account management |
| Email address | yes | with an account | App functionality, Account management |
| User IDs | yes | with an account | App functionality |
| Phone number (a club's contact number) | yes | optional | App functionality |
| Other info (town, how you bat and bowl) | yes | optional | App functionality |
| Photos | yes | optional | App functionality |
| Other user-generated content (scores, comments, names, reports) | yes | optional | App functionality |
| Other actions (what you follow, whom you blocked, how much you made today) | yes | optional | App functionality; Fraud prevention, security, and compliance |
| In-app search history (what you type into the search; "processed ephemerally", as it is kept nowhere) | yes | optional | App functionality |
| Crash logs, Diagnostics | yes | required | Analytics |
| Everything else: location, contacts, messages, calendar, health, payments, files, browsing, device or advertising ids | no | | |

## 5. The page in the store

- **App name**: `OpenScorer – Cricket Scorer`
- **Short description**: `Score cricket ball by ball. Live scorecards, tournaments and player auctions.`
- **Category**: Sports. **Email**: support@openscorer.in. **Website**: `https://openscorer.in`
- **Full description**:

```
OpenScorer is a free scoring app for the cricket you play: a Sunday match, a club season, a tournament with an auction before it.

SCORE BALL BY BALL
- One tap a ball: runs, extras, wickets, who caught it
- Goes on without a signal: balls are kept on your phone and sent when it is back
- Two people can score one match from two phones
- Undo, correct an earlier ball, change a player, swap the strike
- Any number of overs, two innings a side, matches over several days, targets after rain

FOLLOW LIVE
- Send the link of a match: friends and family follow it without an account
- Scorecard, every ball, partnerships, overs, worm and run rate
- The report as a PDF, a picture of the score to share

TEAMS, CLUBS AND TOURNAMENTS
- Squads, a player's runs and wickets over the years, a club's records
- Leagues, groups and knockouts: points table with net run rate, semi-finals and final
- Player auctions with a purse for each team, bids called in the hall or made from the owners' phones, and a big screen for everybody

YOURS
- No ads, nothing to pay
- Your profile, your photo, your numbers. Somebody scored for you before you had an account? Tell the app "This is me"
- Delete your account at any time, in the app

Questions or a mistake to report: support@openscorer.in
```

- **Pictures**, all ready: the icon is `docs/store/icon-512.png` (512 × 512, a full square: Google rounds it itself and makes see-through corners black, as those of `public/icon-512.png` are); the wide one ("feature graphic") `docs/store/wide-1024x500.jpg`; six of the app on a phone, `docs/store/1-score.jpg` to `6-auction.jpg`, in that order (sent all at once they arrive mixed: attach them from the asset library, ticked in order). They show made-up teams and players. For newer ones: 9:16, as Google asks (these are 1215 × 2160), and never a real person's name or photo without asking them.

## 6. Twelve testers for fourteen days

A personal account made since November 2023 may not publish to everybody at once. First a **closed test**:

1. Test and release, Testing, Closed testing, a new track or "Alpha": upload `Scorer.aab`, release notes, countries (India at least).
2. Testers: a list with their Google addresses. At least **twelve** must open the link of the test, tap "Become a tester" and install from the store. Take fifteen or more: whoever leaves counts no longer.
3. They stay in for **fourteen days in a row**, with twelve at any time. Newer files may be uploaded meanwhile. Google looks at whether they really used it: score a real match or two with them.
4. Then the Dashboard offers "Apply for production". It asks how the testers were found, what they said and what was changed. The answer takes up to about a week.

Who has the app from our Releases page keeps everything when they become testers: the store's app installs over it (that is what step 3 is for).

## 7. When it is public

- The page for Google sign-in (Google Auth Platform, Branding, in the Cloud console) wants the addresses of the policy and the terms too.
- The app from the Releases page still offers the next file there: `src/app/api/app/version/route.ts` names the store's page then, and everybody ends up in the store.
- "Tell somebody about OpenScorer" (`mobile/src/app/(tabs)/more.tsx`) sends the site's address: the store's goes in then.
- Anything new that is collected or sent to somebody (push notifications, App Check, statistics) belongs into the privacy policy (`src/lib/legal`) and the data form **before** it is switched on.
