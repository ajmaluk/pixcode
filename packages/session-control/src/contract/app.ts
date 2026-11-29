import { z } from "zod";
import {
  atMessageSchema,
  executionIdSchema,
  withRequestIdentity,
  appProjectRefSchema,
  appScopeSchema,
  appSessionRefSchema,
  appWorkspaceRefSchema,
  identifierSchema,
  modelSchema,
  paginationShape,
  promptSchema,
  queryShape,
  requestIdSchema,
  titleSchema,
  withSessionTarget,
  type AccessGrant,
  type AccessPort,
  type AppScope,
  type AppSessionRef,
  type AppTrustedContext,
  type DeadlinePort,
  type MutationResult,
  type OpenSessionResult,
  type ResolvedTarget,
} from "#session-control/contract/common";
import {
  type AppWaitSessionsInput,
  type OperationObservationPort,
  type WaitSessionsResult,
} from "#session-control/contract/observation";
import {
  type CreateSessionResult,
  type ForkSessionResult,
  listSessionsResultSchema,
  sessionSummarySchema,
  type ReadSessionResult,
  type SendToSessionResult,
} from "#session-control/contract/results";

// Spec 0.14: remove host — it is the connected Source Server id, and no tool returns candidates;
// omitting it searches all connected sources, which is already the right behavior. If targeting is ever needed, receipts should group by source.
export const appListProjectsInputSchema = z.strictObject({
  query: z.string().max(4096).optional(),
});
// Spec 0.14: remove workspace filter — the model must call ListSessions first to get a workspace ref,
// which was then used to filter ListSessions (discovery cycle). project already has ListProjects as its discovery chain.
export const appListSessionsInputSchema = z.strictObject({
  project: appProjectRefSchema
    .optional()
    .describe("A project from ListProjects, replayed exactly as that result returned it."),
  archived: z.enum(["exclude", "include", "only"]).default("exclude"),
  ...queryShape,
});
// Search discovery scopes when filter criteria are omitted.
export type AppResolvedListSessionsInput = z.output<typeof appListSessionsInputSchema>;
export const appReadSessionInputSchema = withSessionTarget(appSessionRefSchema, {
  view: z.enum(["summary", "messages"]),
  ...paginationShape,
});
/** Permission mode selectable when a client caller creates a session (three tiers in host permission menu, §17.12). */
export const appClientSessionModeSchema = z.enum(["build", "guarded", "yolo"]);
export type AppClientSessionMode = z.infer<typeof appClientSessionModeSchema>;
export const appCreateSessionInputSchema = withRequestIdentity(
  {
    project: appProjectRefSchema.describe(
      "A project from ListProjects, replayed exactly as that result returned it.",
    ),
    prompt: promptSchema,
    model: modelSchema.optional(),
    requestId: requestIdSchema,
  },
  // mode is for clients only (extensions, docs/plugins/extension-host.md §17.12): enters port only, not tool surface; session callers passing it are rejected by App owner.
  { mode: appClientSessionModeSchema.optional() },
);
export const appForkSessionInputSchema = withSessionTarget(appSessionRefSchema, {
  atMessage: atMessageSchema,
  requestId: requestIdSchema,
});
// model is for client callers only (extensions, §18.1 H10): enters port only, not tool surface; session callers passing it are rejected by App owner.
export const appSendToSessionInputSchema = withSessionTarget(
  appSessionRefSchema,
  { prompt: promptSchema, requestId: requestIdSchema },
  { model: modelSchema.optional() },
);
export const appInterruptSessionInputSchema = withSessionTarget(appSessionRefSchema, {
  expectedExecutionId: executionIdSchema,
  requestId: requestIdSchema,
});
export const appRenameSessionInputSchema = withSessionTarget(appSessionRefSchema, {
  title: titleSchema,
  requestId: requestIdSchema,
});
// Spec 0.14: remove uiTarget — it is an Electron window id (window:<id>), and the model has no way to know valid values;
// omitting it opens in the window bound to the caller, which is already the right behavior. Routing by bound window belongs to trusted context.
export const appOpenSessionInputSchema = withSessionTarget(appSessionRefSchema, {});
export const appSetSessionArchivedInputSchema = withSessionTarget(appSessionRefSchema, {
  archived: z.boolean(),
  requestId: requestIdSchema,
});
export const appSetSessionPinnedInputSchema = withSessionTarget(appSessionRefSchema, {
  pinned: z.boolean(),
  requestId: requestIdSchema,
});
export const appSearchScopeSchema = z.strictObject({
  scopes: z.array(appScopeSchema),
  unavailableSources: z.array(
    z.strictObject({ sourceServerId: identifierSchema, reason: z.string() }),
  ),
});
export type AppSearchScope = z.infer<typeof appSearchScopeSchema>;
export const listProjectsResultSchema = z.strictObject({
  projects: z.array(z.strictObject({ project: appProjectRefSchema, title: z.string() })),
  searchScope: appSearchScopeSchema,
});
// App lists must explain the actual search scope; CLI continues using the original list schema.
export const appListSessionsResultSchema = listSessionsResultSchema.extend({
  sessions: z.array(sessionSummarySchema.extend({ session: appSessionRefSchema })),
  searchScope: appSearchScopeSchema,
});
export type AppListSessionsResult = z.infer<typeof appListSessionsResultSchema>;
export type AppListProjectsInput = z.infer<typeof appListProjectsInputSchema>;
export type AppListSessionsInput = z.input<typeof appListSessionsInputSchema>;
export type AppCreateSessionInput = z.infer<typeof appCreateSessionInputSchema>;
// Input received by ports has already been resolved by use cases to a full ref; see *InputSchema for tool-layer input.
type Resolved<S extends z.ZodType> = ResolvedTarget<z.infer<S>, AppSessionRef>;
export type AppReadSessionInput = Resolved<typeof appReadSessionInputSchema>;
export type AppForkSessionInput = Resolved<typeof appForkSessionInputSchema>;
export type AppSendToSessionInput = Resolved<typeof appSendToSessionInputSchema>;
export type AppInterruptSessionInput = Resolved<typeof appInterruptSessionInputSchema>;
export type AppRenameSessionInput = Resolved<typeof appRenameSessionInputSchema>;
export type AppOpenSessionInput = Resolved<typeof appOpenSessionInputSchema>;
export type AppSetSessionArchivedInput = Resolved<typeof appSetSessionArchivedInputSchema>;
export type AppSetSessionPinnedInput = Resolved<typeof appSetSessionPinnedInputSchema>;
export type ListProjectsResult = z.infer<typeof listProjectsResultSchema>;

export interface AppSessionQueryPort {
  /** Resolve product session by session ID only within the Host bound to the caller; does not search across sources, returns undefined if not found. */
  resolveSession(ctx: AppTrustedContext, sessionId: string): Promise<AppSessionRef | undefined>;
  listSessions(
    ctx: AppTrustedContext,
    input: AppResolvedListSessionsInput,
    grants: readonly AccessGrant<AppScope>[],
  ): Promise<AppListSessionsResult>;
  readSession(
    ctx: AppTrustedContext,
    input: AppReadSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<ReadSessionResult<AppSessionRef>>;
}
export interface AppSessionExecutionPort {
  createSession(
    ctx: AppTrustedContext,
    input: AppCreateSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<CreateSessionResult<AppSessionRef>>;
  forkSession(
    ctx: AppTrustedContext,
    input: AppForkSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<ForkSessionResult<AppSessionRef>>;
  sendToSession(
    ctx: AppTrustedContext,
    input: AppSendToSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<SendToSessionResult<AppSessionRef>>;
  interruptSession(
    ctx: AppTrustedContext,
    input: AppInterruptSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<MutationResult>;
  renameSession(
    ctx: AppTrustedContext,
    input: AppRenameSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<MutationResult>;
}
export interface AppProjectPort {
  listProjects(
    ctx: AppTrustedContext,
    input: AppListProjectsInput,
    grants: readonly AccessGrant<AppScope>[],
  ): Promise<ListProjectsResult>;
}
export interface AppOrganizationPort {
  setSessionArchived(
    ctx: AppTrustedContext,
    input: AppSetSessionArchivedInput,
    grant: AccessGrant<AppScope>,
  ): Promise<MutationResult>;
  setSessionPinned(
    ctx: AppTrustedContext,
    input: AppSetSessionPinnedInput,
    grant: AccessGrant<AppScope>,
  ): Promise<MutationResult>;
}
export interface UiNavigationPort {
  openSession(
    ctx: AppTrustedContext,
    input: AppOpenSessionInput,
    grant: AccessGrant<AppScope>,
  ): Promise<OpenSessionResult>;
}
export interface AppSessionControlDependencies {
  access: AccessPort<AppSessionRef, AppScope>;
  sessions: AppSessionQueryPort;
  execution: AppSessionExecutionPort;
  observations: OperationObservationPort<AppSessionRef, AppScope>;
  projects: AppProjectPort;
  organization: AppOrganizationPort;
  navigation?: UiNavigationPort;
  deadlines: DeadlinePort;
}
/** Use-case entrypoint accepts tool-layer input: target session may be a full ref or just sessionId. */
export interface AppSessionControl {
  listProjects(ctx: AppTrustedContext, input: AppListProjectsInput): Promise<ListProjectsResult>;
  listSessions(ctx: AppTrustedContext, input: AppListSessionsInput): Promise<AppListSessionsResult>;
  readSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appReadSessionInputSchema>,
  ): Promise<ReadSessionResult<AppSessionRef>>;
  createSession(
    ctx: AppTrustedContext,
    input: AppCreateSessionInput,
  ): Promise<CreateSessionResult<AppSessionRef>>;
  forkSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appForkSessionInputSchema>,
  ): Promise<ForkSessionResult<AppSessionRef>>;
  sendToSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appSendToSessionInputSchema>,
  ): Promise<SendToSessionResult<AppSessionRef>>;
  waitSessions(
    ctx: AppTrustedContext,
    input: AppWaitSessionsInput,
  ): Promise<WaitSessionsResult<AppSessionRef>>;
  interruptSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appInterruptSessionInputSchema>,
  ): Promise<MutationResult>;
  renameSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appRenameSessionInputSchema>,
  ): Promise<MutationResult>;
  openSession(
    ctx: AppTrustedContext,
    input: z.input<typeof appOpenSessionInputSchema>,
  ): Promise<OpenSessionResult>;
  setSessionArchived(
    ctx: AppTrustedContext,
    input: z.input<typeof appSetSessionArchivedInputSchema>,
  ): Promise<MutationResult>;
  setSessionPinned(
    ctx: AppTrustedContext,
    input: z.input<typeof appSetSessionPinnedInputSchema>,
  ): Promise<MutationResult>;
}
