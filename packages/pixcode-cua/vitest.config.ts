import { defineConfig } from "vitest/config";

// Root unit tests reference a fixed project entry; missing this file aborts test discovery before public tests run.
export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: "cua-placeholder",
    include: ["test/**/*.test.ts"],
    // The root project defines standard and serial groups; keep an isolated group so worker counts do not abort the test runner.
    maxWorkers: 1,
    sequence: { groupOrder: 2 },
  },
});
