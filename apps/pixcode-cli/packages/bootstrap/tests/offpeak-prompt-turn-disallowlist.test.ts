import { describe, expect, it, vi } from "vitest";
import {
  buildTurnToolDisallowlist,
  resolveTurnOffPeakTaskId,
  startPromptTurn,
} from "../src/pixcode-protocol-v4/commands/prompt-turn.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";
import type { SendInputOptions } from "../src/app/types.js";
import type { V4SessionRecordView } from "../src/pixcode-protocol-v4/commands/types.js";

describe("buildTurnToolDisallowlist (off-peak, D49)", () => {
  it("The automation wheel only hides the three cron writing tools and does not hide OffPeakCreate (D49-3 reverse assertion)", () => {
    const tools = buildTurnToolDisallowlist({ automationId: "automation-1" });
    expect(tools).not.toContain("SendMessage");
    expect(tools).toEqual(expect.arrayContaining(["CronCreate", "CronUpdate", "CronDelete"]));
    expect(tools).not.toContain("OffPeakCreate");
    expect(tools).not.toContain("Workflow");
  });

  it("The idle wheel hides OffPeakCreate and workflow execution entry, SendMessage is available, and OffPeakList and cron tools are not affected.", () => {
    const tools = buildTurnToolDisallowlist({ offPeakTaskId: "offpeak-1" });
    expect(tools).toEqual([
      "OffPeakCreate",
      "Workflow",
      "CreateWorkflow",
      "AmendWorkflow",
      "ResumeWorkflowRun",
      "EvalWorkflowSnippet",
    ]);
  });

  it("The idle time round merges the caller's existing denylist (the host is dispatched with CronCreate, D45+D49)", () => {
    const tools = buildTurnToolDisallowlist({
      offPeakTaskId: "offpeak-1",
      toolDisallowlist: ["CronCreate"],
    });
    expect(tools).toEqual(expect.arrayContaining(["CronCreate", "OffPeakCreate", "Workflow"]));
    expect(tools).toHaveLength(7);
  });

  it("Ordinary user wheel does not add any hidden", () => {
    expect(buildTurnToolDisallowlist({})).toBeUndefined();
  });
});

describe("resolveTurnOffPeakTaskId", () => {
  it("Explicit offPeakTaskId takes precedence", () => {
    expect(resolveTurnOffPeakTaskId({ offPeakTaskId: "offpeak-1", inputId: "whatever" })).toBe(
      "offpeak-1",
    );
  });

  it("Continue running inputId prefix (offpeak-<uuid>:resume:<uuid>)", () => {
    expect(resolveTurnOffPeakTaskId({ inputId: "offpeak-abc:resume:def" })).toBe("offpeak-abc");
  });

  it("No misjudgment between normal and automation inputId", () => {
    expect(resolveTurnOffPeakTaskId({ inputId: "user-input-1" })).toBeUndefined();
    expect(resolveTurnOffPeakTaskId({ inputId: "automation-1:run:x" })).toBeUndefined();
    // A naked prefix (no id subject) does not count as a valid identity.
    expect(resolveTurnOffPeakTaskId({ inputId: "offpeak-" })).toBeUndefined();
  });
});

describe("Idle turn cleanup coexists with current execution constraints", () => {
  it.each(["completed", "queued", "rejected", "thrown"])(
    "%s leaves no idle identity behind and does not drop modelExecution/sharedContextRefs",
    async (outcome) => {
      const completion = Promise.withResolvers<void>();
      const sendInput = vi.fn(async () => {
        if (outcome === "thrown") throw new Error("admission failed");
        if (outcome === "rejected") return { kind: "rejected", reason: "no_active_turn" };
        if (outcome === "queued") return { kind: "queued", queueItemId: "q1" };
        return { kind: "started_turn", turnId: "turn-1", completion: completion.promise };
      });
      const record = {
        app: createFakeApp(undefined, {
          sendInput: sendInput as ReturnType<typeof createFakeApp>["sendInput"],
        }),
        workspace: { workspacePath: "/test/offpeak" },
        persistence: "immediate",
        traceContext: { traceId: "trace-offpeak", sessionId: "sess_test" },
        activeOffPeakTaskId: "previous-id",
      } as V4SessionRecordView;
      const modelExecution = { selectionScope: "execution" } satisfies NonNullable<
        SendInputOptions["modelExecution"]
      >;
      const sharedContextRefs: NonNullable<SendInputOptions["sharedContextRefs"]> = [];
      const run = startPromptTurn({ getRecord: () => record }, record, {
        content: "p",
        inputId: "input-1",
        offPeakTaskId: "current-id",
        modelExecution,
        sharedContextRefs,
      });
      if (outcome === "thrown" || outcome === "rejected") {
        await expect(run).rejects.toThrow();
      } else {
        const started = await run;
        if (outcome === "completed") {
          expect(record.activeOffPeakTaskId).toBe("current-id");
          completion.resolve();
          await started.completion;
        }
      }
      expect(sendInput).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          modelExecution,
          sharedContextRefs,
          offPeakTaskId: "current-id",
          toolDisallowlist: [
            "OffPeakCreate",
            "Workflow",
            "CreateWorkflow",
            "AmendWorkflow",
            "ResumeWorkflowRun",
            "EvalWorkflowSnippet",
          ],
        }),
      );
      expect(record.activeOffPeakTaskId).toBe("previous-id");
      expect(record.activeBotDeliveryTarget).toBeUndefined();
    },
  );
});
