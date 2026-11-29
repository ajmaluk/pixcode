// ============================================================
// Subagent Port - child agent execution boundary
// ============================================================

import type { AgentBackgroundedOutput, AgentOutput } from "../tools/agent.js";
import type { InputPreemptionControl } from "../tools/contract.js";
import type { Model, ModelSelection } from "../model/index.js";
import type { ModelRequestDependencies } from "../model/invocation-context.js";
import type { SessionId, ToolCallId, TurnId } from "./shared.js";
import type { TraceContext } from "../tracing/tracer.js";

export interface SubagentRunRequest {
  sessionId: SessionId;
  turnId?: TurnId;
  parentToolCallId: ToolCallId | string;
  agentType: string;
  description: string;
  prompt: string;
  callerCanReadOutputFile?: boolean;
  workingDirectory: string;
  workspaceRoot: string;
  trace: TraceContext;
}

/** The subagent identity derived from an Agent call; `agentId`, `childSessionId` and the same-named fields in the `SubagentSpawned` payload are the same value. */
export interface SubagentIdentity {
  agentId: string;
  childSessionId: SessionId;
  /** The output file set by the runner for this run, `metadata.json`, is in the same directory; cold recovery is based on it, and is not calculated based on the current storage configuration. */
  outputFile: string;
}

export interface SubagentRunOptions {
  signal?: AbortSignal;
  /** The immutable Model inherited by the child without explicit model selection from the parent Agent Loop. */
  model?: Model;
  /** Core Server has the highest priority Selection for the foreground child; each child still creates its own Model. */
  modelOverride?: {
    selection: ModelSelection;
    requestDependencies?: ModelRequestDependencies;
    background: "deny" | "allow";
  };
  /**
   * When the child session is ready and `SubagentSpawned` is issued, the identity is reported synchronously. The calling time must be earlier than launch returns or throws an error.
   * Not called when the child session fails before it is ready. The Agent tool writes the identity structure into the tool part of the parent transcript accordingly;
   * For parts with this record, cold recovery SendMessage, startup reconciliation, cold loading, and subagent session queries all read it and do not parse model visible text.
   * The old part written before the upgrade does not have this record. Cold loading, subagent session query and startup reconciliation read the receipt text in the original way.
   */
  onChildSessionReady?: (identity: SubagentIdentity) => void;
  /**
   * Input preemption takeover point for caller tools. Only when it is passed and sent immediately, the run waiting in the foreground will be transferred to the background;
   * By default, the parent's abort will always cancel the child.
   */
  inputPreemption?: InputPreemptionControl;
}

export interface SubagentLaunchRequest extends SubagentRunRequest {
  /** When the switch is turned off, the model explicitly requests the background (run_in_background). */
  runInBackground?: boolean;
  /**
   * Agent always runs in the background (switch is turned on, 07-subagent.md "PixCode current implementation"): do not look at runInBackground and profile;
   * When the background is disabled during this execution, it will be run in the foreground and no error will be reported.
   */
  alwaysBackground?: boolean;
}

export type SubagentLaunchOptions = SubagentRunOptions;

export type SubagentStartRequest = SubagentRunRequest;

export type SubagentStartOptions = SubagentRunOptions;

export interface SubagentWaitOptions {
  signal?: AbortSignal;
}

export interface SubagentStopOptions {
  /** A capsule is only allowed to stop its own observed execution; the old identity becomes invalid after SendMessage is restored. */
  expectedExecutionId?: string;
  /**
   * Who is stopping: TaskStop passes "model", App Stop passes "user", and the system path (rewind, idle task ending) is not passed.
   * The killed notification of the background agent is written accordingly as "was stopped by PixCode" / "by user" / "was stopped".
   */
  initiator?: "user" | "model";
  signal?: AbortSignal;
}

export interface SubagentSendMessageRequest {
  sessionId: SessionId;
  turnId?: TurnId;
  parentToolCallId: ToolCallId | string;
  to: string;
  /** Optional: only used for UI preview, the first line of the message is used by default; only the message is delivered to the child. */
  summary?: string;
  message: string;
  workingDirectory: string;
  workspaceRoot: string;
  trace: TraceContext;
}

export type SubagentSendMessageOptions = SubagentRunOptions;

export type SubagentSendMessageDelivery = "queued" | "steered" | "resumed_background";

export interface SubagentSendMessageResult {
  status: "success" | "failed";
  messageId: string;
  delivery?: SubagentSendMessageDelivery;
  message?: string;
  error?: string;
  agentId?: string;
  taskId?: string;
  outputFile?: string;
}

export type SubagentTaskStatus =
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "killed"
  | "stopped"
  | "lost";

export interface SubagentTaskSnapshot {
  taskId: string;
  executionId?: string;
  agentId: string;
  agentType: string;
  description: string;
  status: SubagentTaskStatus;
  startedAt: Date;
  completedAt?: Date;
  childSessionId?: SessionId;
  parentToolCallId?: ToolCallId | string;
  pid?: number;
  error?: string;
  output?: AgentOutput;
  outputFile?: string;
  notified?: boolean;
}

export interface SubagentPort {
  /** Close access, cancel the execution and wait for actual execution and resource cleanup; the history will not be deleted. */
  close?(): Promise<void>;
  launch(request: SubagentLaunchRequest, options?: SubagentLaunchOptions): Promise<AgentOutput>;
  run(request: SubagentRunRequest, options?: SubagentRunOptions): Promise<AgentOutput>;
  start?(
    request: SubagentStartRequest,
    options?: SubagentStartOptions,
  ): Promise<AgentBackgroundedOutput>;
  backgroundTask?(taskId: string): Promise<SubagentTaskSnapshot | undefined>;
  getTask?(taskId: string): Promise<SubagentTaskSnapshot | undefined>;
  waitForTask?(
    taskId: string,
    options?: SubagentWaitOptions,
  ): Promise<SubagentTaskSnapshot | undefined>;
  stopTask?(
    taskId: string,
    options?: SubagentStopOptions,
  ): Promise<SubagentTaskSnapshot | undefined>;
  sendMessage?(
    request: SubagentSendMessageRequest,
    options?: SubagentSendMessageOptions,
  ): Promise<SubagentSendMessageResult>;
}
