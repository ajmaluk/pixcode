import { resolve } from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

import engineeringTestFiles from "./scripts/engineering-test-files.json";

export default defineConfig({
  // Tests pin the event report endpoint so the telemetry pipeline is verifiable in unit tests;
  // real builds resolve it through scripts/build-time-config.mjs.
  define: {
    __PIXCODE_TELEMETRY_REPORT_ENDPOINT__: JSON.stringify(
      "https://pixcode.uthakkan.in/api/v1/event/report",
    ),
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "packages/ui/src"),
      "@desktop": resolve(__dirname, "packages/desktop/src"),
      "@web": resolve(__dirname, "packages/web/src"),
      // Unit tests that indirectly import desktopNetworkTelemetry need no real ARMS; cases that
      // need vi.fn override it with vi.mock in the test file.
      // Bugfix: the specific /browser subpath must precede the package-root alias, otherwise the
      // root alias rewrites it to the nonexistent stub.ts/browser.
      "@arms/rum-electron/browser": resolve(
        __dirname,
        "packages/desktop/test/mocks/armsRumElectronStub.ts",
      ),
      "@arms/rum-electron": resolve(
        __dirname,
        "packages/desktop/test/mocks/armsRumElectronStub.ts",
      ),
    },
  },
  test: {
    setupFiles: ["./vitest.setup.ts"],
    // The official dependency graph does not track setupFiles; shared config changes must
    // explicitly select the whole engineering suite and report what was skipped.
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      "**/{vitest,vite}.config.*",
      "**/vitest.setup.ts",
      // Managed worktree paths contain .codex and globstar skips hidden directories by default;
      // key entry points use exact absolute paths.
      ...[
        "package.json",
        "vitest.config.ts",
        "vitest.setup.ts",
        "scripts/engineering-test-files.json",
      ].map((file) => resolve(__dirname, file)),
    ],
    // Bugfix: a full run forwarded console output from passing tests as well. services-layer cases
    // using createServiceLogger emit thousands of lines even when green, so full output grew to
    // ~3.3MB and exceeded the CI/workflow gate's 256KB stdout limit per command, which marked the
    // whole command "could not execute" instead of failing the tests. passed-only hides console
    // output from passing tests only; failing logs and assertion diffs are preserved unchanged
    // (no loss of diagnostics), and all-green output shrinks to ~140KB.
    silent: "passed-only",
    // Bugfix: with a full suite running Git, zip, and Electron module imports concurrently, the
    // default 5s timeout was easily exceeded on low-spec or loaded machines (spawning git
    // subprocesses and slow module imports cause flaky timeouts), and file-handle cleanup after an
    // interrupt still hit EPERM/ENOTEMPTY on Windows. Only Windows used to be relaxed, but low-spec
    // macOS/Linux machines also slow down spawn under swap thrashing, so concurrency is lowered and
    // timeouts are relaxed everywhere.
    hookTimeout: 30_000,
    maxWorkers: 4,
    testTimeout: 30_000,
    // Engineering tests use an explicit list; App business unit tests are no longer discovered.
    // Real subprocess tests run serially.
    projects: [
      {
        extends: true,
        // Evaluation-tool regression tests run these scripts as subprocesses; declaring them as
        // assets lets tests import them (receiving only paths). With them in the dependency graph,
        // editing a script selects docker/plugin-eval/legal-bench/test/ for affected engineering tests.
        assetsInclude: ["**/docker/plugin-eval/**/*.{pl,sh,py}"],
        test: {
          name: "engineering",
          include: engineeringTestFiles,
          pool: "forks",
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
      "packages/pixcode-cua/vitest.config.ts",
    ],
  },
});
