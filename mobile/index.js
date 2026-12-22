// The browser things the site's code expects come first, before any screen
// is loaded and before Expo sets its own page address.
import "expo";
import "./src/bridge/globals";
import "expo-router/entry";
