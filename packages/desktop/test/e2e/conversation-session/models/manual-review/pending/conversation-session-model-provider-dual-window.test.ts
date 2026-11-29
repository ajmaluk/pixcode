/**
 * Unimplemented placeholders retained from the regression directory gap file do not belong to the five passed regressions.
 * The current product does not have a user entrance for "New Main Window"; the real dual-window operation will be added after the entrance is determined.
 * There is no need to use Electron's internal windows to pretend to be a user's path, and it will not be counted in the official conversion result.
 */
describe("Model Provider dual main windows to be implemented E2E", () => {
  it.skip("F-APP-003: Conflicting rules for two main windows operating the same workspace at the same time", async function () {
    this.timeout(30000);
  });
});
