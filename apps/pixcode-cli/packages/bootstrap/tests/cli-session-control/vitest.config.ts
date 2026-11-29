// This adapter is independently verified; it does not load the root application setup and does not rely on CLI aggregation builds.
export default {
  test: {
    environment: "node",
    setupFiles: [],
    include: [
      "tests/cli-session-control/**/*.test.ts",
      "src/cli-session-control/contract.test.ts",
      "tests/session-control/standalone-bootstrap.test.ts",
    ],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
};
