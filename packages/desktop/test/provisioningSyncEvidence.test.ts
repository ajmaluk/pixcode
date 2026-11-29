import { describe, expect, it } from "vitest";
import { parseProvisioningSyncEvents } from "./e2e/helpers/provisioning-sync-evidence.js";

const context = {
  environmentKey: "env-a",
  trigger: "personal-config",
  status: "failed",
  durationMs: 14,
};
const warning = `[2026-09-25 00:10:00] [warn] [pid:123] [main] [provider-provisioning] Environment sync did not apply ${JSON.stringify(context)}`;

describe("Authentic Main Provisioning results forensics", () => {
  it("Two types of events, success and failure, are retained for reconciliation between the number of submissions and the number of returns.", () => {
    const completed = warning
      .replace("[warn]", "[info]")
      .replace("sync did not apply", "sync completed")
      .replace('"status":"failed"', '"status":"applied"');
    expect(parseProvisioningSyncEvents(`${completed}\n${warning}\n`)).toEqual([
      { kind: "completed", ...context, status: "applied" },
      { kind: "warning", ...context },
    ]);
  });

  it("Recognize structured warnings and do not count renderer translations as Main execution results", () => {
    expect(
      parseProvisioningSyncEvents(`${warning}\n${warning.replace("[main]", "[renderer]")}\n`),
    ).toEqual([{ kind: "warning", ...context }]);
  });

  it("Refuse to obtain evidence when the completion log is inconsistent with the failure status, and cannot be pretended to have been applied.", () => {
    const wrong = warning
      .replace("[warn]", "[info]")
      .replace("sync did not apply", "sync completed");
    expect(() => parseProvisioningSyncEvents(`${wrong}\n`)).toThrow();
  });

  it("Only the last line being appended is ignored, and the real events are retained after the complete write", () => {
    expect(parseProvisioningSyncEvents(warning)).toEqual([]);
    expect(parseProvisioningSyncEvents(`${warning}\n`)).toHaveLength(1);
  });

  it("An error must be reported if a complete record of the Environment identity is missing.", () => {
    expect(() =>
      parseProvisioningSyncEvents(`${warning.replace('"environmentKey":"env-a",', "")}\n`),
    ).toThrow();
  });
});
