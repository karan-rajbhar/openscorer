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
- **What was opened from the search**, six at most, and that somebody put the first steps on Home away: `localStorage` too.
- **What is on screen now**: Zustand and React Query, as on the site.

## Balls sent with their match closed

A scoring page sends its own queue while it is open. With it closed, `mobile/src/sending` does, by the same code (`flushPendingActions`: same route, same ids, same "not saved" list):

- **The app is open on another page**: when the connection comes back, the app comes to the front, a scoring page closes or somebody signs in; after no reply, again every 30 seconds.
- **The app is closed or in the background**: a task (`expo-background-task`) the phone runs when it has a network. Android at the earliest every 15 minutes, an iPhone when it likes (often at night, and never after the app was swiped away). It is registered only while something waits. A woken app loads `index.js` and no screen, so nothing it needs may live in a component.

The rules, tested in `src/lib/app-sending`:

- An open scoring page is the only one to send its match (`src/lib/queue-owner.ts`). In the background it is asked to. A page that opens during a send waits for the reply, 4 seconds at most, before it reads the match.
- Only the person who scored a match sends its balls, and only once the sign-in is known.
- A round ends at the second time without a reply. Everything stays, in order.
- A read of the match names the last actions it holds (`applied` in `getScoringState`). What is still queued of those only missed its reply and leaves the queue, so no ball counts twice. A read from before a ball was saved is not shown; it is read again.
- The confirmed state kept for opening without signal is not used once balls have left the queue behind the page's back (`noteSentElsewhere`); it is read again right after.
- Refused balls are on the match's "not saved" list. If that happened in the background, one quiet notification says so where notifications are allowed; it never asks.

To try it on an Android phone: score with no signal, close the app, turn the signal on, then `adb shell cmd jobscheduler run -f in.openscorer.app <job id>` (the id is in `adb shell dumpsys jobscheduler | grep in.openscorer.app`). The iPhone simulator has no background tasks.

## Who is asking

The app signs in with Firebase and sends its ID token with every request (`Authorization: Bearer`). The server never looks at a cookie on that door, and a request with a cookie and no token is refused. A phone reads public data straight from Firestore, under `firestore.rules`; what the rules keep from it (a club's members) comes from an action in `src/app/api/app/actions.ts`.

## The score on the lock screen

`mobile/src/live`. While somebody scores, their phone shows the score as a quiet notification (Android) or a Live Activity (iPhone). It is for the scorer only: a phone stops an app in the background, so for somebody *watching* the figure would freeze and be wrong. That needs messages pushed from the server (Firebase Cloud Messaging and Apple's push keys).

The function marked `"widget"` runs outside the app. It sees its arguments and nothing else: no constants from the file, no hooks.

The Live Activity brings its own dark ground. A lock screen can be black while the phone reports light colours, and dark words were lost on it.

## Links to the site

On Android a link such as `https://openscorer.in/matches/<id>` opens in the app. Three things make that work:

- **The app asks for them**: `intentFilters` in `mobile/app.json`, by folder (`/matches/`, `/players/`, `/teams/`, `/clubs/`, `/tournaments/`). The rest of the site stays in the browser. It is part of the app as it is built, so a phone needs a new version after a change there.
- **The site agrees**: `/.well-known/assetlinks.json` (`src/lib/app-links/asset-links.ts`) names the app and the key it was signed with. The phone asks for it when the app is installed, so the site has to be deployed first. An app signed with another key, a development build for one, gets no links by itself. Google Play signs with its own key: add its SHA-256 to `SIGNED_BY` there.
- **The app decides where to**: `mobile/src/app/+native-intent.ts` sees every link before the router does and asks `mobile/src/links/where.ts`. A page the app has opens there, with its `?tab=`. A page only the site has (an auction, a report, the stream setup) opens in the in-app browser, with the match, club or tournament it belongs to behind it.

A new page on the site or in the app under those folders is checked by `src/lib/app-links/app-links.test.ts`. If it fails, change the lists in `where.ts`.

To open a page of the site from the app use `openSitePage` (`mobile/src/links/site-page.ts`), not `Linking.openURL`: Android would hand our own link straight back to the app.

On a phone with Android 12 or later, `adb shell pm get-app-links in.openscorer.app` says `verified` beside the site when all is well. `adb shell pm verify-app-links --re-verify in.openscorer.app` asks again.

An iPhone still opens these links in Safari. Missing for it: an Apple team id, `associatedDomains` (`applinks:openscorer.in`) under `ios` in `app.json`, and `/.well-known/apple-app-site-association` on the site with `<team id>.in.openscorer.app` and the same folders. `+native-intent.ts` is ready for them.

## What a phone can do that a page cannot

- **Each ball said aloud** (match tools). The words and the moment are the site's (`src/lib/spoken-ball.ts`): it follows the balls on screen, so an undo that was refused is not said. The voice is the phone's own (`src/bridge/speech.ts`).
- **A picture of the score** (`matches/score-picture.tsx`; its words: `picture-data.ts`). An ordinary view, always 360 wide and never with larger text, captured and handed to the phone's share sheet. If that fails, the link goes. Crests in it use React Native's own `Image`: `expo-image` keeps them in graphics memory on Android, and such a view cannot be captured.
- **Press and hold on a match** opens one sheet for the whole app, `<MatchSheet />` in the root layout. Cards only call `openMatchMenu`. "Score this match" is there for who made the match or is one of its scorers: a list knows no more without extra reads.
- **Shortcuts on the icon** (`shortcuts/`; which ones: `choose.ts`). The match being scored is remembered by the scoring page and looked up again whenever the app comes back. `plugins/with-shortcuts.js` draws Android's icons, and on an iPhone keeps the shortcut that started the app: with SDK 58 `expo-quick-actions` misses it. Its helper for `expo-router` does not fit SDK 58 either; we do without.

The voice, the picture and the shortcuts need native code: a new build, not only new JavaScript.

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
- **Without a network** React Query waits for one and says nothing. `stateOf` (`data/matches.ts`) takes that for "Could not load", and pulling the page down ends at once, with a message.
- **Long lists** come in parts of 20 (`fetchMatchPart`, `fetchMyMatchPart` in `src/app/matches/match-list.ts`). A part begins again at the time of the last match read, as several start at one time. Those that come twice are dropped.
- **Two letters typed in Matches look through all matches there are**, by title: that has the teams' names in it, unless somebody gave the match another. What is loaded already is found by its ground too.
- **A match that is over** goes from the live ones to the results for one read (`~/lib/listed-match`), also when it ended on the scoring page: the live list, read again, sees who has gone.
- **Links**: `/matches?status=` with `live`, `scheduled`, `completed` or `mine`. `?q=` on `/matches`, `/search`, `/players`, `/teams`, `/clubs` and `/tournaments` fills in the search. From a page above the tabs a tab is opened with `router.dismissTo`, and `&at=` makes the same link count again.
- **Following is a star** (`follow/follow-button.tsx`) and not a bell: the app sends no notifications yet. It turns under the finger, and back if the server says no.

## Who leads, and long lists of matches

Two parts the club and tournament pages share.

**`mobile/src/leaders`**: a card per question ("Most runs"), the full list at `/leaders/{club|tournament}/{id}?by=runs`, and three lines for an Overview. Which questions, in which words: `rankings.ts`. The figures and their order are the site's (`src/lib/leaderboard.ts`).

- The phone runs the site's `loadScopeLeaderboard` with its own client: 8 stored documents, however many matches, and the innings in play. No server request. The rules already let anybody read them; for a private club the app still asks the server first (`getClubMembers`) and shows nothing to others.
- That loader takes a read that failed for an empty board, so `data/leaders.ts` hands it a client whose failed reads are errors.
- The same figure is the same place. A rate (strike rate, economy, an average) asks for enough balls, overs or innings: the highest step that ten players clear, else the lowest. The others follow under their own heading, without a place.
- A page that is pulled down refreshes `leadersKey(scope, id)` with its own data.

**`MatchRows`** (`matches/match-rows.tsx`, its words in `row-words.ts`): a row of about 72 dp for a match, under its day, in the order given. It draws 20 and then 20 more each time it is asked: a page that scrolls draws all its rows at once. Past some 200 rows use a `FlatList`. Only a live match has a listener, one for each, as on the site, and only on the page in front. `dated` is for rows that stand alone, as in a search: each says its own day and ground.

## Sheets and moving between pages

Every sheet is `mobile/src/ui/sheet.tsx`. A sheet that does not close stops a match, so on Android two things are kept apart:

- **Whether its window is up** follows `open` by a clock (`follow` in `ui/pull-down.ts`), whatever an animation does. It comes two frames after `open`, so the score is drawn first, and goes 200 ms after it.
- **Where the sheet is in that window** is a spring on the phone's own thread. A finger takes it by its top, or by its body if the list there was at its top when the finger came down, and gives it its speed when it lets go.

`onClose` is a question: a sheet whose `open` stays true comes back up (the photo sheet, while it saves). While it goes down it takes no taps and shows its last content. One that is mounted only while it is open has no time to go down; its window fades. `byTop` leaves the body to what is in it (placing a photo).

An iPhone keeps the system's own slide. With less motion asked for, windows fade and pages change at once.

Weighed and left: `@gorhom/bottom-sheet`, sheets as routes, `@expo/ui`.

Pages move as the phone's own do. A swipe between tabs starts 24 dp from the side on Android, where a finger means "back".

### What is seen while a finger goes back (Android 16)

Our own module, `mobile/modules/back-preview`, with `plugins/with-back-preview.js`:

- **On the first page** the home screen shows behind the app. Android does that itself, but only when nothing in the app waits for "back", and React Native always waits. `BackGate` stands between the two: it passes on what waits as long as there is a page to go back to (`useCanGoBack`), and holds it on the first one. It goes in on `ON_CREATE`, after AndroidX has put the phone's own there and before the first that waits registers.
- **In a sheet** `BackFinger` hears the finger all along its way, and the sheet leans with it.
- **Between two pages** nothing is shown before the finger lets go: react-native-screens cannot show the page below without its new stack, which has no header buttons and no modal pages yet.

Before Android 16 all of it is off, by a resource with a value for each version (`values-v36/bools.xml`) and `BackGate.SINCE`: React Native does not answer Android's new "back" there, and it would close the app. Change both together, and try "back" everywhere on that version first.

## A player's page, and the list of players

`mobile/src/players`; what it reads is in `data/player.ts`, its sums and words in `players/figures.ts` (tests: `src/lib/app-players`).

- **`player_matches` has one record a match**: what they did in the innings that are over, and the day. Against whom, and who won, only the match knows. A row asks for its match when it is first shown (`usePlayed`); the rows that ask together are read together, and a match is kept for ten minutes. Opening the page reads all the records, as the figures need them, but their matches only as they are shown: 20 at a time in the Matches tab, as one scrolls.
- **Whose side they were on** comes from the innings they batted or bowled in (`sidesOf`). Squads change, a scorecard does not.
- **The season rules every tab**, and a tab is there if any season has something for it, so tabs do not come and go. The seasons stand above the tabs and not in one: a row that slides sideways and `Swipe` would want the same finger.
- **An innings being played** is in no record yet. A live match of one of their teams is on the Overview, with their figures from its scorecard.
- **The list** is one query by its words: none is everybody by name, a page at a time; from two letters it is the site's `prefixSearch` over all names, a quarter of a second after the last one typed. What was shown stays until the answer is there. `/players?q=` opens it with a search.

## Where an iPhone differs from Android

Look at a changed screen on both. These looked right on Android and wrong on an iPhone:

- **Room for the clock and the tab bar.** The pages leave it themselves (`useSafeAreaInsets`). An iPhone adds it again on tab pages, so that is off there (`disableAutomaticContentInsets` in `(tabs)/_layout.tsx`).
- **The top bar** is glass by default on an iPhone and pages start behind it. `headerTransparent: false` in `app/_layout.tsx` keeps it solid.
- **Fonts** go by another name. Take them from `font` in `ui/theme.ts`; a name written by hand silently gives the phone's own font.
- **`simctl io screenshot`** leaves out the Dynamic Island. A picture taken by a UI test has it.

## Android's own bars and keyboard

A page is drawn behind the clock and the phone's own bar, and Android no longer makes the window smaller for the keyboard. So:

- **The keyboard** lies over the page. `useKeyboardRoom` (`ui/keyboard-room.ts`; its sums: `keyboard-sums.ts`) says how much of it is covered. `Screen`, `ListPage` and the Matches tab add that at their end, and a `Field` in a `Screen` comes up above it with its hint. A new page that scrolls and has a field needs one of these. Sheets have their own way (`ui/sheet.tsx`), an iPhone does it by itself.
- **The end of a page.** A page adds `useSafeAreaInsets().bottom`. A tab's page takes `useTabInsets` (`ui/screen.tsx`): on Android it ends above the tab bar already, and the room would be there twice.
- **A tab tapped again** goes to its top (`useScrollToTop` with the page's own list or scroll view).
- **"Bright sunlight colours"** make the scoring page white on a dark phone, so the clock and the buttons turn dark while it is in front (`SunlightBars` in `matches/[id]/score.tsx`). `StatusBar` and `NavigationBar` are stacks: the last one mounted wins, and taken away it gives back what was there.
- **Teal** is Android's colour for what nobody gave one: a spinner, a cursor. Give it `colors.brand`.
- **A photo taken while Android closed the app** for its camera's memory waits in the phone; `PhotoSheet` asks for it when it opens. It does not say what it was taken for, so with a second kind of photo in the app that has to be remembered first.

New match takes `?tournamentId=`, as the site's page does, and uses the site's rules for who may play (`src/app/matches/create/match-setup.ts`).

## Running it

```bash
cd mobile
npm install
npx expo run:android   # or run:ios; builds the app once, then starts the bundler
```

It is a development build, not Expo Go: Google sign-in, the lock screen and SQLite need native code. Settings come from `EXPO_PUBLIC_*` variables (`mobile/src/bridge/env.ts`). With `EXPO_PUBLIC_FIREBASE_USE_EMULATOR=true` the app uses the local emulators and offers made-up people to sign in as. That is what a development build does by itself; a release build uses the real project (`LIVE` in the same file), and so does a development build with `EXPO_PUBLIC_FIREBASE_USE_EMULATOR=false`.

`android/` and `ios/` are generated from `app.json` (`npx expo prebuild`) and not in git: change `app.json` or a config plugin, never those folders.

Before a commit: `npx tsc --noEmit` and `npx expo lint` in `mobile/`.

## Before the stores

- The Android signing key's SHA-1 in the Firebase console (Project settings, the Android app): Google refuses sign-in on Android without it. Google Play signs with a key of its own, whose SHA-1 goes there too.
- Sign in with Apple: the App Store asks for it next to Google sign-in.
- Deleting one's account from inside the app: both stores ask for it. The site has no such page yet.
- Push messages, for followers and for a live score on the lock screen of people watching.
