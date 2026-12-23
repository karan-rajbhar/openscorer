// The browser things the site's code expects come first, before any screen
// is loaded and before Expo sets its own page address.
import "expo";
import "./src/bridge/globals";
// Before the screens: woken in the background, the app has none.
import "./src/sending/background";
import "expo-router/entry";
