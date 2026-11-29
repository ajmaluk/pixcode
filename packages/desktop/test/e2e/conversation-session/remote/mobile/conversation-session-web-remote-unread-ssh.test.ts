import { createMobileUnreadScenario } from "#e2e/helpers/web-remote-unread-scenario";

describe("E2E_MRO03: Actual Web Viewing and Desktop Only Unreadable Writer (SSH)", () => {
  const scenario = createMobileUnreadScenario();
  after(scenario.cleanup);
  it(
    "MRO03 SSH: The front end remote end is not unread, and the source marker will be cleared after leaving the page.",
    scenario.ssh,
  );
});
