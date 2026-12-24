/**
 * When the balls scored without signal are sent with their match closed
 * (`./send-waiting` says how): the app comes to the front, the connection
 * comes back, a scoring page closes, somebody signs in; and, with the app in
 * the background or closed, when the phone wakes it for the task below. A
 * woken app loads `index.js` and no screen, so all of this is set up on
 * import, right after `../bridge/globals` (storage, the sign-in, requests).
 */

import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { onAuthStateChanged } from "firebase/auth";
import { Platform } from "react-native";
import { lookAtNetwork } from "@/bridge/globals";
import { isPageHidden } from "@/bridge/page-visibility";
import { addListener } from "@/bridge/signals";
import { getScoringState } from "~/app/matches/queries";
import { getFirebaseAuth } from "~/lib/firebase/client";
import { describeError, reportClientError } from "~/lib/report-error";
import { onQueueFree } from "~/lib/queue-owner";
import { tellNotSaved } from "./not-saved";
import { isWorthWaking, readAgain, sendFirst, sendWaiting, type Phone } from "./send-waiting";

const TASK = "send-waiting-balls";
/** Minutes. The least Android allows; an iPhone takes it as a wish. */
const EVERY_MIN = 15;
/** Reading who is signed in asks Google, on whatever signal there is. */
const SIGN_IN_WAIT_MS = 20_000;
/** No reply with the app in front: the phone may never say "back online". */
const AGAIN_MS = 30_000;

let timeUp = false;

async function person(): Promise<string | null | undefined> {
  const auth = getFirebaseAuth();
  const uid = () => auth.currentUser?.uid;
  if (uid()) return uid();
  const known = await Promise.race([
    auth.authStateReady().then(() => true),
    new Promise<false>((r) => setTimeout(() => r(false), SIGN_IN_WAIT_MS)),
  ]);
  return uid() ?? (known ? null : undefined);
}

const phone: Phone = {
  person,
  online: () => navigator.onLine,
  hidden: isPageHidden,
  timeUp: () => timeUp,
  read: async (matchId) => {
    const { data, base = null } = (await getScoringState(matchId)) as { data: unknown; base?: unknown };
    return data ? { snapshot: data, base } : null;
  },
  tellRefused: tellNotSaved,
};

let last: Promise<unknown> = Promise.resolve();
/** The phone wakes the app only while something waits. One change at a time. */
function askToBeWoken(): Promise<unknown> {
  last = last
    .then(async () => {
      if (await isWorthWaking(phone)) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN });
      else await BackgroundTask.unregisterTaskAsync(TASK);
    })
    // Not possible on this phone: they wait for the app to be opened.
    .catch(() => undefined);
  return last;
}

let again: ReturnType<typeof setTimeout> | undefined;
async function send(): Promise<void> {
  const { noReply } = await sendWaiting(phone).catch((err: unknown) => {
    const { message, stack } = describeError(err);
    reportClientError({ kind: "error", message: `Sending waiting balls: ${message}`, stack });
    return { noReply: true };
  });
  clearTimeout(again);
  if (noReply && !isPageHidden()) again = setTimeout(() => void send(), AGAIN_MS);
  // Last: taking the task off also ends the phone's patience with this run.
  await askToBeWoken();
}

/** Has what was scored in this match sent, before a change that must come after it. */
export const sendBallsFirst = (matchId: string) => sendFirst(matchId, send);
/** And after it: the next ball goes by the match as it is now. */
export const tellScoring = (matchId: string) => readAgain(matchId, phone);

TaskManager.defineTask(TASK, async () => {
  timeUp = false;
  await lookAtNetwork();
  await send();
  return BackgroundTask.BackgroundTaskResult.Success;
});
if (Platform.OS === "ios") BackgroundTask.addExpirationListener(() => (timeUp = true));

addListener("online", () => void send());
addListener("visibilitychange", () => {
  if (isPageHidden()) return void askToBeWoken();
  timeUp = false;
  void send();
});
onQueueFree(() => void send());
// Also the first round of all, once it is known who is signed in.
onAuthStateChanged(getFirebaseAuth(), () => void send());
