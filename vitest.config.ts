import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/**
 * The app's bundle goes through the React Compiler, which may read a value
 * while a page is drawn that the code as written reads only on a tap
 * (`asked!.id` of nothing: a page that never opened, with all its tests
 * green). So the app's files go through it here too, with Expo's own copy.
 */
function asInTheApp(): Plugin {
  const expo = createRequire(new URL("./mobile/package.json", import.meta.url));
  return {
    name: "react-compiler-for-the-app",
    enforce: "pre",
    async transform(code, id) {
      const [file = ""] = id.split("?");
      if (!/\/mobile\/src\/.*\.tsx?$/.test(file)) return null;
      const babel = expo("@babel/core") as {
        transformAsync: (
          code: string,
          options: object,
        ) => Promise<{
          code: string;
          map: { version: number; mappings: string } & Record<
            "names" | "sources",
            string[]
          >;
        } | null>;
      };
      return babel.transformAsync(code, {
        filename: file,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [
          [expo.resolve("babel-plugin-react-compiler"), { target: "19" }],
        ],
      });
    },
  };
}

export default defineConfig({
  plugins: [asInTheApp(), react()],
  resolve: {
    // The app has its own copy: one for both, so a test can stand in for it.
    dedupe: ["@tanstack/react-query"],
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      "react/compiler-runtime": fileURLToPath(
        new URL("./src/test/compiler-runtime.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    testTimeout: 10000,
    restoreMocks: true,
    coverage: {
      reporter: ["text", "lcov"],
      include: ["src/**"],
      exclude: [
        "src/lib/supabase/types.ts",
        "src/**/*.test.*",
        "src/components/ui/**",
      ],
    },
  },
});
