import { defineConfig } from "vitest/config";

// Place it in the module directory: Going up the package root directory, you will first find the configuration of apps/pixcode-cli, which only accepts use cases under test/.
export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ["**/*.test.ts"],
  },
});
