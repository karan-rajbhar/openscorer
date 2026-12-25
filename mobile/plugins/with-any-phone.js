/**
 * Google Play offers an app only to devices that have all it seems to need:
 * from the permission for the camera it takes that there must be one, from
 * the look at the connection that there is Wi-Fi, from the upright pages that
 * the screen stands. OpenScorer does without each of them.
 */
const { withAndroidManifest } = require("expo/config-plugins");

const NOT_NEEDED = ["android.hardware.camera", "android.hardware.wifi", "android.hardware.screen.portrait"];

module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const { manifest } = c.modResults;
    manifest["uses-feature"] = [
      ...(manifest["uses-feature"] ?? []).filter((feature) => !NOT_NEEDED.includes(feature.$["android:name"])),
      ...NOT_NEEDED.map((name) => ({ $: { "android:name": name, "android:required": "false" } })),
    ];
    return c;
  });
