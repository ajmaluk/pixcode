import { z } from "zod";
import {
  atMessageSchema,
  executionIdSchema,
  withRequestIdentity,
  cliScopeSchema,
  cliSessionRefSchema,
  identifierSchema,
  modelSchema,
  paginationShape,
  promptSchema,
  queryShape,
  requestIdSchema,
  titleSchema,
  withSessionTarget,
  workspacePathSchema,
  type AccessGrant,
  type AccessPort,
  type CliScope,
  type CliSessionRef,
  type CliTrustedContext,
  type DeadlinePort,
  type MutationResult,
  type ResolvedTarget,
} from "#session-control/contract/common";
import {
  type CliWaitSessionsInput,
  type OperationObservationPort,
  type WaitSessionsResult,
} from "#session-control/contract/observation";
import {
  type CreateSessionResult,
  type ForkSessionResult,
  type ListSessionsResult,
  type ReadSessionResult,
  type SendToSessionResult,
} from "#session-control/contract/results";

// Spec 0.14: remove workspace filter — the model must call ListSessions first to obtain a workspace ref,
// which was then used to filter ListSessions (discovery cycle). Standalone CLI is bound to a single workspace anyway.
export const cliListSessionsInputSchema = z.strictObject({ ...queryShape });
export const cliReadSessionInputSchema = withSessionTarget(cliSessionRefSchema, {
  view: z.enum(["summary", "messages"]),
  ...paginationShape,
});
// Spec 0.14: remove cwd — the only valid value is the bound workspace (checked by realpath on the implementation side; mismatch is forbidden).
// The tool already knows it; asking the model to repeat it only fails on symlinks or trailing slashes.
export const cliCreateSessionInputSchema = withRequestIdentity({
  prompt: promptSchema,
  model: modelSchema.optional(),
  requestId: requestIdSchema,
});
export const cliForkSessionInputSchema = withSessionTarget(cliSessionRefSchema, {
  atMessage: atMessageSchema,
  requestId: requestIdSchema,
});
export const cliSendToSessionInputSchema = withSessionTarget(cliSessionRefSchema, {
  prompt: promptSchema,
  requestId: requestIdSchema,
});
export const cliInterruptSessionInputSchema = withSessionTarget(cliSessionRefSchema, {
  expectedExecutionId: executionIdSchema,
  requestId: requestIdSchema,
});
export const cliRenameSessionInputSchema = withSessionTarget(cliSessionRefSchema, {
  title: titleSchema,
  requestId: requestIdSchema,
});
export type CliListSessionsInput = z.infer<typeof cliListSessionsInputSchema>;
export type CliCreateSessionInput = z.infer<typeof cliCreateSessionInputSchema>;
// Input received by ports has already been resolved by use cases to a full ref; see *InputSchema for tool-layer input.
export type CliReadSessionInput = ResolvedTarget<
  z.infer<typeof cliReadSessionInputSchema>,
  CliSessionRef
>;
export type CliForkSessionInput = ResolvedTarget<
  z.infer<typeof cliForkSessionInputSchema>,
  CliSessionRef
>;
export type CliSendToSessionInput = ResolvedTarget<
  z.infer<typeof cliSendToSessionInputSchema>,
  CliSessionRef
>;
export type CliInterruptSessionInput = ResolvedTarget<
  z.infer<typeof cliInterruptSessionInputSchema>,
  CliSessionRef
>;
export type CliRenameSessionInput = ResolvedTarget<
  z.infer<typeof cliRenameSessionInputSchema>,
  CliSessionRef
>;

export interface CliSessionQueryPort {
  /** Resolve a full ref in the local CLI session store by session ID; returns undefined if not found. Does not check owner. */
  resolveSession(ctx: CliTrustedContext, sessionId: string): Promise<CliSessionRef | undefined>;
  /** Absent workspace means reading all root sessions from the local session store (only occurs with readAnyLocalSession). */
  listSessions(
    ctx: CliTrustedContext,
    input: CliListSessionsInput,
    grant: AccessGrant<CliScope>,
  ): Promise<ListSessionsResult<CliSessionRef>>;
  readSession(
    ctx: CliTrustedContext,
    input: CliReadSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<ReadSessionResult<CliSessionRef>>;
}
export interface CliSessionExecutionPort {
  createSession(
    ctx: CliTrustedContext,
    input: CliCreateSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<CreateSessionResult<CliSessionRef>>;
  forkSession(
    ctx: CliTrustedContext,
    input: CliForkSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<ForkSessionResult<CliSessionRef>>;
  sendToSession(
    ctx: CliTrustedContext,
    input: CliSendToSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<SendToSessionResult<CliSessionRef>>;
  interruptSession(
    ctx: CliTrustedContext,
    input: CliInterruptSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<MutationResult>;
  renameSession(
    ctx: CliTrustedContext,
    input: CliRenameSessionInput,
    grant: AccessGrant<CliScope>,
  ): Promise<MutationResult>;
}
export interface CliSessionControlDependencies {
  access: AccessPort<CliSessionRef, CliScope>;
  sessions: CliSessionQueryPort;
  execution: CliSessionExecutionPort;
  observations: OperationObservationPort<CliSessionRef, CliScope>;
  deadlines: DeadlinePort;
}
/** Use-case entrypoint accepts tool-layer input: target session may be a full ref or just sessionId. */
export interface CliSessionControl {
  listSessions(
    ctx: CliTrustedContext,
    input: CliListSessionsInput,
  ): Promise<ListSessionsResult<CliSessionRef>>;
  readSession(
    ctx: CliTrustedContext,
    input: z.input<typeof cliReadSessionInputSchema>,
  ): Promise<ReadSessionResult<CliSessionRef>>;
  createSession(
    ctx: CliTrustedContext,
    input: CliCreateSessionInput,
  ): Promise<CreateSessionResult<CliSessionRef>>;
  forkSession(
    ctx: CliTrustedContext,
    input: z.input<typeof cliForkSessionInputSchema>,
  ): Promise<ForkSessionResult<CliSessionRef>>;
  sendToSession(
    ctx: CliTrustedContext,
    input: z.input<typeof cliSendToSessionInputSchema>,
  ): Promise<SendToSessionResult<CliSessionRef>>;
  waitSessions(
    ctx: CliTrustedContext,
    input: CliWaitSessionsInput,
  ): Promise<WaitSessionsResult<CliSessionRef>>;
  interruptSession(
    ctx: CliTrustedContext,
    input: z.input<typeof cliInterruptSessionInputSchema>,
  ): Promise<MutationResult>;
  renameSession(
    ctx: CliTrustedContext,
    input: z.input<typeof cliRenameSessionInputSchema>,
  ): Promise<MutationResult>;
}
