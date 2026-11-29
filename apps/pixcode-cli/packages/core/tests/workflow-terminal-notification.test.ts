// ============================================================
// The three final state words of dwf final state notification and the copy table of provider stop (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md)
// ============================================================
// Nail the formatter directly: `<status>` with real final words, `<stop-reason>` only present on stopped, `<error>` block
// Select copy by providerStop.kind (reason → action → fact line → original text line), and the presentation guide will be branched by reason;
// legacy `Workflow` (without runStatus) is byte-for-byte unchanged.

import { describe, expect, it } from "vitest";
import type { DynamicWorkflowRunError } from "@pixcode/contracts";
import {
  formatTaskNotification,
  formatWorkflowProviderStopError,
  formatWorkflowStallNotification,
  type TaskNotificationInput,
} from "../src/runtime-task/notification.js";

const BASE: TaskNotificationInput = {
  status: "killed",
  summary: 'Workflow "nightly audit" was stopped.',
  taskId: "dwfrun-1",
  taskType: "local_workflow",
  deliveryGuidance: true,
};

function providerStop(
  overrides: Partial<NonNullable<DynamicWorkflowRunError["providerStop"]>> = {},
): DynamicWorkflowRunError {
  return {
    code: "ProviderStop",
    message: "Subagent turn failed: [1006] token expired",
    providerStop: {
      kind: "auth",
      reason: "auth_failed",
      providerId: "account:pixcode-account-plan",
      providerLabel: "account provider",
      modelId: "GLM-5.3",
      providerCode: "1006",
      subagent: "verify@2",
      subagentName: "verifier",
      phase: "Verify",
      rawMessage: "[1006] token expired",
      ...overrides,
    },
  };
}

describe("formatTaskNotification (local_workflow): three final state words", () => {
  it("stopped(user): <status>stopped</status> + <stop-reason>user</stop-reason> + instructions not to resume", () => {
    const text = formatTaskNotification({ ...BASE, runStatus: "stopped", stopReason: "user" });
    expect(text).toContain("<status>stopped</status>");
    expect(text).toContain("<stop-reason>user</stop-reason>");
    expect(text).toContain("The user stopped this workflow on purpose.");
    expect(text).not.toContain("<stopped-by>");
    expect(text).not.toContain("resumable as-is");
  });

  it("stopped(interrupted): The guide directly gives ResumeWorkflowRun and run_id", () => {
    const text = formatTaskNotification({
      ...BASE,
      runStatus: "stopped",
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "the owning process exited" },
      error: "the owning process exited",
    });
    expect(text).toContain("<stop-reason>interrupted</stop-reason>");
    expect(text).toContain("<error>the owning process exited</error>");
    expect(text).toContain("The process that owned this run exited before it finished.");
    expect(text).toContain('ResumeWorkflowRun with run_id="dwfrun-1"');
  });

  it("stopped(provider): <error> is an integral part of the copywriting table. It guides you to resolve the cause first and then resume. Do not rebuild.", () => {
    const text = formatTaskNotification({
      ...BASE,
      runStatus: "stopped",
      stopReason: "provider",
      failure: providerStop(),
      error: "Subagent turn failed: [1006] token expired",
    });
    expect(text).toContain("<stop-reason>provider</stop-reason>");
    expect(text).toContain("<error>\n");
    expect(text).toContain("Sign-in to account provider (account:pixcode-account-plan) expired");
    expect(text).toContain('then call ResumeWorkflowRun with run_id="dwfrun-1"');
    expect(text).toContain(
      "provider=account:pixcode-account-plan model=GLM-5.3 subagent=verify@2 phase=Verify code=1006",
    );
    expect(text).toContain("raw: [1006] token expired");
    // The original text only appears in the raw line, and the message will not be posted again.
    expect(text).not.toContain("<error>Subagent turn failed");
    expect(text).toContain("A provider-side error stopped this run");
    expect(text).toContain("resolve the cause with the user before calling ResumeWorkflowRun");
    expect(text).toContain("Do not rebuild the workflow.");
  });

  it("stopped(provider) and the quota is stopped with a reset time: the instructions say that it will automatically resume, do not resume first.", () => {
    const text = formatTaskNotification({
      ...BASE,
      runStatus: "stopped",
      stopReason: "provider",
      failure: providerStop({
        kind: "quota",
        reason: "rate_limited",
        providerCode: "1308",
        resetAt: Date.UTC(2026, 9, 19, 12),
      }),
    });
    expect(text).toContain("The run resumes by itself after the usage cap resets");
    expect(text).not.toContain("resolve the cause with the user before calling ResumeWorkflowRun");
    // Limit suspension without reset time (such as arrears of 1005) is still the same: resolve it with the user first.
    const noReset = formatTaskNotification({
      ...BASE,
      runStatus: "stopped",
      stopReason: "provider",
      failure: providerStop({ kind: "quota", reason: "invalid_request", providerCode: "1005" }),
    });
    expect(noReset).toContain("resolve the cause with the user before calling ResumeWorkflowRun");
  });

  it("errored: The guide points to AmendWorkflow and explicitly states that ResumeWorkflowRun will reject it.", () => {
    const text = formatTaskNotification({
      ...BASE,
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
      failure: { code: "DriverError", message: "script threw TypeError" },
    });
    expect(text).toContain("<status>errored</status>");
    expect(text).not.toContain("<stop-reason>");
    expect(text).toContain("<error>script threw TypeError</error>");
    expect(text).toContain("The workflow script failed.");
    expect(text).toContain("AmendWorkflow");
    expect(text).toContain('run_id="dwfrun-1"');
    expect(text).toContain("ResumeWorkflowRun will refuse this run");
  });

  // Script files (docs/dynamic-workflow/launch.md "Script files"): When there is a file, the next step is "Edit that
  // File, use `path` to revise". If there is no file, then fall back to the old saying of "change the script and then submit it inline". Both sentences must be nailed byte by byte
  // ——The model copies exactly `run_id` and `path` here.
  it("errored + scriptPath: the guidance mentions the path, the `path` parameter, and \"do not inline-paste\"", () => {
    const text = formatTaskNotification({
      ...BASE,
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
      scriptPath: ".pixcode/workflow-drafts/audit.dwf.ts",
    });
    expect(text).toContain(
      'The run\'s script is at .pixcode/workflow-drafts/audit.dwf.ts. Edit that file in place, then call AmendWorkflow (run_id="dwfrun-1", path=".pixcode/workflow-drafts/audit.dwf.ts") so finished work is reused — do not paste the script inline. ResumeWorkflowRun will refuse this run: replaying the same script would fail the same way.',
    );
    // The whole sentence of the old saying disappears when there is a document: the coexistence of two sentences will make the model think that inline resubmission is still an equal path.
    expect(text).not.toContain("Fix the script and submit it with AmendWorkflow");
  });

  it("errored without scriptPath: the old sentence remains unchanged byte by byte", () => {
    const text = formatTaskNotification({
      ...BASE,
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
    });
    expect(text).toContain(
      'Fix the script and submit it with AmendWorkflow (run_id="dwfrun-1") so finished work is reused. ResumeWorkflowRun will refuse this run: replaying the same script would fail the same way.',
    );
    expect(text).not.toContain("Edit that file in place");
  });

  it("stopped(model) + scriptPath: There is an additional sentence at the end of the sentence stopped to modify the script: \"Edit it and pass path\"", () => {
    const text = formatTaskNotification({
      ...BASE,
      runStatus: "stopped",
      stopReason: "model",
      scriptPath: ".pixcode/workflow-drafts/audit.dwf.ts",
    });
    expect(text).toContain("You stopped this workflow with TaskStop.");
    expect(text).toContain(
      "Its script is at .pixcode/workflow-drafts/audit.dwf.ts: edit that file and pass `path`.",
    );
  });

  it("stopped(model) without scriptPath: indicates that the model is stopped and revised directly next time, without giving a file path.", () => {
    const text = formatTaskNotification({ ...BASE, runStatus: "stopped", stopReason: "model" });
    expect(text).toContain("<stop-reason>model</stop-reason>");
    expect(text).toContain("You stopped this workflow with TaskStop.");
    expect(text).toContain(
      "(Next time, amend the running run directly: AmendWorkflow stops it for you.)",
    );
    expect(text).not.toContain("edit that file and pass");
  });

  it("scriptPath is only fed to errored and stopped(model): the rest of the final state instructions remain unchanged.", () => {
    const withPath = { ...BASE, scriptPath: ".pixcode/workflow-drafts/audit.dwf.ts" };
    for (const input of [
      { ...withPath, status: "completed", runStatus: "completed" as const },
      { ...withPath, runStatus: "stopped" as const, stopReason: "user" as const },
      { ...withPath, runStatus: "stopped" as const, stopReason: "interrupted" as const },
    ]) {
      const text = formatTaskNotification(input);
      expect(text).not.toContain(".pixcode/workflow-drafts/audit.dwf.ts");
    }
  });

  it("legacy Workflow (without runStatus) inherits the tracker vocabulary and old guidelines byte by byte", () => {
    const text = formatTaskNotification({ ...BASE, status: "failed", error: "boom" });
    expect(text).toContain("<status>failed</status>");
    expect(text).not.toContain("<stop-reason>");
    expect(text).toContain("<error>boom</error>");
    expect(text).toContain(
      "if the process died (error code Interrupted), the run is resumable as-is.",
    );
  });
});

describe("formatWorkflowProviderStopError: Copy table by kind", () => {
  const cases: {
    kind: NonNullable<DynamicWorkflowRunError["providerStop"]>["kind"];
    first: RegExp;
    second: RegExp;
    extra?: Partial<NonNullable<DynamicWorkflowRunError["providerStop"]>>;
  }[] = [
    {
      kind: "auth",
      first:
        /Sign-in to account provider \(account:pixcode-account-plan\) expired while subagent verifier \(phase "Verify"\) was running\./,
      second:
        /Ask the user to sign in to account provider again, then call ResumeWorkflowRun with run_id="dwfrun-1"\. Finished steps are kept\./,
    },
    {
      kind: "not_configured",
      first:
        /Provider account:pixcode-account-plan is not configured on this machine, so subagent verifier \(phase "Verify"\) could not send its request\./,
      second:
        /configure the provider or switch this session to another model, then call ResumeWorkflowRun/,
    },
    {
      kind: "model_unavailable",
      first: /Model GLM-5\.3 is not available on account provider \(not in the user's plan, or retired\)\./,
      second:
        /switch this session to a model the plan includes, then call ResumeWorkflowRun with run_id="dwfrun-1"\. Subagents follow the session's model\./,
    },
    {
      kind: "invalid_request",
      first:
        /account provider rejected subagent verifier \(phase "Verify"\)'s request as invalid \(code 3001\)\./,
      second:
        /Switching the session to another model usually clears this; then call ResumeWorkflowRun/,
      extra: { providerCode: "3001", reason: "invalid_request" },
    },
    {
      kind: "quota",
      first: /account provider reports the user's quota is exhausted \(code 1005\)\./,
      second:
        /top up or upgrade the plan, or switch to another provider, then call ResumeWorkflowRun/,
      extra: { providerCode: "1005", reason: "invalid_request" },
    },
    {
      kind: "quota",
      first:
        /account provider reports the user's usage cap is reached \(code 1308\); it resets at 2026-09-13T12:00:00\.000Z\./,
      // Quota stops with reset time will automatically resume (bootstrap's dynamic-workflow-quota-resume.ts):
      // What the main agent should do is to tell the user not to Resume first.
      second:
        /PixCode resumes this run by itself a minute after the reset, while this session is open or the next time it is opened\. Tell the user; do not call ResumeWorkflowRun before the reset, and do not rebuild the workflow\./,
      extra: { providerCode: "1308", reason: "rate_limited", resetAt: Date.UTC(2026, 8, 13, 12) },
    },
    {
      kind: "other",
      first:
        /account provider refused subagent verifier \(phase "Verify"\)'s request with a permanent error \(code 1314\)\./,
      second:
        /Resolve it with the user \(the raw message below says what the provider wants\), then call ResumeWorkflowRun/,
      extra: { providerCode: "1314", reason: "unknown" },
    },
  ];

  it.each(cases)(
    "$kind (code $extra.providerCode): reason → action → fact line → original text line",
    ({ kind, first, second, extra }) => {
      const text = formatWorkflowProviderStopError(providerStop({ kind, ...extra }), "dwfrun-1");
      const lines = text.split("\n");
      expect(lines[0]).toMatch(first);
      expect(lines[1]).toMatch(second);
      expect(lines[2]).toBe(
        `provider=account:pixcode-account-plan model=GLM-5.3 subagent=verify@2 phase=Verify code=${extra?.providerCode ?? "1006"}`,
      );
      expect(lines[3]).toBe("raw: [1006] token expired");
      expect(lines).toHaveLength(4);
    },
  );

  it("Each placeholder has a secret: no display name / no subagent name / no phase / no original text / no code", () => {
    const text = formatWorkflowProviderStopError(
      {
        code: "ProviderStop",
        message: "x",
        providerStop: { kind: "auth", reason: "auth_failed" },
      },
      "dwfrun-2",
    );
    expect(text.split("\n")).toEqual([
      "Sign-in to the provider expired while subagent a subagent was running.",
      'Ask the user to sign in to the provider again, then call ResumeWorkflowRun with run_id="dwfrun-2". Finished steps are kept.',
      "provider=unknown model=unknown subagent=unknown code=auth_failed",
    ]);
  });

  it("Return message when there is no providerStop details", () => {
    expect(formatWorkflowProviderStopError({ code: "Interrupted", message: "exited" }, "r")).toBe(
      "exited",
    );
  });
});

describe("formatWorkflowStallNotification", () => {
  it("Explain clearly: how long it took before success, what the provider is answering, current concurrency, run is still running, don’t touch it", () => {
    const text = formatWorkflowStallNotification({
      runLabel: "nightly audit",
      runId: "dwfrun-1",
      sinceMs: 20 * 60_000,
      reason: "rate_limited",
      cap: 3,
    });
    expect(text).toContain("<workflow-stall>");
    expect(text).toContain("<run-id>dwfrun-1</run-id>");
    expect(text).toContain("<run>nightly audit</run>");
    expect(text).toContain("<since-ms>1200000</since-ms>");
    expect(text).toContain("<dominant-reason>rate_limited</dominant-reason>");
    expect(text).toContain("<cap>3</cap>");
    expect(text).toContain(
      "Workflow run nightly audit (dwfrun-1) has not completed a model request in 20 minutes; the provider keeps answering rate_limited and the run is retrying with backoff (current fan-out 3).",
    );
    expect(text).toContain("It is still running and needs nothing from you.");
  });

  it("reason / cap When absent, the copy deteriorates and becomes empty.", () => {
    const text = formatWorkflowStallNotification({
      runLabel: "r",
      runId: "dwfrun-1",
      sinceMs: 90_000,
    });
    expect(text).not.toContain("<dominant-reason>");
    expect(text).not.toContain("<cap>");
    expect(text).toContain(
      "in 2 minutes; the provider keeps failing requests and the run is retrying with backoff.",
    );
  });
});
