import type { ModelProperties } from "@pixcode/contracts";

export type CaseKind =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "tool"
  | "json"
  | "web"
  | "system"
  | "context"
  | "reasoning"
  | "output";
export interface RegressionCase {
  id: string;
  kind: CaseKind;
  applies(properties: ModelProperties): boolean;
}
const text = (p: ModelProperties) => p.inputFormat.supportsText && p.outputFormat.supportsText;
export const cases: readonly RegressionCase[] = [
  { id: "TEXT-001", kind: "text", applies: text },
  { id: "IMAGE-001", kind: "image", applies: (p) => p.inputFormat.supportsImage },
  { id: "VIDEO-001", kind: "video", applies: (p) => p.inputFormat.supportsVideo },
  { id: "AUDIO-001", kind: "audio", applies: (p) => p.inputFormat.supportsAudio },
  { id: "PDF-001", kind: "pdf", applies: (p) => p.inputFormat.supportsPdf },
  { id: "TOOL-001", kind: "tool", applies: (p) => p.supportsToolCall },
  { id: "JSON-001", kind: "json", applies: (p) => p.supportsJsonSchemaOutput },
  { id: "WEB-001", kind: "web", applies: (p) => p.supportsNativeWebSearch },
  { id: "SYSTEM-001", kind: "system", applies: (p) => p.supportsMidConversationSystem },
  { id: "CONTEXT-001", kind: "context", applies: text },
  { id: "REASON-001", kind: "reasoning", applies: text },
  { id: "OUTPUT-001", kind: "output", applies: text },
];
export function selectCases(ids: string[]): readonly RegressionCase[] {
  if (ids.includes("*")) {
    if (ids.length !== 1) throw new Error("* Cannot be mixed with specific use cases");
    return cases;
  }
  // The same scenario is executed repeatedly with the old number; it is compatible with the historical list, but does not initiate billing requests repeatedly.
  return [...new Set(ids.map((id) => (id === "TOOL-002" ? "TOOL-001" : id)))].map((id) => {
    const test = cases.find((c) => c.id === id);
    if (!test) throw new Error("The test manifest references a non-existent use case");
    return test;
  });
}

export const REASONING_TASK_ID = "task-platform-v1";
export const REASONING_SECTIONS = [
  "goals and boundaries",
  "Components and Data",
  "status and timing",
  "Failure deduction",
  "Plan choice",
  "Verification and operation and maintenance",
] as const;
export const REASONING_PROMPT = `Please design an implementable architecture for a multi-tenant long task execution platform. Do not just list the component names.

Scenarios and constraints:
- With 2000 tenants, a peak of 300 tasks is submitted per second, and each task takes 1 second to 30 minutes to execute; the client may submit repeatedly after timeout. Tasks will call external interfaces to produce side effects.
- PostgreSQL is an existing persistent storage. The message queue only guarantees at least one delivery. The Worker is stateless and can be expanded horizontally; do not introduce global distributed transactions.
- A worker may crash, be network isolated, or be suspended for a long time at any moment; the old worker may still be restored after the lease expires, and two workers may think they own the same task.
- One type of external interface supports idempotent keys and key query results, and the other type does not support both; the external operation is successful but the response is lost, which is a real situation that must be handled.
- The user can cancel a task; cancellation, completion, and retries may occur concurrently. The client needs to restore the correct state after disconnecting and reconnecting, and cannot regard the UI state as the source of truth.
- There must be tenant quotas and fair scheduling; high-priority tasks cannot starve low-priority tasks for a long time. Deployed in two regions, the cross-region network may be interrupted. Disaster recovery goals and commitment boundaries must be stated.

Please analyze the constraint conflicts and propose a final solution. Output according to the following six Markdown second-level titles. Each section gives the specific design and reasons. The total answer is about 1200-1800 Chinese characters. No code is output to implement:
## 1. Goals and Boundaries
Write out key invariants, guaranteed and non-guaranteed semantics, especially distinguishing between task state and external side effects.
## 2. Components and data
Clarify the source of truth, minimum data table, unique keys, indexes, transaction boundaries, and how to recover when the commit is successful but the message is not sent.
## 3. Status and timing
Shows state transitions and a text arrow sequence diagram illustrating ownership, leasing, versioning or fencing, idempotence, cancellation, and final state contention.
## 4. Fault deduction
Deduced one by one: not joining the team after submission; external success but not recorded; old Worker recovery; cancellation and completion of competition; cross-regional isolation. Write observable states and recovery actions, and do not leave all problems to retry.
## 5. Plan selection
Compare at least two feasible options and make a clear choice; explain how the external interface does not support idempotence and how to avoid false exactly when querying-once commitment, and the costs of throughput, fairness, and consistency.
## 6. Verification and operation and maintenance
Provide at least five falsifiable fault injection tests, key indicators and alarms, manual intervention conditions, and acceptance methods for recovery targets.`;
