/**
 * From Android 16 on the phone shows its home screen behind the app while a
 * finger goes back on the first page (`modules/back-preview`). Older ones
 * stay as they are, so the switch is a resource with a value for each.
 */
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$["android:enableOnBackInvokedCallback"] = "@bool/back_preview";
    return c;
  });
