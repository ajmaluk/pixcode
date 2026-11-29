// The contract aspect of progress projection: an engine RunEvent → a dynamic_workflow_run_progress session event.
// What is nailed here is **bounding** (bounding) and vocabulary, not projection semantics (that is in bootstrap
// product-projection test). See docs/dynamic-workflow/presentation.md "The run state the pane draws".
import { describe, expect, it } from "vitest";
import {
  DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS,
  SessionEventType,
  boundDynamicWorkflowRunEventPayload,
} from "../src/index.js";

describe("dynamic workflow run progress session event", () => {
  it("Event types enter the SessionEventType vocabulary", () => {
    expect(SessionEventType.DynamicWorkflowRunProgress).toBe("dynamic_workflow_run_progress");
  });
});

describe("boundDynamicWorkflowRunEventPayload", () => {
  it("Small loads are passed verbatim without setting truncated", () => {
    const source = {
      instance: { siteId: "ask#1", ordinal: 2 },
      outcome: "failed",
      error: { code: "ValidationFailed", message: "field name is missing" },
    };
    expect(boundDynamicWorkflowRunEventPayload(source)).toEqual({
      payload: source,
      truncated: false,
    });
  });

  it("Very long strings are truncated according to the upper limit and concatenated truncated", () => {
    const long = "x".repeat(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength + 100);
    const { payload, truncated } = boundDynamicWorkflowRunEventPayload({ finalText: long });
    expect(truncated).toBe(true);
    expect((payload.finalText as string).length).toBe(
      DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength,
    );
  });

  it("Truncate without cutting surrogate pairs (surrogate-safe)", () => {
    // The upper limit falls right in the middle of a 4-byte emoji: it would be better to lose one character than produce an orphan surrogate.
    const emoji = "😀";
    const head = "a".repeat(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength - 1);
    const { payload } = boundDynamicWorkflowRunEventPayload({ text: `${head}${emoji}` });
    const text = payload.text as string;
    expect(text.length).toBe(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength - 1);
    expect(/[\uD800-\uDFFF]/.test(text)).toBe(false);
  });

  it("Very long arrays are truncated and truncated according to the upper limit", () => {
    const violations = Array.from(
      { length: DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxArrayItems + 5 },
      (_, index) => ({ path: `/a/${index}` }),
    );
    const { payload, truncated } = boundDynamicWorkflowRunEventPayload({ violations });
    expect(truncated).toBe(true);
    expect((payload.violations as unknown[]).length).toBe(
      DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxArrayItems,
    );
  });

  it("Too deep nesting is cut off at the upper limit and truncated", () => {
    let deep: Record<string, unknown> = { leaf: 1 };
    for (
      let level = 0;
      level < DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxDepth + 3;
      level += 1
    ) {
      deep = { nested: deep };
    }
    const { truncated } = boundDynamicWorkflowRunEventPayload(deep);
    expect(truncated).toBe(true);
  });

  it("Non-JSON values ​​(Infinity / undefined / functions) are normalized and never produce non-serializable payloads", () => {
    // Any non-finite number in JSON will become null; it will be folded once and the structure will be equivalent before and after it is dropped into the database.
    const { payload } = boundDynamicWorkflowRunEventPayload({
      stats: { ratio: Number.POSITIVE_INFINITY, count: 98 },
      absent: undefined,
      fn: () => 1,
    });
    expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
    expect((payload.stats as Record<string, unknown>).ratio).toBeNull();
    expect(payload).not.toHaveProperty("absent");
    expect(payload).not.toHaveProperty("fn");
  });

  it("When the number of keys exceeds the upper limit, only the first few keys are retained and truncated", () => {
    const wide: Record<string, unknown> = {};
    for (let index = 0; index < DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxKeys + 4; index += 1) {
      wide[`k${index}`] = index;
    }
    const { payload, truncated } = boundDynamicWorkflowRunEventPayload(wide);
    expect(truncated).toBe(true);
    expect(Object.keys(payload).length).toBe(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxKeys);
  });
});
