// ============================================================
// Dynamic Workflow Snippet Port - Synchronous compilation execution boundary of snippet
// ============================================================
// Parallel rather than merge with {@link import("./dynamic-workflow-run.port.js").DynamicWorkflowRunPort}:
// The premise of the run port is durable journal (without persistence, there is no run), while snippet is completely transient and
// Relying on only two execution ports - hanging it on the run port is equivalent to allowing the experimental channel to be linked to durability conditions.

import type { TraceContext } from "../tracing/tracer.js";

/** A JSON shape of a compile diagnostic (same shape as CreateWorkflow's diagnostic; the port does not import zod schema). */
export interface DynamicWorkflowSnippetDiagnostic {
  code: number;
  column: number;
  line: number;
  message: string;
}

export interface DynamicWorkflowSnippetEvalRequest {
  /** snippet source code (scratch facade vocabulary: files.*, git.*, log, pure TS). */
  code: string;
  /** Execution working directory (root of sandbox processes cwd, world-read). */
  cwd: string;
  /** Wall clock for the entire snippet (ms). Clamping is at the tool level; ports are only executed by value. */
  timeoutMs: number;
  trace: TraceContext;
}

export interface DynamicWorkflowSnippetEvalOptions {
  signal?: AbortSignal;
}

/**
 * The structured result of eval. The three forms are mutually exclusive:
 *   - failed to compile: `diagnostics` is not empty and nothing was executed;
 *   - Execution completed: `artifact` is the top-level return value of the script (`undefined` product means the field is absent);
 *   - Execution failure: `error` carries a stable error code (timeout/script error/cap rejection are all in this form).
 * logs are present in both latter forms (pre-failure narratives are equally valuable).
 */
export type DynamicWorkflowSnippetEvalResult =
  | { kind: "diagnostics"; diagnostics: DynamicWorkflowSnippetDiagnostic[] }
  | { kind: "completed"; artifact?: unknown; logs: string[]; logsTruncated: boolean }
  | {
      kind: "failed";
      error: { code: string; message: string };
      logs: string[];
      logsTruncated: boolean;
    };

export interface DynamicWorkflowSnippetPort {
  /** Compile once and execute synchronously to settlement (fully transient: no dwf_* lines, no background tasks). */
  evalSnippet(
    request: DynamicWorkflowSnippetEvalRequest,
    options?: DynamicWorkflowSnippetEvalOptions,
  ): Promise<DynamicWorkflowSnippetEvalResult>;
}
