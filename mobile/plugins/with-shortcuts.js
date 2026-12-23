/**
 * What `expo-quick-actions` leaves to the app (`src/shortcuts`):
 *
 * - Android: an icon for each shortcut, drawn here so that no pictures are
 *   kept. They are asked for by name only, so a release build is told not to
 *   drop them.
 * - iPhone: an app that is started by a shortcut. Expo passes it on before
 *   the app's code runs, and the package only looks where iPhones put it
 *   before SDK 58, so it was lost. It is kept until `src/shortcuts` asks.
 */
const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const circle = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;

/** Lucide's plus, radio and user-round; the bat of `src/ui/bat.tsx`. Each in a 24 by 24 box. */
const LINES = {
  start: ["M5,12h14", "M12,5v14"],
  live: ["M16.247,7.761a6,6 0 0 1 0,8.478", "M19.075,4.933a10,10 0 0 1 0,14.134", "M4.925,19.067a10,10 0 0 1 0,-14.134", "M7.753,16.239a6,6 0 0 1 0,-8.478", circle(12, 12, 2)],
  mine: [circle(12, 8, 5), "M20,21a8,8 0 0 0 -16,0"],
};
const GREEN = "#00985f";
const line = (d) => `<path android:pathData="${d}" android:strokeColor="${GREEN}" android:strokeWidth="2" android:strokeLineCap="round" android:strokeLineJoin="round"/>`;
const BAT = `<group android:rotation="45" android:pivotX="12" android:pivotY="12">
        <path android:pathData="M10.8,-1.5h2.4v9h-2.4z" android:fillColor="${GREEN}"/>
        <path android:pathData="M10.4,6.5h3.2a2,2 0 0 1 2,2v14a2,2 0 0 1 -2,2h-3.2a2,2 0 0 1 -2,-2v-14a2,2 0 0 1 2,-2z" android:fillColor="${GREEN}"/>
      </group>`;

/** The launcher cuts its own shape out of the middle two thirds. */
const icon = (inside) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background><color android:color="#f5f5f5"/></background>
  <foreground>
    <vector android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
      <group android:translateX="35" android:translateY="35" android:scaleX="1.5833" android:scaleY="1.5833">
      ${inside}
      </group>
    </vector>
  </foreground>
</adaptive-icon>
`;

const KEEP = `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@drawable/shortcut_*"/>
`;

function writeIcons(res) {
  const put = (folder, file, text) => {
    fs.mkdirSync(path.join(res, folder), { recursive: true });
    fs.writeFileSync(path.join(res, folder, file), text);
  };
  for (const [name, paths] of Object.entries(LINES)) put("drawable-anydpi-v26", `shortcut_${name}.xml`, icon(paths.map(line).join("\n      ")));
  put("drawable-anydpi-v26", "shortcut_score.xml", icon(BAT));
  put("raw", "shortcuts_keep.xml", KEEP);
}

const CLASS = /class SceneDelegate: ExpoAppSceneDelegate \{\n/;
const KEPT = `  // A shortcut that starts the app, for \`src/shortcuts\` to ask for; none: cleared.
  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
    UserDefaults.standard.set(connectionOptions.shortcutItem?.userInfo?["href"] as? String, forKey: "openscorer.shortcut")
    super.scene(scene, willConnectTo: session, options: connectionOptions)
  }

`;

function keepFirstShortcut(swift) {
  if (swift.includes("openscorer.shortcut")) return swift;
  // Not silently: without it a shortcut opens Home and nobody knows why.
  if (!CLASS.test(swift)) throw new Error("with-shortcuts: SceneDelegate.swift is not as SDK 58 makes it. Look at the plugin again.");
  return `import UIKit\n${swift.replace(CLASS, (found) => found + KEPT)}`;
}

module.exports = (config) => {
  config = withDangerousMod(config, ["android", (c) => {
    writeIcons(path.join(c.modRequest.platformProjectRoot, "app/src/main/res"));
    return c;
  }]);
  return withDangerousMod(config, ["ios", (c) => {
    const file = path.join(c.modRequest.platformProjectRoot, c.modRequest.projectName, "SceneDelegate.swift");
    fs.writeFileSync(file, keepFirstShortcut(fs.readFileSync(file, "utf8")));
    return c;
  }]);
};
