import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The app has its own copy: one for both, so a test can stand in for it.
    dedupe: ["@tanstack/react-query"],
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      // The phone app's own code, for the tests that run it.
      "@": fileURLToPath(new URL("./mobile/src", import.meta.url)),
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
