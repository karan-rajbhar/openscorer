// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
  // `~/` is the site's code and `@/` the app's (`metro.config.js`): TypeScript
  // checks those paths and names, the import plugin cannot.
  { rules: { "import/no-unresolved": "off", "import/namespace": "off" } },
  { ignores: ["dist/*", "android/*", "ios/*", ".expo/*"] },
]);
