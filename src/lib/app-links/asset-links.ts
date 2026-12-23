/**
 * Which Android app may open the site's links by itself. The phone asks for
 * it at `/.well-known/assetlinks.json` when the app is installed, and leaves
 * the links to the browser when the key that signed the app is not here.
 * Public by design. https://developer.android.com/training/app-links
 */

/**
 * SHA-256 of the certificates the app is signed with, one for each place it
 * comes from. Google Play signs with a key of its own: add that one here
 * (Play Console, App signing) before the app is there, and keep the others.
 */
const SIGNED_BY = [
  // The APK on our releases page.
  "76:77:C2:1A:7C:F0:AE:D8:07:7F:E9:12:92:BC:28:A6:E4:51:3B:25:65:A9:36:AE:D6:5F:C1:32:BA:9B:15:04",
];

export const ASSET_LINKS = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "in.openscorer.app",
      sha256_cert_fingerprints: SIGNED_BY,
    },
  },
];
