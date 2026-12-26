# The phone apps

One Expo (React Native) project in `mobile/`, for Android and iOS. On a phone it is called **Scorer**; the site, and the accounts both use, are OpenScorer. App id `in.openscorer.app`, link scheme `openscorer://`.

## Why it is built this way

Scoring is the heart of the product, and the site's scoring code has years of match days in it: the queue that keeps balls without signal, undo, two scorers on one match, corrections. Writing that a second time would mean two sets of rules that drift apart, and a ball that counts differently on a phone. So the app **runs the site's own code** and has only its own screens.

| Part | Where | Shared with the site |
| --- | --- | --- |
| Rules, score arithmetic, queue, undo | `src/lib`, `src/app/matches/[id]/score` | yes, the same files |
| Reading data, live updates | `src/lib/firebase`, `src/lib/hooks` | yes |
| Writing data | the site's server actions, over `/api/app/{area}/{name}` | yes, the same functions |
| Screens, buttons, sheets, colours | `mobile/src` | no, native |
| What a browser has and a phone has not | `mobile/src/bridge` | replaced file by file |

`mobile/metro.config.js` makes `~/` mean `../src/` and swaps the files and packages a phone needs its own version of (device storage, page visibility, haptics, toasts, navigation, sign-in, server actions). To add one, put the replacement in `mobile/src/bridge/` with the same exports and list it there.

## What is kept on the phone

- **Balls not sent yet**: `localStorage`, which on the phone is SQLite, written before the tap is over. Losing one would cost a ball.
- **Copies of the match, for opening without signal**: their own SQLite file, written in the background (`bridge/device-store.ts`).
- **What was opened from the search**, six at most, that somebody put the first steps on Home away, which new version was put off, and which finished matches are not to be asked about their club again: `localStorage` too. What was opened keeps its name and picture with it; its page puts both right each time it is read (`asItem` of `Detail`), and takes it off the list once it is gone.
- **Which match somebody made or scored here last**, until they sign out: `localStorage` (`lastScored`). New match offers its scorers again.
- **Who somebody said they are**, until they have read how that ended ("This is me", below): `localStorage`, for each person who signs in on the phone.
- **Which version of the terms somebody accepted**, and when they last saw the rules in short, until the next person accepts them: `localStorage`. A yes counts there at once, and the server hears of it when it can be reached; of the other it never does.
- **A list of names pasted for an auction or for a team** (each team has its own), until it is in or emptied, or somebody signs out: `localStorage` (`~/lib/auction/pasted-text`).
- **Reports and other files** one sent or saved from here: in the app's cache, for an hour (below).
- **Whom they blocked**, so that the lists leave them out without waiting; what was reported from here without an account, for a week, so that it goes only once (but a report of something naked or sexual always goes: it may be another picture by now); and how many reports wait, for who reads them (below): `localStorage`. Signing out clears the first and the last.
- **What is on screen now**: Zustand and React Query, as on the site.

## Balls sent with their match closed

A scoring page sends its own queue while it is open. With it closed, `mobile/src/sending` does, by the same code (`flushPendingActions`: same route, same ids, same "not saved" list):

- **The app is open on another page**: when the connection comes back, the app comes to the front, a scoring page closes or somebody signs in; after no reply, again every 30 seconds.
- **The app is closed or in the background**: a task (`expo-background-task`) the phone runs when it has a network. Android at the earliest every 15 minutes, an iPhone when it likes (often at night, and never after the app was swiped away). It is registered only while something waits. A woken app loads `index.js` and no screen, so nothing it needs may live in a component.

The rules, tested in `src/lib/app-sending`:

- An open scoring page is the only one to send its match (`src/lib/queue-owner.ts`). In the background it is asked to. A page that opens during a send waits for the reply, 4 seconds at most, before it reads the match. A reply that comes to a page closed or covered meanwhile is passed on to the open one (`tellOwner`), or its next ball would be refused as if another phone had scored. What still waited there for its turn is sent by the open one too (`passOn` in `useScoring`): missing on its screen, a ball would be entered twice. Opened twice, only the upper page sends, and keeps what is read: the one underneath shows what was scored there as soon as it closes, and reads the match once.
- Only the person who scored a match sends its balls, and only once the sign-in is known.
- A round ends at the second time without a reply. Everything stays, in order.
- A read of the match names the last actions it holds (`applied` in `getScoringState`). What is still queued of those only missed its reply and leaves the queue, so no ball counts twice. A read from before a ball was saved is not shown; it is read again.
- The confirmed state kept for opening without signal is not used once balls have left the queue behind the page's back (`noteSentElsewhere`); it is read again right after.
- Refused balls are on the match's "not saved" list. If that happened in the background, one quiet notification says so where notifications are allowed; it never asks.

To try it on an Android phone: score with no signal, close the app, turn the signal on, then `adb shell cmd jobscheduler run -f in.openscorer.app <job id>` (the id is in `adb shell dumpsys jobscheduler | grep in.openscorer.app`). The iPhone simulator has no background tasks.

## Everything else a scorer does

The keypad and the board are the page. All the rest is a line that comes when the moment asks for it (`scoring/banners.tsx`, `after-match.tsx`) or a sheet from Match tools. `useScoringScreen` has the state and every action; a sheet adds neither. What is arranged, worded or counted lies in files without phone code (`words.ts`, `tools.ts`, `fix.ts`, `settings.ts`, `rain.ts`, `squad.ts`, `people.ts` in `mobile/src/scoring`), tested in `src/lib/app-scoring`.

- **Match tools** offers only what makes sense now, in four groups. `toolGroups` decides; a new tool goes there first, with a test for when it is not shown.
- **A change the server refused** stops everything after it, so the page says which one and why, under the score. It can be sent again or let go. What is gone for good is always asked about in the same place and the same way (`scoring/ask.tsx`).
- **The last batter bats on alone** where a match's rules say so. With nobody left, "Who comes in?" has a key for it, and the tap turns the rule on for both sides. The row under them says so then, and a tap on it brings in somebody who came late. "Swap ends" is off, and the wicket sheet does not ask who is out. Whether an innings is over comes from the shared rules (`wicketsOfInnings`), never from the number of wickets.
- **Any ball can be corrected**, after the match too: innings, over, ball. Before it is saved the sheet says what becomes of the ball, the total and the target; the server's own rules work that out (`edit-check.ts`, `fix-mistake.ts`). The sheet starts from the ball as it is now, with what was put right a moment ago. While the balls are read again Save waits for them: the other scorer may have changed it. Ends and the bowler of an over are worked out from every ball, so they wait until the log is there. A sheet may be closed before its answer (`useSave.ts`): what is on its way is not sent twice, and a late answer closes only the sheet it was sent from.
- **Match settings** stop where the server would refuse (fewer overs than bowled) and send only what was changed. Cutting the overs leaves a target alone; the sheet says so and leads to "Change the target", which saves them on the way. The format (T20, T10, ODI) is only what the match is called, and only with that many overs: this it says too.
- **Rain stopped play** (`scoring/rain-sheet.tsx`, a row in a chase; "Change the target" and "Abandon the match" lead there too) goes by the site's sums, for one stop. "Play goes on": the score fills in the new target (`targetAfterStop` in `src/lib/dls.ts`), before the chase or in it; only the overs are left to choose, and they stop where the server would refuse. "No more play today", once a ball of the chase is bowled: who has won by the par score (`src/lib/end-by-par.ts`), and the match ends when they say so twice. The balls that wait go first, then one request with the score it was worked out from: another one by now, and the sheet stays with who wins now (`endAfterRain` in `rain.ts`). A chase whose target or overs were changed before has to be worked out by hand, and the sheet says how.
- **What comes next** is the first row under "Share the result" (`use-next-step.ts`, the site's too): the tournament's next match that this person may score, with its time; its points table when none is left; "Play again" when it was no tournament's. The next match is read for a scorer only, once, when this one is over and its page is in front. Without a signal the row says that it needs one.
- **A note** can go with a retirement, read among the balls, and with an abandoned match, read in its result. "Other" as the reason waits for it: it is the reason then (`whyAbandoned` in `words.ts`).
- **Squads** are the teams' own. Anybody who scores may add a player. A captain, a keeper or somebody leaving changes the team for its other matches too: that is for those who run it. So is the name of a player without an account, which is seen to be misspelt here first (`teams/name-form.tsx`, the team page's too), unless they are another team's (`guests` of `useTeamViewer`). The board says the new one at once, as it takes names from the squads, and a ball that waits stays in the queue as it is. Who has no account is asked once for a side; about somebody not known there, who may have been added a moment ago, it is asked again (`useTeamViewer`).
- **Another scorer's** correction or undo is said by name for some seconds (`other-scorer.tsx`), from the live score everybody follows. That they score too is said once: their balls show on the board. A question they answer first, who bowls or who comes in, goes by itself (`use-answered-elsewhere.ts`, the site's too).
- **"Where did it go?"** (`shot-question.tsx`) is asked only by a scorer who switched it on in Match tools, after fours and sixes or after every run. The ball counts first, and the keys stay free: the question lies over the batters and goes by itself. For as long as it stands the ball is held back from being sent (`src/lib/held-ball.ts`), so that the answer can go with it: no ball can be given a place later. Anything that comes over the question, or after it, lets the ball go as it is. Not asked: a ball that ends the innings, as the page waits for the server then; one of a match with a limit of balls in an over, as those are sent straight away; and one scored within two minutes of somebody else's, as a second ball of theirs would have the one held back refused. After an over's last ball the bowler is asked for once the question is gone.

**Without a signal**: balls, a correction in the over on show and a new player are kept and sent later, by the shared queue. Scorers, settings, the target, the end after rain, roles, a corrected name, a draw, an abandoned match and the player of the match need the server. Their button says so; nothing of ours keeps them for later.

One sheet at a time: a second question takes the place of the first, and closing it goes one step back. The phone's own share sheet is opened while ours is still there, as on an iPhone it would close with it.

## Who is asking

The app signs in with Firebase and sends its ID token with every request (`Authorization: Bearer`). The server never looks at a cookie on that door, and a request with a cookie and no token is refused. What it sends names the site as its `Origin`, as a browser does: a route that asks nobody to sign in (a name for an auction) knows the site's own pages by nothing else. A phone reads public data straight from Firestore, under `firestore.rules`; what the rules keep from it (a club's members) comes from an action in `src/app/api/app/actions.ts`.

Whose name and photo the app shows is their profile's, as everybody else sees it: `POST /api/app/session` answers with it at the sign-in, at each start and when the app comes back after ten minutes (`["me", uid]` in `bridge/auth.tsx`), and lets somebody who was invited meanwhile in at the same time. The account on the phone only knows what Google said at the first sign-in; it is brought in step, so that the next start has the right name and photo before anybody answers.

A photo uploaded here comes small from the site's image service, which takes nothing else (`ui/picture-source.ts`). Somebody without one has Google's in their profile: that is asked for from Google itself, in the size needed.

## The terms and the privacy policy

The words are the site's (`src/lib/legal`), drawn with the app's pieces (`mobile/src/legal`), so they can be read without a signal. An app has the text it was built with: a change reaches a phone with the next version.

Signing in accepts them, as the line under the button says. Who was signed in before there were any is asked once by a sheet that hangs in `_layout.tsx` (`TermsSheet`): on Home, or before the first page where something can be made (`asksOn`, tests: `src/lib/legal`). It is never over a match or an auction, and comes only once the server has said that it knows of no yes. Closed on Home it stays away until the app is started anew; closed before a form it leads to Home.

Three months after the yes, and after every OK, a card on Home says the rules in short (`legal/rules-again.tsx`). It is never there together with the question.

## The score on the lock screen

`mobile/src/live`. While somebody scores, their phone shows the score as a quiet notification (Android) or a Live Activity (iPhone). It is for the scorer only: a phone stops an app in the background, so for somebody *watching* the figure would freeze and be wrong. That needs messages pushed from the server (Firebase Cloud Messaging and Apple's push keys).

With two scoring pages open, one over the other, it is the match of the one opened last. Closing that one gives the place back to the one under it (`showTop`).

The function marked `"widget"` runs outside the app. It sees its arguments and nothing else: no constants from the file, no hooks.

The Live Activity brings its own dark ground. A lock screen can be black while the phone reports light colours, and dark words were lost on it.

## Links to the site

On Android a link such as `https://openscorer.in/matches/<id>` opens in the app. Three things make that work:

- **The app asks for them**: `intentFilters` in `mobile/app.json`, by folder (`/matches/`, `/players/`, `/teams/`, `/clubs/`, `/tournaments/`, `/join/`). The rest of the site stays in the browser. It is part of the app as it is built, so a phone needs a new version after a change there.
- **The site agrees**: `/.well-known/assetlinks.json` (`src/lib/app-links/asset-links.ts`) names the app and the key it was signed with. The phone asks for it when the app is installed, so the site has to be deployed first. An app signed with another key, a development build for one, gets no links by itself. Google Play signs with its own key: add its SHA-256 to `SIGNED_BY` there.
- **The app decides where to**: `mobile/src/app/+native-intent.ts` sees every link before the router does and asks `mobile/src/links/where.ts`. A page the app has opens there, with its `?tab=`. The address of a report or a spreadsheet opens the page that gives it out, with the sheet for it (`FILES` there, `useAsked` where that sheet is). A match's page may lie open in the background since before the last ball: it is read anew first (`LinkToReport`). A page only the site has opens in the in-app browser, with the match, club or tournament it belongs to behind it.

**An invitation** is the link to the match, tournament, club, team or auction itself with the email it is for: `?invite=<email>` (`src/lib/invited.ts`). The page has a card on top then (`mobile/src/invite`): signed out it says what the invitation is for and which account to sign in with, to somebody else whom it is for. In the auction it stands where owners are asked to sign in. It is only words. What they may do comes from the invitation on the server, which takes it up while the sign-in page is still open, so that page has everything read anew (`sign-in.tsx`). Scoring leads whoever may not score to the match: that is where a scorer's card is, and from there they go on to scoring by themselves. Who is signed in as the one it was for and may not score all the same hears so in a toast on the way, as invitations are taken back; the stream's page says it where its settings would stand. Who is to score a whole tournament goes on to its matches. On an iPhone Google begins with the invited account. Android asks which one: its hint has to name an account that is on the phone, and nobody has tried what it does with another.

A new page on the site or in the app under those folders is checked by `src/lib/app-links/app-links.test.ts`. If it fails, change the lists in `where.ts`.

To open a page of the site from the app use `openSitePage` (`mobile/src/links/site-page.ts`), not `Linking.openURL`: Android would hand our own link straight back to the app.

On a phone with Android 12 or later, `adb shell pm get-app-links in.openscorer.app` says `verified` beside the site when all is well. `adb shell pm verify-app-links --re-verify in.openscorer.app` asks again.

An iPhone still opens these links in Safari. Missing for it: an Apple team id, `associatedDomains` (`applinks:openscorer.in`) under `ios` in `app.json`, and `/.well-known/apple-app-site-association` on the site with `<team id>.in.openscorer.app` and the same folders. `+native-intent.ts` is ready for them.

## What a phone can do that a page cannot

- **Each ball said aloud** (match tools). The words and the moment are the site's (`src/lib/spoken-ball.ts`): it follows the balls on screen, so an undo that was refused is not said. The voice is the phone's own (`src/bridge/speech.ts`).
- **Pictures for the group**: the score and the player of the match (`matches/score-picture.tsx`; the words: `picture-data.ts`), a table, the times of a tournament's matches, a sale in an auction, all its squads, one team's squad. Each is an ordinary view, as wide on every phone and never with larger text, captured and handed to the phone's share sheet; if that fails, the link goes (`share/send-picture.ts`). Crests and photos in it use React Native's own `Image` (`PictureFace`): `expo-image` keeps them in graphics memory on Android, and such a view cannot be captured.
- **A new picture** goes into `<PictureView />` (`share/picture-view.tsx`), as the last four do. It is light on a dark phone too, waits two and a half seconds at most for photos that are on their way (initials stand in for the others), and is laid out smaller where a phone could not draw it in one piece (`MAX_PIXELS`, the site's).
- **Press and hold on a match** opens one sheet for the whole app, `<MatchSheet />` in the root layout. Cards only call `openMatchMenu`. "Score this match" is there for who made the match or is one of its scorers: a list knows no more without extra reads.
- **Shortcuts on the icon** (`shortcuts/`; which ones: `choose.ts`). The match being scored is remembered by the scoring page and looked up again whenever the app comes back. `plugins/with-shortcuts.js` draws Android's icons, and on an iPhone keeps the shortcut that started the app: with SDK 58 `expo-quick-actions` misses it. Its helper for `expo-router` does not fit SDK 58 either; we do without.

The voice, the picture, the shortcuts and the phone's Downloads need native code: a new build, not only new JavaScript.

## Reports and other files

The app gives them out itself, never by way of a browser: `mobile/src/files`. What there is, its words and its name lie in `app-files.ts`, without phone code; tests in `src/lib/app-files`.

- **What there is**: a match's report from its first ball on (Share, and "⋯" once it is over), a club's figures (all of them in its "⋯", one table on its leaderboards), and of an auction that is over its report and two lists. The server makes the PDFs and the club's spreadsheet, and the app's token goes along, so a private club's members get theirs. The auction's lists are made on the phone.
- **Two rows for each** (`<FileList />`, always in a sheet): share it, or download it. On an iPhone it is one row, as its share sheet saves and prints too. Before Android 10 it is only shared: an app has no Downloads to put it into there, and that share sheet only sends. While balls of a match still wait on this phone its report waits too: the server would make it without them.
- **Downloads** are our own module, `mobile/modules/downloads`: Expo's file system would ask for a folder first. `MediaStore` takes a file without asking, and gives a second one of the same name a "(1)".
- **One at a time**, for 40 seconds at most: the server may have to wake up. The sheet can be closed meanwhile. Then nothing opens by itself: a message offers the file. With another app in front it waits until they are back.
- **A file is kept** for two minutes, so that shared and then downloaded it comes once, and for an hour for the app it was sent to. A club's figures are fetched each time: nothing tells the phone that one was put right. When somebody signs out all of them go, and what is on its way comes to nothing.

## On a match's page

**Behind "⋯"** (`matches/more-sheet.tsx`; what is offered to whom, and in which words: `more.ts`). It is shown in the `<MatchSheet />` that a held card opens too. A row leads to a step inside that sheet: the cross, back and a pull down go one step back, and none of them while a change is being sent.

- Who may do what is asked once the sheet is open, with the site's own questions. "Report this match" is there for everybody, so "⋯" always is.
- "Play again" is there once a match is over that was no tournament's, for who scored it and who leads or plays in one of its teams (`mayPlayAgain`). Anybody else could choose neither team.
- "Scorers", until the match is over, is the scoring page's own sheet (`scoring/scorers-sheet.tsx`). Before the match that page asks for the toss first.
- Day and time are by the phone's clock, as on the site. A tournament's page has the same form for each of its matches (`matches/move-form.tsx`). All of it is sent each time: the server takes off the ground and the umpires who are not.
- "A side did not turn up" (`matches/no-show.tsx`) is there for the scorers until the match begins: which side, then a button that names the winner, because nothing opens the match again. The words are the site's too (`src/lib/no-show.ts`). Points or the next round are promised only where that is certain. Once it has begun, "Abandon the match" on the scoring page does the same.
- After a delete the app goes back past every page of the match, the one for scoring too, and asks every list again. A second later it drops what it kept of the match: before that, the page would lose what it shows while it slides away.
- The ball-by-ball file is still given out on the site only. What it holds and what is said of it is there (`matches/ball-file.ts`), without a row yet.

**"Add this match to Tigers?"** (`matches/club-suggestion.tsx`) is asked of who may change its club, once a match with players of that club is over: on the scoring page and in the match's summary, until it is answered on this phone (`club-asked.ts`; a club chosen behind "⋯", or none, is an answer too). It comes after three reads, so it stands below what is read and tapped first. "Add it" opens the step behind "⋯" with the club chosen (`openClub`); left from there, the sheet closes.

**Replace a player** (`/matches/[id]/players`, the site's address; `matches/replace-sheet.tsx`, its lists and words: `matches/replace.ts`) is for somebody recorded by mistake, during the match and after it. Three ways lead there: "⋯", Match tools, and "Somebody else played" in the squads (`?player=`: with that one open).

- What was scored here goes first (`sendBallsFirst`): a ball that waits still names the wrong player. If it cannot be sent, nobody is replaced.
- The scoring page that lies below reads the match again before the sheet says that it is done (`readAgain` in `sending/send-waiting.ts`): the next ball names who really plays. If it is closed, the copy it opens from without a signal is renewed. On another phone it hears of it like of any change made elsewhere, and a ball scored in the second or two before that is refused and goes to "Not saved". All of it: `replaced-player.test.tsx` beside `use-scoring-screen.ts`.
- An answer lost on a weak signal: the match, read again, says whether it was done.

**Player ratings**, first on Stats (`matches/ratings.ts`): the site's points (`rankPlayersByImpact`) over ten, in the lines of `leaders`. The sentence below them says what a run, a wicket and a catch count. Its test works these out, so it fails when the site's rules change.

## Streaming a match

`/matches/<id>/stream`, the site's own address (`mobile/src/streams`). The link that lays the score over a video is for everybody, and so is "More" (`more.tsx`: a link that waits for a late camera, or shows lines at the edges). What the stream shows besides is for the match's scorers and streamers: they see the rest of the page (`settings.tsx`), in the order in which it is done.

- **What is on the picture** is `overlay_state/{matchId}`, read and changed by the site's own hook (`useOverlayProducer`), which runs here as it is. Nothing is offered before the state was read once. `use-desk.ts` has two ways to change it. `choose` is for what is set (the look, colours, rules, sponsors): it shows at once, and what is tapped while another is on its way follows it, so that several switches can be turned one after the other. `tell` is for the picture itself: one at a time, and what is tapped meanwhile is not kept, as a graphic that comes late is wrong. Both say why one did not get there, and then it goes back.
- **How it looks** (`look.tsx`) is chosen with pictures: `public/overlay/looks/<id>.webp` from the site, one for each look of the manifest, and a drawing for each place of the score bar. The names, pairs and words are the site's (`src/lib/overlay/choices.ts`). A picture is in the look's own colours; that is said when the stream has others.
- **What comes by itself** (`by-itself.tsx`) has one switch for all of it and one for each rule (`AUTO_RULE_GROUPS`).
- **Its sponsors** (`match-sponsors.tsx`) are a copy of the club's or the tournament's, put there or brought up to date with a tap. A match with neither can have names alone, and any match a line on the score bar.
- **Drinks, rain and one's own words** stay until somebody takes them off (`durationMs: -1`). While the match is on they stand at the top of the page, with the way to the remote.
- **The remote** (`/matches/<id>/graphics`, `remote.tsx`, its words in `remote-words.ts`) is for somebody at the ground who does not score: what is on the picture now and the one key that takes it off, always in sight; under it the six keys used most; then every group of the list the site's control room has too (`DESK` in `src/lib/overlay/desk.ts`), each opening a sheet. A card goes after 20 seconds and a line after 8, unless the key is held or "Until I take it off" is on. "Now" is what the server has (`there` of `use-desk.ts`), not the tap on its way, and what goes by itself ends by the server's clock (`pictureEndsAt`, `strapEndsAt`, `serverAhead`). What cannot be shown is grey, with a reason that is true at every hour of a match, and every key keeps its place. Whether it goes over the whole picture, is a line by the score or plays once is a small drawing on the key, explained once above them; a second line only says whom it is about, or that reason. The tournament's tables are read by the stream itself: the remote reads them only to say when there is nothing in them, and offers the keys when it cannot. Without signal all are grey, and nothing is kept for later. After a minute in a pocket it asks afresh what is on (`POCKET_MS`, "Reconnecting" until then), as nobody tells a phone that its connection has gone. Whoever is taken off as streamer hears it with the next ball, or at their next tap. What comes by itself is worked out on the stream's own page, and the remote does not say it (it could: `runShow` in `src/components/overlay/show/director.ts` tells it from the live row).
- **A held score** is said to whoever scores, too (`held.tsx`): nobody at the ground sees that the stream stands still. That listens to one document, read as the page opens and after a pocket, never for a ball.
- **Steps and help** for PRISM, OBS and vMix are one text with the site (`src/lib/overlay/stream-help.ts`), and so is what stands behind "More". Buttons are called what the tool's own help pages call them.
- **The code to scan**: the server gives its squares (`getLinkCode`), because the package that works them out is not in the app.
- The app must never take links to `/overlay/`: a phone that films would open the app instead of the score.
- **Who runs the graphics** (`streams/streamers.tsx`, also behind Scorers) is for the match's scorers to say. Whoever was invited and has not signed in yet stands below, as with the scorers (`scoring/invited-scorers.tsx`): the message goes out again, or the invitation is taken back, for this stream alone. The list with its search is the same as a tournament's scorers have (`scoring/named-people.tsx`): each gives it its words and its actions.

**Sponsors** (`sponsors/[scope]/[id]`, of a club or a tournament) and **the links of a club's grounds** (`clubs/streams`) are behind the "⋯" of each. A logo is never cut and keeps what is see-through (`shrinkLogo` in `photo/picture.ts`); it goes by `POST /api/app/photo/sponsor`. A new logo or link carries a request id (`data/one-request.ts`), so that asking again after a lost answer makes no second one.

Still only on the site: a preview of what is on air, how long each thing that comes by itself stays, the volume of the sound, a line in several forms, keys for a Stream Deck, and a replay scene in OBS that is not called Replay.

## What is felt in the hand

Code says what happened (`play("tick")`, `play("six")`), never how it feels. `<Press>` gives a tap its feel, and gives none when what it does had one: one action, one feel.

- **What the match did** (`RESULT_FEELS` in `feel/patterns.ts`: runs, a wicket, an undo, the end of an over) is a pattern of ours, so that a scorer who looks at the game can tell it apart.
- **What only answers a finger** is on Android the phone's own feedback (`feel/system.ts`), chosen by the version of Android, as an older phone refuses a newer one. It follows the phone's own setting for touch feedback. So does everything on a phone whose motor cannot tell strengths apart. An iPhone plays our patterns for all of it.
- The tab bar is felt when a finger on it opens another tab, not when a link or back does.
- Who only watches a match feels a four, a six and a wicket.

"Vibration" in Settings turns all of it off. A new feel needs a pattern, its Android name and a line in `src/lib/app-feel/feel.test.ts`; TypeScript asks for the first two. An emulator has no motor: try it on a phone.

## Home, Matches, the search and the star

What stands where is chosen without phone code, in `home/home-parts.ts` and `matches/list-parts.ts` (tests: `src/lib/app-home`, `src/lib/app-ui/list-parts.test.ts`). The lists come from `data/matches.ts`.

- **All five tabs are drawn when the app starts**: the tab bar does that. So a tab reads only once somebody has looked at it (`useOpened`, `data/in-front.ts`), and reads again what is old when it comes to the front (`useKeptFresh`). A new tab needs both.
- **Home tells each match once**, where it says most: on now (mine first, then those I follow), mine today, my next ones, mine that never started, what I follow, everybody's next ones, results. The main button goes on with the match scored on this phone, or begins the one that is due. When it could be more than one it does not guess, and is "Start a match".
- **What it costs** is counted in `src/lib/app-home/reads.test.ts`: Home some 50 reads and one for each live match, Matches 20 for each part, a search 5 to 40. Each part of Home is read by itself, and fails by itself.
- **Long lists** come in parts of 20 (`fetchMatchPart`, `fetchMyMatchPart` in `src/app/matches/match-list.ts`). A part begins again at the time of the last match read, as several start at one time. Those that come twice are dropped. A list that was read on is read again after an hour, not after five minutes, and from its first part: nothing else may make it stale, or every part is read again (`staleTime` in `useParts`).
- **Two letters typed in Matches look through all matches there are**, by title: that has the teams' names in it, unless somebody gave the match another. What is loaded already is found by its ground too.
- **A match that is over** goes from the live ones to the results for one read (`~/lib/listed-match`), also when it ended on the scoring page: the live list, read again, sees who has gone. A result given before the match's own day (awarded, called off, played early) is listed under the day it was given, on the site too: `listedAt` and `latestFirst` in `~/lib/match-groups`.
- **Links**: `/matches?status=` with `live`, `scheduled`, `completed` or `mine`. `?q=` on `/matches`, `/search`, `/players`, `/teams`, `/clubs` and `/tournaments` fills in the search. From a page above the tabs a tab is opened with `router.dismissTo`, and `&at=` makes the same link count again.
- **Following is a star** (`follow/follow-button.tsx`) and not a bell: the app sends no notifications yet. It turns under the finger, and back if the server says no.

## Who leads, and long lists of matches

Two parts the club and tournament pages share.

**`mobile/src/leaders`**: a card per question ("Most runs"), the full list at `/leaders/{club|tournament}/{id}?by=runs`, and three lines for an Overview. Which questions, in which words: `rankings.ts`. The figures and their order are the site's (`src/lib/leaderboard.ts`).

- The phone runs the site's `loadScopeLeaderboard` with its own client: 8 stored documents, however many matches, and the innings in play. No server request. The rules already let anybody read them; for a private club the app still asks the server first (`getClubViewer`) and shows nothing to others.
- That loader takes a read that failed for an empty board, so `data/leaders.ts` hands it a client whose failed reads are errors.
- The same figure is the same place. A rate (strike rate, economy, an average) asks for enough balls, overs or innings: the highest step that ten players clear, else the lowest. The others follow under their own heading, without a place.
- A page that is pulled down refreshes `leadersKey(scope, id)` with its own data.

**`MatchRows`** (`matches/match-rows.tsx`, its words in `row-words.ts`): a row of about 72 dp for a match, under its day, in the order given. It draws 20 and then 20 more each time it is asked: a page that scrolls draws all its rows at once. Past some 200 rows use a `FlatList`. Only a live match has a listener, one for each, as on the site, and only on the page in front. `dated` is for rows that stand alone, as in a search: each says its own day and ground.

## What a match's page tells

`mobile/src/matches`. What is shown, its sums and its words are in files without phone code (`live-figures.ts`, `innings-card.ts`, `turns.ts`, `details.ts`, `record.ts`), with tests in `src/lib/app-match`. The balls and overs in words are in `src/lib/ball-feed.ts`: the site's charts tell them too.

**Summary** (`summary.tsx`):

- A card for each innings with its best three batters and bowlers, two each where a side bats twice. The choice is the site's too (`src/lib/innings-best.ts`). Everybody has all their figures, in the columns of the Scorecard (`innings-table.tsx`). In large letters the figures stand below the name, where they have room to grow.
- Nothing is told twice. The key moments (`turns.ts`) are stands and collapses, and a fifty or a haul only of somebody who is on no card.
- While it is played (`live-now.tsx`): both batters, who bowls and who does from the other end, the last three overs, what it takes, the last wicket. The other end and the overs come from the ball log and are left out until it is there; the sum of the last five overs also when a ball is missing in it.
- "Full scorecard" opens that innings from its start. The page is made anew for it (`key`): `TabbedPage` stays where it was scrolled to when its tab is changed from outside.
- Head to head reads every match of both sides: at once before the start, later only when it is tapped.

**Scorecard** (`scorecard.tsx`): one innings at a time, as on paper, with captain and keeper marked "(c)" and "(wk)" as in the squad.

- A tap on a bowler opens a line below them (`bowler-line.tsx`): "14 dots, 3 fours, 1 six, 2 wides, 0 no-balls", and the way to their page. The ball log is read only then. Where it is not there, or some of their balls are not in it, the line leaves that out: no 0 that nobody counted.

**Balls** (`balls.tsx`): every ball in words, the latest on top. The words are the site's (`src/lib/ball-words.ts`).

- While somebody reads further down, a new ball waits until the top is in sight again. It would push away the line they are reading.
- A long innings is drawn in steps as one scrolls, since the page scrolls as a whole.
- The score after an over or a wicket is counted from the log. Where balls are missing and it cannot be known, none is shown.

**Stats** (`stats.tsx`): the run race and the runs in each over. A touch says what happened in that over, in the words of the Balls tab (`ui/over-chart.tsx`, `ui/over-card.tsx`).

- The card stands above the chart and points at the over. With less room it covers the chart's top. Where that would put it under the finger, it goes to the other side of the chart (`src/lib/over-touch.ts`, the site's too).
- While a finger slides, the card and the mark in the chart are drawn again and the chart is not. So what the gestures and the drawing are made from has to stay the same from over to over: where the compiler does not see to it, `useMemo` does.
- A tap anywhere else on the page closes it. `TabbedPage` hears of every touch (`OnPage`); who has dealt with one says so with `preventDefault`. Never `stopPropagation`: the page would think the finger is still down, and swallow the next tap.
- "Where the runs came from" (`shots.tsx`, its sums in `shot-field.ts`) is the site's wagon wheel, with the same lines (`placeShots`). The names of the parts stand on it, as a phone has nothing to hover with. Only an innings or a batter with a shot that has a place can be chosen, and without one the card is not there.
- The phases of an innings (`match-figures.ts`) are the site's, in overs and not by name: "Overs 7 to 15". The last says how far it went ("Overs 7 to 12.3"). They are left out where balls are missing and they would not add up to the score.

**"Reconnecting" stands in the place of "Live"** while the score may be old: on the page, on the cards and in the rows (`use-line-down.ts`). Without a network that is at once. With bars but no data the listener itself takes minutes to notice, so while a live score is in front `line.ts` asks the database's computer every ten seconds whether it answers. That is not a read.

**Under the score** it says when that last changed, after five minutes: "Updated 12 min ago". Not when the last ball was: balls may be waiting on the scorer's phone. A pause in play is not a frozen page.

## Making something on a weak signal

An action is given up after 30 seconds, and what it asked for may be there all the same. A team or a club made twice has its matches in two places, and nobody can delete a club. So:

- **One request makes one thing.** A new team, club, tournament, match or player goes with a request id (`data/one-request.ts`), and with the same one when it is asked for again after a lost answer. The server knows it (`src/lib/made-once.ts`). A season and an honour go without one: the server refuses the same one again, and says that it is there.
- **What is changed between two tries**: a form for a team, a club or a tournament stays one request, and what the first try may have made gets the new words (`data/use-making.ts`). In a sheet each name is a request of its own. A match with something changed is another match: one too many can be deleted.
- **What is being sent is kept with the page, not in its sheet** (`data/under-way.ts`). Closed and opened again, the button is still busy and a second tap does nothing. `useAct` (clubs, teams) and `useSend` (tournaments) do that for whoever uses them.
- **Two taps at once are one**, on a button and on a row (`once` in `ui/press.tsx`). A busy phone hands on together all taps that waited, before it draws the button grey. A key of the score and a stepper count each of them.
- **A late answer moves nobody.** A sheet closes, and a page opens, only for who is still there (`act` is true, `send` tells `done`). Who has gone on is told, with "Open" when there is a page; so is what the sheet would have shown by itself (an invitation by email: `tellLate` in `data/use-act.ts`).
- **A line that died is found out.** All that Android sends to one computer goes over one open connection. After a dead spot that one can be gone without the phone knowing, and every new request still takes it: without our own module `mobile/modules/sign-of-life` nothing got through for minutes. It has the network library ask each open connection for a sign of life every 15 seconds. An iPhone does so itself. To see it: `adb shell setprop log.tag.okhttp.Http2 DEBUG`, start the app, and look for `PING` in `adb logcat -s okhttp.Http2`.

## A club, and a team

The pages are `app/clubs` and `app/teams`; their parts `mobile/src/clubs` and `mobile/src/teams`. What they show to whom, and in which words, is in `clubs/club.ts`, `clubs/match-parts.ts` and `teams/team.ts`, without phone code: tests in `src/lib/app-clubs` and `src/lib/app-teams`.

- **Who may do what**: `getClubViewer(id)` and `getTeamViewer(id)`, one question a page, answered with the site's own checks. Without an answer (no signal, an older site) it is a visitor's page. The app only hides; the server checks again whatever is asked of it.
- **A private club**: the rules let anybody read a club, so the app asks the server first and shows it to its members only. Others are told just that, and no search finds it. Only older data may hold some: there is no switch for it.
- **Tabs** are there when something is in them. Who runs the club gets the empty ones too, each with the way to begin. They have the names of the site's links (`?tab=hall-of-fame`).
- **One sheet a page** (`club-sheet.tsx`, `team-sheet.tsx`). What it shows changes: `onView({ at: "member", member })`. A phone will not open a second sheet while the first one closes. What an iPhone shows over the app (its share sheet, the browser) stands on ours and would go with it, so ours closes afterwards.
- **A sheet is soon pulled down by mistake**, and what is in it starts anew each time. A form of more than one field is kept until it is saved (`use-draft.ts`: a new honour, a new season).
- **Matches** (`data/match-pages.ts`, for clubs and teams): a team is on either side of a match and no query asks for both. Each side is read by itself, and what is older than the side read least far waits. The first page reads on until five matches are over, for the form. A fixture hours past its time stands with the results. An old season is looked for back to its first day.
- **A list of matches that was read on stays as it is** when the app comes back: ten pages would be read again each time. Pulled down, it begins again with its first page (`readAgain`). Its key begins with "matches", as what changes under "app" (a member, a player, a season) changes no match.
- **A squad** is read with its team, from the team's own document: two reads, not two for each player. Behind the "⋯" it goes to the group as a message with the names, or as a picture (`teams/squad-picture.tsx`).
- **Leaving a team** is at the end behind its "⋯", for who is in the squad. Before it is done it says who still runs the team: who made it or runs its club does (`owns` of `getTeamViewer`), its captain no longer.
- **Deleting a team** is below it, for `owns` only (`teams/delete-team.tsx`). The sheet asks the server first what needs the team: a match, a tournament, an auction. If something does it says so and asks nothing. The page slides away before the lists are read again, or it would say that there is no such team.
- **A page of something that was deleted** says so once it is read again, without the star and the "⋯" it had. Options given to `Stack.Screen` stay when that part of the page is gone, so `Detail` (`ui/detail.tsx`) takes them away.
- **The lists of what one runs** are the site's, with keys of their own: `userManagedClubs`, `myClubs`, `matchWizardData`, `matchWizardScope`. Whoever makes or changes a club or a team has them read again, or it is missing there for five minutes. After a name or a picture was changed that is `readNamesAgain` (`data/list-query.ts`): the match from which somebody came here lies open under the page, and would keep the old one.
- **A team's record** is counted by the database until all its matches are read. If that fails it says "Last 20 matches", never a part as if it were all.
- **The lists** (`clubs/directory.tsx`): one's own on top, then all by name, page by page. A search asks the database, so "Nothing found" is true. `?q=` fills it in.
- **A new club** needs a name. `createClub` takes no year and no links: those are saved right after.
- **A club's wide picture** goes through the same sheet as a crest, but nothing is cut off it (`wholePicture`): the site shows its middle in another shape than the app.
- **Adding players** (`teams/add-players.tsx`): who is there already is ticked and added together. Somebody new carries a request id, so that asking again after a lost answer makes one player, not two. A list of names is pasted here, and for a side of a new match, as it is for an auction: the same sheet (`usePaste`), told where it goes (`intoTeam`). It knows the people one plays with (`mine`, from `useMyPlayers`): the one of that very name is taken without a question, and without a look-up unless there is a club (`toLookUp`). A tap on such a line looks up who else has the name. For a side of a new match, those on the other side already are left out of them. Who could not be added stands there with the reason for as long as the sheet is open (`useLeftOut`): a toast is gone before anybody misses one of many.

On the website only: a team's colour that is none of the twelve (one typed there keeps its place in the app). A season is made current only in the app.

## Sheets and moving between pages

Every sheet is `mobile/src/ui/sheet.tsx`. A sheet that does not close stops a match, so on Android two things are kept apart:

- **Whether its window is up** follows `open` by a clock (`follow` in `ui/pull-down.ts`), whatever an animation does. It comes two frames after `open`, so the score is drawn first, and goes 200 ms after it.
- **Where the sheet is in that window** is a spring on the phone's own thread. A finger takes it by its top, or by its body if the list there was at its top when the finger came down, and gives it its speed when it lets go.

`onClose` is a question: a sheet whose `open` stays true comes back up (the photo sheet, while it saves). While it goes down it takes no taps and shows its last content. On a slow phone a second tap can come before the phone's own views know that, and reach the button again: the sheet refuses it in JavaScript as well (`onStartShouldSetResponderCapture`). Without that a batter who retired was out twice. One that is mounted only while it is open has no time to go down; its window fades. `byTop` leaves the body to what is in it (placing a photo).

An iPhone keeps the system's own slide. With less motion asked for, windows fade and pages change at once.

Weighed and left: `@gorhom/bottom-sheet`, sheets as routes, `@expo/ui`.

Pages move as the phone's own do. A swipe between tabs starts 24 dp from the side on Android, where a finger means "back".

**Lists beside each other are turned with a finger** (`ui/swipe.tsx`), and one rule says where:

- A row of `Tabs` or a `Segmented` over the page or the sheet itself: a finger along what lies under it opens the next one, from its top (`ui/to-top.ts`), with a search as it was.
- Inside a tab it stays a tap: there the finger already opens the page's next tab. An answer in a form does too, as a finger that slips must not change it.
- `src/lib/app-ui/swiped.test.ts` names each one that takes a tap only, and why. A new row of choices fails it until a finger turns the page or it is named there.
- Such a page needs `EDGE_BACK` in `app/_layout.tsx`: an iPhone goes back from anywhere, so a finger to the right would leave the page. The same test asks for it.
- What slides sideways itself (a row of chips, a wide table, a chart) keeps its own movement. So the tabs of a list stand above it, not in it.
- In a sheet, 10 px down first and the finger scrolls or closes it, as ever. While somebody types in the squads they do not turn: what is typed would go with the side.

### What is seen while a finger goes back (Android 16)

Our own module, `mobile/modules/back-preview`, with `plugins/with-back-preview.js`:

- **On the first page** the home screen shows behind the app. Android does that itself, but only when nothing in the app waits for "back", and React Native always waits. `BackGate` stands between the two: it passes on what waits as long as there is a page to go back to (`useCanGoBack`), and holds it on the first one. It goes in on `ON_CREATE`, after AndroidX has put the phone's own there and before the first that waits registers.
- **In a sheet** `BackFinger` hears the finger all along its way, and the sheet leans with it.
- **Between two pages** nothing is shown before the finger lets go: react-native-screens cannot show the page below without its new stack, which has no header buttons and no modal pages yet.

Before Android 16 all of it is off, by a resource with a value for each version (`values-v36/bools.xml`) and `BackGate.SINCE`: React Native does not answer Android's new "back" there, and it would close the app. Change both together, and try "back" everywhere on that version first.

### Nothing is taken off the screen while Android draws it

A sheet is a window of its own, and Reanimated 4.7 knows only of the app's first one when the phone is drawing. What scrolled in a sheet at that moment made it change the views at once, and the app died (`NullPointerException` in `ViewGroup.dispatchDraw`; seen after "Save the change" in **Correct a ball**, about one time in eight). `plugins/with-safe-drawing.js` changes that one file of theirs at `expo prebuild` (GitHub runs it for every build; on your own machine run it again after `npm ci`): an event writes only what moves nothing else, the next frame does the rest, as Reanimated itself does since 4.8.1. That version needs newer packages than Expo 58 has. With another Reanimated the build stops and says so: from 4.8.1 on take the plugin out.

## A player's page, and the list of players

`mobile/src/players`; what it reads is in `data/player.ts`, its sums and words in `players/figures.ts` (tests: `src/lib/app-players`).

- **`player_matches` has one record a match**: what they did in the innings that are over, and the day. Against whom, and who won, only the match knows. A row asks for its match when it is first shown (`usePlayed`); the rows that ask together are read together, and a match is kept for ten minutes. Opening the page reads all the records, as the figures need them, but their matches only as they are shown: 20 at a time in the Matches tab, as one scrolls.
- **Whose side they were on** comes from the innings they batted or bowled in (`sidesOf`). Squads change, a scorecard does not.
- **The season rules every tab**, and a tab is there if any season has something for it, so tabs do not come and go. The seasons stand above the tabs and not in one: a row that slides sideways and `Swipe` would want the same finger.
- **An innings being played** is in no record yet. A live match of one of their teams is on the Overview, with their figures from its scorecard.
- **The list** is one query by its words: none is everybody by name, a page at a time; from two letters it is the site's `prefixSearch` over all names, a quarter of a second after the last one typed. What was shown stays until the answer is there. `/players?q=` opens it with a search.

## Reporting and blocking

Google wants both inside the app: `mobile/src/reports`, `mobile/src/blocks`, the pages `/reports` and `/blocked`. The rules, the words and the questions to the server are the site's (`src/lib/reports`, `src/lib/blocks`). Tests: `src/lib/app-reports` draws the sheets and pages over the server's own actions.

- **"Report this ..."** is the last row for everybody behind the "⋯" of a player, a team, a club, a tournament and a match. The tap on a reason sends it. Then come the thanks, a line of text if they like, and "Block whoever made this too". A page's one sheet gets these steps from `reportShown` (`reports/report-view.tsx`), and so should a new page with a "⋯".
- **Blocking** says first what it does. Lists leave out whom one blocked and what they made, but for one's own matches (`useBlocked`, `useShownMatches`): a new list or search in the app has to ask one of them. The pages, squads and scorecards stay whole. `/blocked` unblocks, and brings a phone up to what was blocked on another one.
- **Something naked or sexual** goes off every page with the report. After one about a child the sheet also has the report's number, to say on the phone, and whom to call (`CHILD_NOW`): a tap on a number opens the phone's own keypad (`WithLinks`).
- **Reading the reports** is for who is in `moderators`. For everybody else `/reports` is a page that does not exist, and `<ReportsRow />` on More draws nothing: it asks once a day at most. A picture that is hidden, or was reported as naked or sexual, is behind "Show the picture". It comes from storage itself and is kept nowhere (`cachePolicy="none"`), so not by `storedPicture`: that would leave a copy with the site's image service and one on the phone.

## "This is me"

A scorer types a name in the middle of a match, and that makes a player without an account. The real person signs in weeks later: "That's me", whoever runs the team says yes, and the matches are theirs. The rules are the server's. What the website says too is in `src/lib/claims/words.ts`; the app's part is `mobile/src/claims`, and what it asks is in `data/claims.ts` (tests: `src/lib/app-claims`).

- **Ways in**: a player's own link (`/join/<token>`), which is the yes at the same time unless the name does not fit or the team said no before. The link for the team's group (`/teams/<id>?tab=squad&me=1`): "Which one are you?" above the squad, until "None of these" takes `me` out of the address. The page of any player without an account. The first sign-in; Home for who is in no team; one's own page for who has no matches. For everybody at any time `/join`, by "Are matches missing?" on one's own page.
- **A link to a player who is somebody by now** leads on to them: a page that finds nobody, by id or by @name, asks the server whom they became (`useWhoTheyBecame`).
- **Nobody is held up at the first sign-in.** "Have you played before?" comes only if the names are there within two seconds, and one tap passes it by. Names that come later, or were left without an answer, are asked about on Home. So is who signs in by an invitation: they are on their way to what it is for.
- **Signed out, one tap is enough.** `useSignedInFirst` leads to the sign-in page (`?known=1`: nothing is asked there) and does what was tapped once the page is in front again. There is a user before that, but the server may not have let them in yet.
- **What the phone remembers** (`claims/kept.ts`): what they said that is still open, who was found, who they are not, and that they run a team. So how it stands is asked only while something is open, and how it ended is said once.
- **How it stands** is asked by the card that says it, on whatever page it is: each time they come back to the app, and every 20 seconds for three minutes after "That's me", as whoever has to say yes may stand beside them. No longer, as each look reads every team of that player. Once it is theirs the pages are read again.
- **Moving the matches takes several calls.** `sayIt` makes them, and `<CarryOn />` in the root layout goes on with what was cut off, on whatever page one is. It does so too for somebody one said yes to: they may not open the app for days. A line that died is tried again after half a minute, what the server refused after five; and whether a match is over that one waits for is asked every five minutes at most.
- **Waiting for my answer**: Home asks once in five minutes at most, and only for who is in a team or was seen to run one; a team's page asks for who runs it, each time they come back to it. A player's reminder leads there (`&yes=1`), and tells who is not signed in why they are there. What a yes does stands right above it and does not scroll away, as nothing asks a second time; a no is asked about once more, in the same sheet. With more than one the next takes its place in the same sheet, and a tap in its first half second counts for nothing: it was meant for the one before.
- **An answer that nobody heard back about** may have got there. The questions are read again, and only when that one is gone is it said so ("Your yes got there."); a yes is then seen through like any other.
- **A player's link is a secret.** It is in no log: in the key of its query it stands last, and the error log is told only the first part. Sent a second time within ten minutes it is the same one (`claims/link.ts`), as a new one ends the last; after a no it is a new one, as only that asks once more. When a team goes along with the player, that is read before the share sheet comes.

To try it with the sample data: as Sample Scorer add a "nils" to a team, then sign in as Nils Holm. The first time that is a new account. Links are made for the site's own address, so give the app the end of one: `adb shell am start -a android.intent.action.VIEW -d "openscorer:///join/<token>" in.openscorer.app`.

## A tournament

`app/tournaments/[id]/index.tsx` is the page and its tabs, `mobile/src/tournaments` what is in them. Choices, sums and words have files without phone code (`page.ts`, `table.ts`, `rounds.ts`, `list.ts`, `form.ts`), tested in `src/lib/app-tournaments`.

- **Reading**: the site's client (`data/tournament.ts`), under `["matches", "tournament", id]`. When a live match ends the app reads all lists of matches again, and so the table with them. A result the stored table missed is put in by the server (`catchUpTable`), as on the site. Each team is read once: the table's come with their entry, or with a match of theirs. Only the page in front is read again when it is older than half a minute (`useKeptFresh`).
- **Teams put in one after the other** show at once and are sent in turn (`in-turn.ts`): for each the server works the whole table out again. The pages are read again once, when the sheet closes.
- **Who organises it** says the server (`getTournamentViewer`, `src/app/tournaments/viewer.ts`). Until it has, when it cannot be asked and when it is older than the app, everybody is a visitor. That decides only what is shown: each action asks again.
- **Scorers** (`scorers.tsx`), behind "⋯" beside Sponsors, are who scores every match, those made later too. Only its organisers see and change them. The server puts them into each match, so everything goes by the match as before: these are among "Your matches" on Home, with "Start scoring", and in an app that does not know the list too.
- **Tabs**: one with nothing in it is not there for a visitor; an organiser gets it, with the way to begin. The names in the site's links (`?tab=standings`) are in `page.ts`.
- **One sheet** (`sheet.tsx`) whose content changes: an iPhone does not open a second while the first closes. No `MatchRows` in it: a row held there asks for the sheet of a match, which an iPhone cannot show over this one and then never shows again.
- **Groups**: the stored table counts the knockout too, so a group's table is the planner's (`groupStandings` in `src/lib/tournament-scheduler.ts`), which also says who plays the next round. A match made by hand between two teams of one group is that group's (`withGroups`). Teams in no group have a table below. What a round is called ("Semi-final") stands only in the titles of its matches.
- **A knockout match that was deleted** is to be made again ("Semi-final 2 was deleted"), in the sheet of the next round. One made with New match between the same two counts for it; it stands without the round's heading in the list.
- **A knockout match that nobody won** (rain, a tie): the sheet of the next round asks "Who goes through?", of the final "Who gets the cup?", and goes on to the round once it is told (`undecided` of `previewNextRound`, `putThrough`). One tap saves it. The question stays there answered, to be changed until the next match is made. Lists and the match's page say who went on (`goingOn` in `src/lib/cricket.ts`), a picture on a line of its own, as a long note before it is cut; no table counts it.
- **After a league**: once every match is played the overview asks what comes ("The league is over"). The sheet of the next round then begins with the choice (`after-league.tsx`): the first two play the final, the first four semi-finals, another number, or "The table decides", which leads to closing it. Before that the menu has it ("Final or semi-finals"), and the sheet says how many matches are still to play. From there on it is a knockout like any other: the next round, "Who goes through?", the winners. The table counts the league only, and in the list its matches stand under "League" (`tableMatches`, `byStage` in `src/lib/tournament-scheduler.ts`). A final that somebody made with New match is taken out of the table in the menu: "This is the final".
- **Who can still qualify**: "Certain" and "Cannot" are said only when they are proven, so the matches nobody has made yet count too (`remainingMatchesByTeam`). It is not asked when nobody can tell how many will come, and no more once the knockout or a league's final is made.
- **"Twice each"**: the server makes both matches of each pair, the second half after the first with home and away swapped. The app counts with the same function (`missingFixtures`); one from before that says half as many, and gets them all.
- **When the matches are played** (`when-fields.tsx`) is asked where they are made, with good answers filled in and what comes out under them, a line a day. The questions and the reckoning are the site's (`src/lib/timetable-page.ts`, `src/lib/timetable.ts`), and the server makes what was shown with the same function. The pitch stands at the end of a match's ground.
- **"Times"** (`times.tsx`), over the matches to come: "Later" for a day that runs late, "Plan them again" for all that have not begun. Both send one list of new times (`rescheduleMatches`); where only some of them went, or the answer was lost, the same list goes again (`useAsSent`), so that nothing moves twice. The page has them at once (`movedTo`): on a weak line the group would be sent the old ones. "Send the times" (`send-times.tsx`) comes next, and is there for everybody who looks: a picture, or the same as text.
- **Never closed**: without a last day a tournament goes to "Past" half a year after it began.

## A player auction

Two pages, at the site's own addresses: `app/tournaments/[id]/auction/index.tsx`, which everybody follows and owners bid from, and `run.tsx` for the auctioneer. `mobile/src/auction` is what is in them. The listeners, what is sent, every sum and every reason are the site's (`components/auction/use-auction.ts`, `src/lib/auction`): nothing here works out a price. Choices and words have files without phone code, tested in `src/lib/app-auction`.

- **No tab**: most tournaments hold no auction, and the key to bid needs a page that keeps it in place. One row leads there (`entry.tsx`; for whom and in what words: `entry-words.ts`). Who owns a team stands only in the auction's own document. The tournament's page reads that once, for who is signed in and until the auction is over.
- **One `useLiveAuction` for a page**, and everything in it is handed `now`: a second one would listen twice. So from one page to the other it is `router.replace`: with both open, both would listen and buzz.
- **The seconds are the server's** (`server-clock.ts`), as a phone's clock may be off by any number of them. Every change carries the server's time and got here later than that. An answer of `/api/health` also got here after it was asked for. Together they say how far apart the clocks are, and the least of it counts: no phone says that the time is up before it is. A change alone may be an hour old, so nothing is known before the first answer, and no seconds are shown. It is asked again when the app comes to the front or gets a network, every ten minutes, and when a change seems to come very late: the phone's clock may have been set.
- **The line** (`now.line`). `old`: what is shown may be behind. The keys stay on, as a bid goes with the state it was made against and is refused if that has moved on. `none`: nothing gets through (`matches/line.ts`), the keys are off and the page says to go on by voice. Neither shows a price as if it were the last.
- **Hours on one page**: for the auctioneer and the owners the screen stays on while it is live, and the connection is kept in use between players too, or the first tap after a long talk would wait for a new one. The only thing drawn each second is `Clock`.
- **The page everybody follows is one list** (`board.tsx`; its order and its rows: `board-words.ts`), as there may be 400 players and a price that changes above must not move who reads below.
- **The result as a file, and the squads as a picture** (`result-files.tsx`): on both pages once it is over and somebody is in a team, for everybody, as on the site. The teams stand in two columns, many of them in three or four: a chat shows a long picture too small to read (`columnsOf`).
- **"Share the sale"** (`sale-picture.tsx`) stands beside the last sale on both pages, until the next player is up. Its sheet belongs to the page and not to that card: it stays when somebody else brings up the next one, with the sale it was opened for, and closes when that is taken back. What the pictures say is the site's (`picture-words.ts`).
- **An owner's bar** (`bid-bar.tsx`, `use-bids.ts`; what it says: `bid-words.ts`) keeps its height in every state. The key bids what it said when the finger came down (`components/auction/use-aim.ts`): with another price under the finger nothing goes out, and it says so. It says "Sending" until the server has the bid, and "Yours" only then.
- **The auctioneer's taps** (`taps.ts`) show at once, grey, and up to three wait behind the one on its way, as a hall calls faster than any answer comes. Each keeps its team and its amount, and goes out only if that still fits what has come back. If one does not count, those behind it go with it, and the page names them.
- **What went wrong with a tap** (`now.notice`) is said beside the keys, never in a toast, and never sends anything again by itself.
- **The auctioneer's ⋯** (`run-sheet.tsx`) is one sheet, as the tournament's is. What changes a squad by hand, or ends the auction, waits until nobody is up. A page of it closes once the server has said yes.
- **The parts of its set-up** (`setup/`) and the trade are pages that lie over the auctioneer's, and that one goes on below: with a clock it is the first to sell when the time is up. Each follows the auction itself, for organisers only (`setup/page.tsx`).
- **One large key at the bottom of the auctioneer's page is the next step**, before the start and after the end, so that who holds an auction for the first time gets through it by that key alone. Before the start: "Choose the teams", "Add the players", "Start the auction" (`setup/ready.tsx`; which of them, and the way out when the players do not fill the squads: `ready-words.ts`). The page it leads to opens with what the key said (`?choose=1`, `?add=1`), and its "Done" leads back (`toRun`), as only the auctioneer's page says what comes next. A team without an owner holds nobody up. After the end it is the squads into the teams until those have them (`squadsDue`), then the tournament.
- **Teams** (`setup/teams.tsx`; its words: `teams-words.ts`): the server takes the whole list and refuses all of it for one team that has left the tournament. So what goes out is what was tapped here over what the auction has now, and only of teams the tournament still has.
- **Owners**: who was asked by email and has not signed in is in no document. It is read again as an owner comes in and as a team is opened. No email goes out: the site's message goes by the phone's share sheet. Five at most, and those who were asked count: a sixth would sign in and be none.
- **A trade** (`trade.tsx`, `trade-words.ts`) is a page and no sheet, as one pulled down by accident would lose it. What is wrong with it is counted and said as the server does (`dealOf`, `tooMuch` in `src/lib/auction`; the site's dialog too). Its request id lives outside the page: sent again after a lost answer it counts once, and the page knows it by that id as soon as the documents have it.
- **What the server took shows at once**: the teams saved and the trade recorded are drawn from what was sent until the documents bring anything newer. On a dead line the old ones could stand there for seconds, as if nothing was done.
- **Whoever runs a team but not the auction** puts its squad into the team from the page everybody follows, once it is over (`fillOf`). Who only bid for one reads who does it: the server lets nobody else change a squad.
- **Names sent in** (`setup/registration*`): an organiser decides about one after the other in one sheet. Who it may be comes first from what the phone has (the list of players, their own teams), then from the search, which is made ahead for the next one; so nobody moves from under the thumb. Each has a button of its own. For half a second after the next name or a question has come no tap counts, nor one on "Add as new" once the search has answered. Where only a number was sent in, that key asks for their name first (`nameless`). The keys stay where they are and mean somebody else by then, so what has come is read out as well (`Said`). The names are not live: a decision is marked on the phone (`useDecide`), and the list is read again when it is old, on coming back, by pulling down and after a refusal. "Already decided" after a lost answer is a yes.
- **A player's own form** (`app/tournaments/[id]/auction/register.tsx`) opens from the link in a chat, for who is not signed in too. What it sends and why it is refused are the site's (`components/auction/send-registration.ts`).
- **Players** (`setup/players.tsx`; what the page and its sheets say and send: `players-words.ts`). What the server allows with one of them just now is worked out before the tap (`mayOf`, `placeWhy`). Who was on OpenScorer before is taken out at once, and Undo gives back their category and price too. It is sent by a name of its own, as it may be tapped while something else is on its way, and offered again after a lost line. Who was put in as new is asked about first: the mark that they are new does not come back, and without it they cannot be merged.
- **Putting players in** (`players-add.tsx`) is one sheet that stays open for the next one: by name, everybody of the club or a squad, or a pasted list (`players-paste.tsx`). A new name becomes a public page, so nothing of a list is sent before each name is decided. All whom only the server knows (`toLookUp`) are looked up first, five at a time, and whoever may be somebody we know is asked about (`pastedOf`). Then they go in parts (`AT_ONCE`, `toSend`): known ones by their id, new ones together, and by itself a new one who sounds like somebody, as the server holds such a name back from a list. Whom it holds back all the same came to OpenScorer meanwhile: they are looked up once more, and asked about. After a lost answer the auction's own list says who is in (`isIn`), so the same tap goes on from there. What becomes of each name is worked out for the site too (`~/lib/auction/pasted.ts`). "Paste" takes what was copied with one tap: React Native's own `Clipboard`, as there is no other library for it here.
- **What a page of the set-up sends goes by a name of its own** (`useSendPlayers`). By the tournament's id alone, a tap would do nothing while the auctioneer's page below is sending.
- **Rules and categories** (`setup/rules.tsx`, `setup/categories.tsx`; what they say and send: `rules-words.ts`, `categories-words.ts`) are rows that show what is so now. A tap opens a sheet with that alone, and its save sends that alone, checked first by the server's own check (`changedRules`), whose words stand at the field. With a player on the block, or once it is over, all of it can still be read, and `NotNow` says what to do first. What is typed in a sheet stays as typed, and the rest of it follows the documents, or a save would put back what another organiser changed meanwhile (`useSheetForm`). One category, and the choice of its players, are pages of the app alone (`category.tsx`, `category-players.tsx`); they hold it by its id and say so when it is gone. Who can be chosen, and why not, is the same on the site (`choices` in `~/lib/auction/setup-words.ts`).
- **Changing them goes through `useChanges`** (`setup/changes.ts`). The server's yes may come before the documents do, and the old value in between would look like a change undone. So the page shows its own copy of the document, with the change in it and its version one up, until the real one is as new. Switches, and players taken out with a tap, turn at once and are sent one after the other. Every other key sends nothing while something is on its way.
- **Links**: `?tab=auction` opens the page. With `&part=` it is the page of that part. Such a link can come before there is an auction: whoever runs the tournament holds one from there (`when-there.tsx`).

## Where an iPhone differs from Android

Look at a changed screen on both. These looked right on Android and wrong on an iPhone:

- **Room for the clock and the tab bar.** The pages leave it themselves (`useSafeAreaInsets`). An iPhone adds it again on tab pages, so that is off there (`disableAutomaticContentInsets` in `(tabs)/_layout.tsx`).
- **The top bar** is glass by default on an iPhone and pages start behind it. `headerTransparent: false` in `app/_layout.tsx` keeps it solid.
- **Fonts** go by another name. Take them from `font` in `ui/theme.ts`; a name written by hand silently gives the phone's own font.
- **A calendar or a clock** has a day or a time chosen from the start, and says nothing when that one is tapped. So `ui/date-field.tsx` takes it as chosen when it opens. Android asks for an OK.
- **"Add to my calendar"** (`links/calendar.ts`) is there on an iPhone only: its calendar follows an address. Google's app on Android opens with it and adds nothing.
- **`simctl io screenshot`** leaves out the Dynamic Island. A picture taken by a UI test has it.

## Android's own bars and keyboard

A page is drawn behind the clock and the phone's own bar, and Android no longer makes the window smaller for the keyboard. So:

- **The keyboard** lies over the page. `useKeyboardRoom` (`ui/keyboard-room.ts`; its sums: `keyboard-sums.ts`) says how much of it is covered. `Screen`, `ListPage` and the Matches tab add that at their end, and a `Field` in a `Screen` comes up above it with its hint. A new page that scrolls and has a field needs one of these. Sheets have their own way (`ui/sheet.tsx`), an iPhone does it by itself.
- **It comes up by itself** (`autoFocus`) only where typing is all one can do: nobody to tick for a team or a side of a new match, nobody to tap when the scorer is asked who opens or who bowls (`keyboard` of `PlayerPicker`). Over a list it would hide whom to tap.
- **The end of a page.** A page adds `useSafeAreaInsets().bottom`. A tab's page takes `useTabInsets` (`ui/screen.tsx`): on Android it ends above the tab bar already, and the room would be there twice.
- **A tab tapped again** goes to its top (`useScrollToTop` with the page's own list or scroll view).
- **"Bright sunlight colours"** make the scoring page white on a dark phone, so the clock and the buttons turn dark while it is in front (`SunlightBars` in `matches/[id]/score.tsx`). `StatusBar` and `NavigationBar` are stacks: the last one mounted wins, and taken away it gives back what was there.
- **Teal** is Android's colour for what nobody gave one: a spinner, a cursor. Give it `colors.brand`.
- **A photo taken while Android closed the app** for its camera's memory waits in the phone; `PhotoSheet` asks for it when it opens. It does not say what it was taken for: a crest lost this way comes up in whichever photo sheet opens next, one's own too. What it was for has to be remembered before the camera opens; still to do.
- **Light, dark or as the phone is** (`setLook` in `ui/theme.ts`) is the phone's own switch for one app, so its bars, keyboard and pickers follow. It is set again each time the app comes to the front: with every new window `expo-system-ui` goes back to how the phone is. The splash screen always follows the phone.

## New match

`mobile/src/new-match`: what is chosen and what is asked of the server in `use-new-match.ts`, sums and words in `setup.ts` (tests: `src/lib/app-new-match`). Who may play whom is the site's (`src/app/matches/create/match-setup.ts`), and what `createMatch` would refuse is not offered.

- **It begins as the last match was** (`loadSetup`, kept on the phone), with the teams of last time a tap each. The first one on a phone has the one team somebody runs in it already (`onlyTeamOf`; the site's form too). `?tournamentId=` and `?clubId=` open it for one of those. A club that somebody does not run goes with their own team.
- **"Play again"** (`?again=`) opens it as that match was: both teams, the club, the ground and the rules, also those that only Match settings can change (`setupAfter`). A team this person may not choose is left out, and a line at the top says so, but only once their teams were read for this page: the list kept from an earlier one does not have an opponent made on the spot. Until then the page is loading. What the phone remembers comes second.
- **Who else scored the match before** is there too, "Also scores: Per Dal", a row for each and on already (`use-also-scoring.ts`, the site's too): of the match played again, or of the last one made or scored on this phone. (Who scored a tournament's match does it for the tournament: they are offered within the same one alone.) They may score the new one from its first moment. Somebody who blocked whoever makes it may not: then no match is made, and the answer says whom to take off.
- **The button is the next thing to do**: it says what is missing and opens it. It is grey only while there is nothing to do, with the reason in it.
- **Asked again after a lost answer**, the same teams with the same rules are the same match for as long as the page is open. Opened anew, it makes another.

## Running it

```bash
cd mobile
npm install
npx expo run:android   # or run:ios; builds the app once, then starts the bundler
```

It is a development build, not Expo Go: Google sign-in, the lock screen and SQLite need native code. Settings come from `EXPO_PUBLIC_*` variables (`mobile/src/bridge/env.ts`). With `EXPO_PUBLIC_FIREBASE_USE_EMULATOR=true` the app uses the local emulators and offers made-up people to sign in as. That is what a development build does by itself; a release build uses the real project (`LIVE` in the same file), and so does a development build with `EXPO_PUBLIC_FIREBASE_USE_EMULATOR=false`.

`android/` and `ios/` are generated from `app.json` (`npx expo prebuild`) and not in git: change `app.json` or a config plugin, never those folders.

Before a commit: `npx tsc --noEmit` and `npx expo lint` in `mobile/`.

## A newer version

An app from the Releases page is told of the next one by nobody, and an old one goes on doing what was put right long ago. So on Android it asks the site, once an hour at most and only while Home or Settings is in front: `GET /api/app/version` (`src/app/api/app/version/route.ts`) names the newest release and its file. The site knows it from where GitHub's `/releases/latest` leads, and keeps the answer for ten minutes.

- **Home** has a card with "Get it" and "Later" (`home/new-version.tsx`). "Later" puts off that version for a week. It is nowhere else but in Settings: not in the middle of a match or an auction.
- **The phone's browser** gets the file, which is then opened by hand. To install by itself an app needs a permission that Google Play does not give to one like ours.
- **Only our own releases, or our page in the Play Store,** are opened, whatever the answer says (`home/newer-app.ts`, tested in `src/lib/app-home`). Once the app is in the store, let the route name that page.
- **To take a bad version back,** delete its release: the one before is the newest again. Phones that have it keep it until there is a higher number.
- **An app from Google Play says nothing of all this** and asks nothing: the store brings its updates, and does not take an app that offers another one from somewhere else. It is built with `EXPO_PUBLIC_STORE=play` (`FROM_PLAY` in `bridge/env.ts`).

## Before the stores

- **Google Play**: the file, the forms and the order of the steps are in `docs/play-store.md`.
- The app's data is not copied to a phone's backup (`allowBackup` in `app.json`): who is signed in and what is not sent yet belong to this phone. Google Play offers the app to devices without a camera too (`plugins/with-any-phone.js`).
- The Android signing key's SHA-1 in the Firebase console (Project settings, the Android app): Google refuses sign-in on Android without it. Google Play signs with a key of its own, whose SHA-1 goes there too.
- Or give Google Play our own signing key when the app is first uploaded. With another key the store's app does not install over the one from the Releases page: whoever has that must remove it first, and with it the balls not sent yet.
- Sign in with Apple: the App Store asks for it next to Google sign-in.
- Deleting one's account: `/account/delete`, in the app and on the site. Google Play asks for the site's address (`https://openscorer.in/account/delete`), which works without the app and without signing in.
- Push messages, for followers and for a live score on the lock screen of people watching.
