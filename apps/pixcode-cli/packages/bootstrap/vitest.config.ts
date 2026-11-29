import { defineConfig } from "vitest/config";

// Bootstrap tests are integration-heavy: they create real apps, seed bundled
// plugins, spawn child processes, and open real SQLite stores. The default 5s
// timeout is too small under parallel load, so match the root suite's 30s.
export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
    maxWorkers: 4,
  },
});
