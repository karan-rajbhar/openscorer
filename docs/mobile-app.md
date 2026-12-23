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
- **What is on screen now**: Zustand and React Query, as on the site.

## Who is asking

The app signs in with Firebase and sends its ID token with every request (`Authorization: Bearer`). The server never looks at a cookie on that door, and a request with a cookie and no token is refused. A phone reads public data straight from Firestore, under `firestore.rules`; what the rules keep from it (a club's members) comes from an action in `src/app/api/app/actions.ts`.

## The score on the lock screen

`mobile/src/live`. While somebody scores, their phone shows the score as a quiet notification (Android) or a Live Activity (iPhone). It is for the scorer only: a phone stops an app in the background, so for somebody *watching* the figure would freeze and be wrong. That needs messages pushed from the server (Firebase Cloud Messaging and Apple's push keys).

The function marked `"widget"` runs outside the app. It sees its arguments and nothing else: no constants from the file, no hooks.

The Live Activity brings its own dark ground. A lock screen can be black while the phone reports light colours, and dark words were lost on it.

## What a phone can do that a page cannot

- **A picture of the score** (`matches/score-picture.tsx`; its words: `picture-data.ts`). An ordinary view, always 360 wide and never with larger text, captured and handed to the phone's share sheet. If that fails, the link goes. Crests in it use React Native's own `Image`: `expo-image` keeps them in graphics memory on Android, and such a view cannot be captured.
- **Press and hold on a match** opens one sheet for the whole app, `<MatchSheet />` in the root layout. Cards only call `openMatchMenu`. "Score this match" is there for who made the match or is one of its scorers: a list knows no more without extra reads.
- **Shortcuts on the icon** (`shortcuts/`; which ones: `choose.ts`). The match being scored is remembered by the scoring page and looked up again whenever the app comes back. `plugins/with-shortcuts.js` draws Android's icons, and on an iPhone keeps the shortcut that started the app: with SDK 58 `expo-quick-actions` misses it. Its helper for `expo-router` does not fit SDK 58 either; we do without.

The first and last need native code: a new build, not only new JavaScript.

## Where an iPhone differs from Android

Look at a changed screen on both. These looked right on Android and wrong on an iPhone:

- **Room for the clock and the tab bar.** The pages leave it themselves (`useSafeAreaInsets`). An iPhone adds it again on tab pages, so that is off there (`disableAutomaticContentInsets` in `(tabs)/_layout.tsx`).
- **The top bar** is glass by default on an iPhone and pages start behind it. `headerTransparent: false` in `app/_layout.tsx` keeps it solid.
- **Fonts** go by another name. Take them from `font` in `ui/theme.ts`; a name written by hand silently gives the phone's own font.
- **`simctl io screenshot`** leaves out the Dynamic Island. A picture taken by a UI test has it.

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
