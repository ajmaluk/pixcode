import { describe, expect, it } from "vitest";
import { hasCompletedSubagentSettingsLoad } from "#e2e/helpers/subagent-snapshot-wait";

const overview = (pid: number) =>
  `[pid:${pid}] [pixcode-host] [rpc:call] plugin-management.getPluginsOverview OK (397.9ms)`;
const list = (pid: number) => `[pid:${pid}] [pixcode-host] [rpc:call] subagents.list OK (12.1ms)`;

describe("Subagent sets the initial resource refresh barrier", () => {
  it("Making the list visible for the first time does not replace plugin initialization that is completed later.", () => {
    expect(hasCompletedSubagentSettingsLoad([list(10), overview(10)])).toBe(false);
  });

  it("Require the same Host to complete list refresh after plugin initialization", () => {
    expect(hasCompletedSubagentSettingsLoad([overview(10), list(20)])).toBe(false);
    expect(hasCompletedSubagentSettingsLoad([list(10), overview(10), list(10)])).toBe(true);
  });

  it("The transparent Main log is still paired according to the actual Host identity", () => {
    expect(
      hasCompletedSubagentSettingsLoad([
        `[pid:1] [main] [host-log] ${overview(10)}`,
        `[pid:1] [main] [host-log] ${list(20)}`,
      ]),
    ).toBe(false);
  });
});
