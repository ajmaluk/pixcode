/**
 * Deterministic model side error stops the entire run (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Terminal states"): driver manager
 * `stopRun(ProviderStop)` is reported, the engine does not settle the node, and the script never sees it (`agent()` does not reject the model
 * Failure), the flying brothers' ask will always be abort, the settlement will be stopped (provider) and the failure will fall into the journal (can be resumed).
 */

import { describe, expect, it } from "vitest";
import { WorkflowError } from "@pixcode/dynamic-workflow";
import { runScript } from "./helpers.js";

const PROVIDER_STOP = new WorkflowError("ProviderStop", "Sign-in to PixCode expired.", {
  providerStop: {
    kind: "auth",
    reason: "auth_failed",
    providerId: "account:pixcode-account-plan",
    modelId: "GLM-5.3",
    providerCode: "1006",
    subagent: "ask#1@1",
    rawMessage: "[1006] token expired",
  },
});

describe("provider stop out of bounds", () => {
  it("The try/catch of the script cannot stop it: run is stopped with stopped(provider), brother ask is abort", async () => {
    const script = [
      'const a = agent("a", "You do things.");',
      'const b = agent("b", "You do things.");',
      "try {",
      '  await Promise.all([a.ask("go"), b.ask("go")]);',
      "} catch (e) {",
      '  return "caught";',
      "}",
      'return "done";',
    ].join("\n");

    const { settlement, journal, driver } = await runScript(script, {
      asks: {
        "ask#1": () => ({ type: "stop-run", error: PROVIDER_STOP }),
        // Brother ask never answers: only run-level abort can take it away.
        "ask#2": () => [],
      },
    });

    expect(settlement).toEqual({ status: "stopped", reason: "provider", error: PROVIDER_STOP });
    const run = journal.getRun("run");
    expect(run?.status).toBe("stopped");
    expect(run?.stopReason).toBe("provider");
    expect(run?.failure).toEqual(PROVIDER_STOP.toJSON());
    // Both in-flight ask requests were canceled by the driver side, and the node stopped at the running record at the time of admission (resume can be rerun based on this).
    expect(driver.cancels.map((c) => c.siteId).sort()).toEqual(["ask#1", "ask#2"]);
    expect(journal.getNode("run", "ask#1", 1)?.status).toBe("running");
    expect(journal.getNode("run", "ask#2", 1)?.status).toBe("running");
    const settled = driver.eventsOfType("run-settled");
    expect(settled).toEqual([
      {
        type: "run-settled",
        status: "stopped",
        stopReason: "provider",
        error: PROVIDER_STOP.toJSON(),
      },
    ]);
  });
});
