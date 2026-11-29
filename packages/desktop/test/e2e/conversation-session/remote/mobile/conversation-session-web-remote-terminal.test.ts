import { createMobileTerminalScenario } from "#e2e/helpers/web-remote-terminal-scenario";

describe("E2E_MRO04: Mobile phone remote control terminal is isolated from the desktop", () => {
  const scenario = createMobileTerminalScenario(false);
  after(scenario.cleanup);
  it(
    "The paired mobile phone opens, executes and reopens the terminal, and the original terminal on the desktop continues to be available.",
    scenario.terminal,
  );
  it(
    "Late subscriptions for recycled terminals are rejected, the real host and the original desktop terminal continue to work",
    scenario.lateSubscription,
  );
});
