import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Bugfix: Both the test/ and tests/ directories exist in the external pixcode-cli history; after being merged into apps, both conventions need to be retained at the same time to prevent new package tests from being filtered out by the root include rule.
    include: [
      "test/**/*.test.ts",
      "tests/**/*.test.ts",
      "packages/*/test/**/*.test.ts",
      "packages/*/tests/**/*.test.ts",
    ],
  },
});
