import { createMobileTerminalScenario } from "#e2e/helpers/web-remote-terminal-scenario";

describe("E2E_MRO04: Mobile phone remote control terminal and desktop isolation (SSH)", () => {
  const scenario = createMobileTerminalScenario(true);
  after(scenario.cleanup);
  it(
    "The paired mobile phone opens, executes and reopens the terminal, and the original terminal on the desktop continues to be available.",
    scenario.terminal,
  );
});
