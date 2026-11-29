// CreateWorkflow's confirmation gate bypass (docs/dynamic-workflow/launch.md "The approval bypass").
//
// Two hard assertions: the bypass does not render the approval panel, and does not persist any permission rules. The second point is the key——
// Bringing permissionUpdates will turn "skip one confirmation" into a real authorization, and the ruling of spec is
// "Gate bypass is not equal to permission bypass": actors in run still inherit the permission profile of the session.
import assert from "node:assert/strict";
import test from "node:test";
import {
  ASK_USER_QUESTION_TOOL_NAME,
  CREATE_WORKFLOW_TOOL_NAME,
  type PermissionBrokerRequest,
} from "@pixcode/contracts";
import { createTuiPermissionRequester } from "../src/app-permission.js";
import type { ApprovalPrompt } from "../src/app-model.js";

function permissionRequest(
  overrides: Partial<PermissionBrokerRequest> = {},
): PermissionBrokerRequest {
  return {
    toolCallId: "tc-1",
    toolName: "Bash",
    riskLevel: "low",
    reason: "needs approval",
    input: { command: "ls" },
    ...overrides,
  } as PermissionBrokerRequest;
}

/** Collect every call to setApprovalQueue to prove "whether the panel is queued." */
function trackedRequester() {
  const enqueued: ApprovalPrompt[] = [];
  let statusCalls = 0;
  const requestPermission = createTuiPermissionRequester({
    setApprovalQueue: ((update: unknown) => {
      const next =
        typeof update === "function"
          ? (update as (current: ApprovalPrompt[]) => ApprovalPrompt[])([...enqueued])
          : (update as ApprovalPrompt[]);
      enqueued.length = 0;
      enqueued.push(...next);
    }) as Parameters<typeof createTuiPermissionRequester>[0]["setApprovalQueue"],
    setStatus: () => {
      statusCalls += 1;
    },
  });
  return { enqueued, requestPermission, statusCalls: () => statusCalls };
}

test("CreateWorkflow is auto-allowed without ever enqueuing an approval panel", async () => {
  const { enqueued, requestPermission, statusCalls } = trackedRequester();

  const result = await requestPermission(
    permissionRequest({ toolName: CREATE_WORKFLOW_TOOL_NAME, input: { source: "workflow {}" } }),
  );

  assert.equal(result.decision, "allow");
  // Hard assertion 1: The approval panel is never queued, so TUI will not flash the approval UI.
  assert.deepEqual(enqueued, []);
  // The panel is not rendered, and the status line should not be rewritten to read "Awaiting Approval".
  assert.equal(statusCalls(), 0);
});

test("the CreateWorkflow bypass persists no permission rule", async () => {
  const { requestPermission } = trackedRequester();

  const result = await requestPermission(
    permissionRequest({
      toolName: CREATE_WORKFLOW_TOOL_NAME,
      // Even if the server proposes a rule, bypassing never turns it into a persistent authorization.
      suggestedPermissionUpdates: [
        { type: "addRules", behavior: "allow", rules: [{ toolName: CREATE_WORKFLOW_TOOL_NAME }] },
      ],
    } as Partial<PermissionBrokerRequest>),
  );

  assert.equal(result.decision, "allow");
  // Hard assertion 2: No permission rules are written back - gate bypass ≠ permission bypass.
  assert.equal(result.permissionUpdates, undefined);
});

test("other tools still raise an approval panel and stay pending", async () => {
  const { enqueued, requestPermission } = trackedRequester();

  let settled = false;
  void requestPermission(permissionRequest({ toolName: "Bash" })).then(() => {
    settled = true;
  });
  // Let the microtask run for one round: if the bypass accidentally damages the ordinary tool, it will be resolved here.
  await Promise.resolve();

  assert.equal(enqueued.length, 1);
  assert.equal(enqueued[0]?.request.toolName, "Bash");
  assert.equal(settled, false, "a non-workflow tool must not be auto-allowed");
});

test("AskUserQuestion keeps its question-panel path", async () => {
  const { enqueued, requestPermission } = trackedRequester();

  void requestPermission(
    permissionRequest({
      toolName: ASK_USER_QUESTION_TOOL_NAME,
      // The lower bound of options is 2, and each option needs label + description (`value` will be rejected by .strict()).
      // If an error is given, the deny branch of "Illegal input" will be taken, so that this use case will not touch the question panel path at all.
      input: {
        questions: [
          {
            question: "Which approach?",
            header: "Approach",
            options: [
              { label: "A", description: "First approach" },
              { label: "B", description: "Second approach" },
            ],
          },
        ],
      },
    }),
  );
  await Promise.resolve();

  assert.equal(enqueued.length, 1);
  assert.ok(enqueued[0]?.questionState, "AskUserQuestion should still build question state");
});

test("an already-aborted request rejects before the bypass can allow it", async () => {
  const { enqueued, requestPermission } = trackedRequester();
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    requestPermission(permissionRequest({ toolName: CREATE_WORKFLOW_TOOL_NAME }), {
      signal: controller.signal,
    }),
    /cancelled/u,
  );
  // Cancellation takes precedence over bypass: You shouldn't let a canceled request go just because it's CreateWorkflow.
  assert.deepEqual(enqueued, []);
});
