/**
 * No view is taken off the screen while Android draws it.
 *
 * Reanimated 4.7 answers whatever scrolls or moves by putting all changes that
 * wait on the screen at once. If the phone is drawing at that moment, a view
 * is gone under the pen and the app dies. Reanimated watches for that in the
 * app's own window only, and a sheet has another (its issue 11151): now and
 * then the app died as "Save the change" was tapped.
 *
 * Its 4.8.1 changes no views inside an event any more, but goes with newer
 * packages than our Expo has. This gives 4.7.1 the same rule: what moves
 * nothing else is written at once, all the rest with the next frame.
 */
const { withDangerousMod } = require("expo/config-plugins");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const FILE = "node_modules/react-native-reanimated/android/src/main/java/com/swmansion/reanimated/NodesManager.kt";

const CHANGES = [
  // An event writes what moves nothing else and asks for a frame ...
  [
    `        mDrawPassDetector.initialize()
        if (isInDrawPass()) {
            performNonLayoutOperations()
            startUpdatingOnAnimationFrame()
            return
        }

        performOperations()
`,
    `        performNonLayoutOperations()
        mLeftForNextFrame = true
        startUpdatingOnAnimationFrame()
`,
  ],
  // ... the frame does the rest ...
  [
    `    fun performOperations() {
        UiThreadUtil.assertOnUiThread()
`,
    `    // Changed by mobile/plugins/with-safe-drawing.js.
    private var mLeftForNextFrame = false

    fun performOperations() {
        UiThreadUtil.assertOnUiThread()
        mLeftForNextFrame = false
`,
  ],
  // ... and what comes up while it does so gets a frame of its own.
  [
    `            if (mFrameCallbacks.isNotEmpty() || !mEventQueue.isEmpty()) {
`,
    `            if (mLeftForNextFrame || mFrameCallbacks.isNotEmpty() || !mEventQueue.isEmpty()) {
`,
  ],
];

/** Reanimated's file with the changes in it; a file that has them stays as it is. */
function safeDrawing(kotlin) {
  if (CHANGES.every(([, after]) => kotlin.includes(after))) return kotlin;
  if (CHANGES.some(([before]) => kotlin.split(before).length !== 2)) {
    throw new Error("with-safe-drawing.js was made for Reanimated 4.7.1, this is another one. From 4.8.1 on it does this by itself: take the plugin out.");
  }
  return CHANGES.reduce((file, [before, after]) => file.replace(before, () => after), kotlin);
}

module.exports = (config) =>
  withDangerousMod(config, [
    "android",
    (c) => {
      const file = join(c.modRequest.projectRoot, FILE);
      writeFileSync(file, safeDrawing(readFileSync(file, "utf8")));
      return c;
    },
  ]);
module.exports.safeDrawing = safeDrawing;
module.exports.FILE = FILE;
