import { z } from "zod";
import {
  appCreateSessionInputSchema,
  appForkSessionInputSchema,
  appProjectRefSchema,
  appInterruptSessionInputSchema,
  appListProjectsInputSchema,
  appListSessionsInputSchema,
  appListSessionsResultSchema,
  appOpenSessionInputSchema,
  appReadSessionInputSchema,
  appRenameSessionInputSchema,
  appSendToSessionInputSchema,
  appSetSessionArchivedInputSchema,
  appSetSessionPinnedInputSchema,
  appWaitSessionsInputSchema,
  createSessionResultSchema,
  forkSessionResultSchema,
  listProjectsResultSchema,
  mutationResultSchema,
  openSessionResultSchema,
  readSessionResultSchema,
  sendToSessionResultSchema,
  waitSessionsResultSchema,
} from "@pixcode/session-control/contracts";
import { contextCompositionSchema } from "#src/pixcode-protocol-v4/context-composition/contract.js";
import { EXTENSION_ERROR_CODES, type ExtensionError } from "#src/extension-host/errors.js";
import {
  extensionGrantSchema,
  type CapabilityGrant,
  type ExtensionProtocolName,
} from "#src/extension-host/grants.js";
import { extensionEnvSchema } from "#src/extension-host/env.js";
import { generationMetricsSchema } from "#src/extension-host/generation.js";
import { extensionModelListSchema } from "#src/extension-host/models.js";
import {
  notificationsShowInputSchema,
  notificationsShowResultSchema,
} from "#src/extension-host/notifications.js";
import { extensionLocalIdSchema } from "#src/extension-host/manifest.js";
import {
  extensionSettingsSchema,
  extensionSettingsUpdateSchema,
} from "#src/extension-host/settings.js";
import {
  sessionConversationEventSchema,
  sessionListEventSchema,
  sessionReadRowsInputSchema,
  sessionReadRowsResultSchema,
  sessionRowsEventSchema,
  sessionTargetInputSchema,
} from "#src/extension-host/sessions.js";
import {
  sessionInteractionsEventSchema,
  sessionResolveInteractionInputSchema,
  sessionResolveInteractionResultSchema,
  sessionSetPermissionModeInputSchema,
  sessionSetPermissionModeResultSchema,
} from "#src/extension-host/interactions.js";
import { scopeInputSchema } from "#src/extension-host/slots.js";
import {
  workbenchSessionSchema,
  workbenchStartDraftInputSchema,
} from "#src/extension-host/workbench.js";

// Capability table (docs/plugins/extension-host.md §7.2): the single definition of capabilities. Capabilities not in this table do not exist.
// Adding a capability touches only two places: add a row here and add a handler in Window Host's capability gateway.

export interface CapabilityDef {
  kind: "call" | "subscribe";
  /** Input schema; use `z.undefined()` when there is no input. */
  input: z.ZodType;
  /** Return value for `call`, or event payload for `subscribe`. */
  output: z.ZodType;
  /** One of the three backend surfaces in §3.5. */
  backend: "service" | "pump" | "renderer";
  /**
   * Required grant (§17.3). `none` requires no grant; other grants must be declared in manifest (else `not-declared`) and granted by user
   * (else `not-granted`). `write` implies `read`.
   */
  grant: CapabilityGrant;
  /** Stable projection protocol for the return value (§17.6). Mismatched manifest protocol version yields `incompatible`. */
  protocol?: ExtensionProtocolName;
  /**
   * Input requires `requestId` (idempotency key, §17.2). `ctx` types make it optional and the extension process generic wrapper fills
   * `randomUUID()` when omitted; handled via this flag rather than branching on capability name.
   */
  requestIdentity?: true;
}

const sessionIdSchema = z.string().min(1).max(200);

/** Keys are capability IDs `<namespace>.<name>`, e.g. `context.get`. */
export const EXTENSION_CAPABILITIES = {
  // Context composition (§9): returns `null` if session is absent from Renderer report, has no CLI, or runs legacy CLI.
  "context.get": {
    kind: "call",
    input: z.strictObject({ sessionId: sessionIdSchema }),
    output: contextCompositionSchema.nullable(),
    backend: "pump",
    grant: "none",
  },
  // Carries revision only; extension calls `context.get` on demand.
  "context.onDidChange": {
    kind: "subscribe",
    input: z.undefined(),
    output: z.strictObject({
      sessionId: sessionIdSchema,
      revision: z.number().int().nonnegative(),
    }),
    backend: "pump",
    grant: "none",
  },
  // Generation metrics (§10): counts main-turn requests only.
  "models.onDidGenerate": {
    kind: "subscribe",
    input: z.undefined(),
    output: generationMetricsSchema,
    backend: "pump",
    grant: "none",
  },
  // Configured models (§18.1 H9, calls existing service): same view as composer model selector, with hidden providers filtered out.
  "models.list": {
    kind: "call",
    input: z.undefined(),
    output: extensionModelListSchema,
    backend: "service",
    grant: "none",
  },
  "workbench.visibleSessions": {
    kind: "call",
    input: z.undefined(),
    output: z.array(workbenchSessionSchema),
    backend: "renderer",
    grant: "none",
  },
  // First event after subscribing is the full list.
  "workbench.onDidChange": {
    kind: "subscribe",
    input: z.undefined(),
    output: z.strictObject({ sessions: z.array(workbenchSessionSchema) }),
    backend: "renderer",
    grant: "none",
  },
  // Ask Renderer to open a pre-filled draft and wait for ack (§18.1 H2): follows the same new-task path as Marketplace "Try", without auto-sending.
  // Ack means a window took over; throws `host-unavailable` if no window exists.
  "workbench.startDraft": {
    kind: "call",
    input: workbenchStartDraftInputSchema,
    output: z.undefined(),
    backend: "renderer",
    grant: "none",
  },
  // App environment (§16.11): throws `host-unavailable` if Renderer has not reported yet.
  "env.get": {
    kind: "call",
    input: z.undefined(),
    output: extensionEnvSchema,
    backend: "renderer",
    grant: "none",
  },
  // First event after subscribing is current value (if Renderer already reported), then pushed only on changes.
  "env.onDidChange": {
    kind: "subscribe",
    input: z.undefined(),
    output: extensionEnvSchema,
    backend: "renderer",
    grant: "none",
  },
  // Plugin settings (§16.7): scoped to caller's own plugin (gateway injects pluginId). Effective user-layer values including secrets;
  // legacy CLIs without `plugins/readUserOptions` return non-secret values only.
  "settings.get": {
    kind: "call",
    input: z.undefined(),
    output: extensionSettingsSchema,
    backend: "service",
    grant: "none",
  },
  // Pushes current value once after saving or resetting this plugin's user-layer settings. No initial value on subscribe; call `settings.get` first.
  "settings.onDidChange": {
    kind: "subscribe",
    input: z.undefined(),
    output: extensionSettingsSchema,
    backend: "service",
    grant: "none",
  },
  // Four session facade reads (§17.3, calls existing service): inputs/outputs reuse `session-control` port schemas directly,
  // matching the model's session-control tools. Caller is a client-class caller (`AppControlService.bindClient`) with the same scope as model tools:
  // all sessions on the local Host are readable, and connected source sessions can be listed.
  "sessions.listProjects": {
    kind: "call",
    input: appListProjectsInputSchema,
    output: listProjectsResultSchema,
    backend: "service",
    grant: "sessions.read",
    protocol: "sessions",
  },
  "sessions.listSessions": {
    kind: "call",
    input: appListSessionsInputSchema,
    output: appListSessionsResultSchema,
    backend: "service",
    grant: "sessions.read",
    protocol: "sessions",
  },
  // Body for `view: "messages"` is `{ id, role, text }` (session projection v1).
  "sessions.readSession": {
    kind: "call",
    input: appReadSessionInputSchema,
    output: readSessionResultSchema,
    backend: "service",
    grant: "sessions.read",
    protocol: "sessions",
  },
  // Max 300s, cannot be cancelled over RPC, aborted only on generation change, disconnect, or grant revocation. At most 4 concurrent per plugin.
  "sessions.waitSessions": {
    kind: "call",
    input: appWaitSessionsInputSchema,
    output: waitSessionsResultSchema,
    backend: "service",
    grant: "sessions.read",
    protocol: "sessions",
  },
  // Session read connection (§17.5, P3b): full rows come from v4 `rows/range`, session target resolved via facade (same authorization as `readSession`).
  "sessions.readRows": {
    kind: "call",
    input: sessionReadRowsInputSchema,
    output: sessionReadRowsResultSchema,
    backend: "service",
    grant: "sessions.read",
    protocol: "rows",
  },
  // List pump: Window Host controller projection (shared with sidebar and mobile). First event is `snapshot`, followed by `delta`.
  "sessions.onDidChangeList": {
    kind: "subscribe",
    input: z.undefined(),
    output: sessionListEventSchema,
    backend: "pump",
    grant: "sessions.read",
    protocol: "sessions",
  },
  // Session mirror (shared across plugins per session): pushes only revision and phase.
  "sessions.onDidChangeConversation": {
    kind: "subscribe",
    input: sessionTargetInputSchema,
    output: sessionConversationEventSchema,
    backend: "pump",
    grant: "sessions.read",
    protocol: "sessions",
  },
  // Session mirror pushes full post-apply rows: `reset` first, then `rows`; `stale` when events are too large.
  "sessions.onDidChangeRows": {
    kind: "subscribe",
    input: sessionTargetInputSchema,
    output: sessionRowsEventSchema,
    backend: "pump",
    grant: "sessions.read",
    protocol: "rows",
  },
  // Answer approvals/prompts and switch permission mode (§17.12, P3e): only for sessions in plugin projects, grant `sessions.write`;
  // full access (`yolo` and "allow and switch to full access") also requires `sessions.fullAccess`, checked by backend from input.
  // Interactions are verbatim v4 `pendingInteraction` (keeping only `permission` / `userInput`), so they follow `protocols.rows`.
  "sessions.onDidChangeInteractions": {
    kind: "subscribe",
    input: sessionTargetInputSchema,
    output: sessionInteractionsEventSchema,
    backend: "pump",
    grant: "sessions.write",
    protocol: "rows",
  },
  "sessions.resolveInteraction": {
    kind: "call",
    input: sessionResolveInteractionInputSchema,
    output: sessionResolveInteractionResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "rows",
    requestIdentity: true,
  },
  "sessions.setPermissionMode": {
    kind: "call",
    input: sessionSetPermissionModeInputSchema,
    output: sessionSetPermissionModeResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "rows",
    requestIdentity: true,
  },
  // Eight session facade writes (§17.3, P3c): plugin calls as client-class caller, inputs/outputs reuse `session-control` port schemas directly.
  // Gateway injects origin `{kind:"extension", pluginId}`; write scope matches model tools (local Host only). Every call writes an audit row.
  // Placed in plugin project when `project` is omitted (§17.4, P3c-2): derived from port schema with `project` made optional;
  // model tools and facade port still require `project`, filled by backend before entering facade.
  "sessions.createSession": {
    kind: "call",
    input: appCreateSessionInputSchema.extend({
      project: appProjectRefSchema
        .optional()
        .describe(
          "A project from listProjects, replayed exactly as returned. Omit it to use the plugin's own project.",
        ),
    }),
    output: createSessionResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  "sessions.forkSession": {
    kind: "call",
    input: appForkSessionInputSchema,
    output: forkSessionResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  // Can carry `model` (§18.1 H10): open only to client-class callers; model tool surface does not have this field.
  "sessions.sendToSession": {
    kind: "call",
    input: appSendToSessionInputSchema,
    output: sendToSessionResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  "sessions.interruptSession": {
    kind: "call",
    input: appInterruptSessionInputSchema,
    output: mutationResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  "sessions.renameSession": {
    kind: "call",
    input: appRenameSessionInputSchema,
    output: mutationResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  // Open session in window (e.g. to take user to approve an interaction); no `requestId`.
  "sessions.openSession": {
    kind: "call",
    input: appOpenSessionInputSchema,
    output: openSessionResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
  },
  "sessions.setSessionArchived": {
    kind: "call",
    input: appSetSessionArchivedInputSchema,
    output: mutationResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  "sessions.setSessionPinned": {
    kind: "call",
    input: appSetSessionPinnedInputSchema,
    output: mutationResultSchema,
    backend: "service",
    grant: "sessions.write",
    protocol: "sessions",
    requestIdentity: true,
  },
  // Write this plugin's user-layer settings (§18.1 H1): gateway injects pluginId; keys and value types validated against plugin's `userConfig`.
  // On success, triggers `settings.onDidChange` via normal plugin management signals; this call does not wait for notification.
  "settings.update": {
    kind: "call",
    input: extensionSettingsUpdateSchema,
    output: z.undefined(),
    backend: "service",
    grant: "none",
  },
  // Ask host to show grant dialog (§18.1 H12, asks Renderer): asks only for grants declared in this plugin's manifest; skipped if already granted or none declared.
  // Returns effective grants for this plugin when request finishes; user cancellation is not an error.
  "grants.request": {
    kind: "call",
    input: z.undefined(),
    output: z.strictObject({ granted: z.array(extensionGrantSchema) }),
    backend: "renderer",
    grant: "none",
  },
  // System notification (§18.1 H8, Renderer -> preload -> Main): requires `notifications` grant. Not showing is not an error and returns reason;
  // gateway injects pluginId and host prepends plugin name to title.
  "notifications.show": {
    kind: "call",
    input: notificationsShowInputSchema,
    output: notificationsShowResultSchema,
    backend: "renderer",
    grant: "notifications",
  },
  // Ask Renderer to open an extension view and wait for ack (§8). `ctx` entrypoint is local `ctx.views.open`.
  "views.open": {
    kind: "call",
    input: z.strictObject({ viewId: extensionLocalIdSchema, scope: scopeInputSchema.optional() }),
    output: z.undefined(),
    backend: "renderer",
    grant: "none",
  },
} as const satisfies Record<string, CapabilityDef>;

/**
 * Capabilities wrapped locally: `ctx` entrypoints live in `ExtensionLocalContext` (validates in-process whether ID is declared),
 * not auto-generated from the capability table.
 */
export const LOCALLY_WRAPPED_CAPABILITIES = ["views.open"] as const;
export type LocallyWrappedCapabilityId = (typeof LOCALLY_WRAPPED_CAPABILITIES)[number];

export function isLocallyWrappedCapability(id: string): id is LocallyWrappedCapabilityId {
  return (LOCALLY_WRAPPED_CAPABILITIES as readonly string[]).includes(id);
}

export type ExtensionCapabilityTable = typeof EXTENSION_CAPABILITIES;
export type CapabilityId = keyof ExtensionCapabilityTable & string;
export type CapabilityInput<K extends CapabilityId> = z.input<ExtensionCapabilityTable[K]["input"]>;
export type CapabilityOutput<K extends CapabilityId> = z.output<
  ExtensionCapabilityTable[K]["output"]
>;

export function getCapabilityDef(id: string): CapabilityDef | undefined {
  return Object.hasOwn(EXTENSION_CAPABILITIES, id)
    ? (EXTENSION_CAPABILITIES as Record<string, CapabilityDef>)[id]
    : undefined;
}

export function listCapabilities(): Array<[string, CapabilityDef]> {
  return Object.entries(EXTENSION_CAPABILITIES as Record<string, CapabilityDef>);
}

// -- Wire formats for the two generic entrypoints on `extension-window` channel --

export const capabilityCallInputSchema = z.strictObject({
  pluginId: z.string().min(1),
  capabilityId: z.string().min(1),
  // Capabilities without input pass `undefined`; the key disappears over JSON RPC, so it is optional.
  input: z.unknown().optional(),
});
export type CapabilityCallInput = z.infer<typeof capabilityCallInputSchema>;

export const capabilitySubscribeInputSchema = capabilityCallInputSchema;
export type CapabilitySubscribeInput = CapabilityCallInput;

/**
 * Event envelope for `onDynamicSubscribe` (§17.3 "Subscription errors"): `event` is the capability event; `error` ends the subscription
 * (admission rejected, backend limit, grant revoked, etc.) with no further events.
 */
export const capabilitySubscriptionMessageSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("event"), event: z.unknown() }),
  z.strictObject({
    kind: z.literal("error"),
    code: z.enum(EXTENSION_ERROR_CODES),
    message: z.string(),
  }),
]);
export type CapabilitySubscriptionMessage = z.infer<typeof capabilitySubscriptionMessageSchema>;

// -- Type derivation for `ctx` capabilities: add a row to the table and `ctx` types update automatically --

export interface CapabilityDisposable {
  dispose(): void;
}

/** Error when subscription ends (§17.3 "Subscription errors"); this listener receives no more events afterward. */
export type CapabilitySubscriptionErrorListener = (error: ExtensionError) => void;

// Parameterized subscriptions (§17.3) generate `(input, listener, onError?) => Disposable`; parameterless ones generate `(listener, onError?) => Disposable`.
/** Actions with request identity: `requestId` is optional on `ctx` and filled by the extension process (§17.3 impl P3c-1). */
type CallInput<D extends CapabilityDef> = D["requestIdentity"] extends true
  ? Omit<z.input<D["input"]>, "requestId"> & { requestId?: string }
  : z.input<D["input"]>;

type CapabilityMember<D extends CapabilityDef> = D["kind"] extends "call"
  ? z.input<D["input"]> extends undefined
    ? () => Promise<z.output<D["output"]>>
    : (input: CallInput<D>) => Promise<z.output<D["output"]>>
  : z.input<D["input"]> extends undefined
    ? (
        listener: (event: z.output<D["output"]>) => void,
        onError?: CapabilitySubscriptionErrorListener,
      ) => CapabilityDisposable
    : (
        input: z.input<D["input"]>,
        listener: (event: z.output<D["output"]>) => void,
        onError?: CapabilitySubscriptionErrorListener,
      ) => CapabilityDisposable;

type NamespaceOf<K extends string> = K extends `${infer NS}.${string}` ? NS : never;
type MemberOf<K extends string, NS extends string> = K extends `${NS}.${infer Name}` ? Name : never;

/** Derives the capability portion of `ctx` from the table: `"context.get"` -> `ctx.context.get`. */
export type CapabilityContext<T extends Record<string, CapabilityDef>> = {
  readonly [NS in NamespaceOf<keyof T & string>]: {
    readonly [K in keyof T & string as MemberOf<K, NS>]: CapabilityMember<T[K]>;
  };
};

/**
 * Input type for capability K on `ctx` (type package §17.9): derived identically to `ctx` members, with optional `requestId` for request-identity actions.
 * Capabilities without input evaluate to `undefined`. Do not use `CapabilityInput`—that is the wire schema input where `requestId` is required.
 */
export type ExtensionCapabilityInput<K extends CapabilityId> = CallInput<
  ExtensionCapabilityTable[K]
>;
/** Return type for capability K on `ctx`: resolved Promise value for `call`, or listener event for `subscribe`. */
export type ExtensionCapabilityOutput<K extends CapabilityId> = z.output<
  ExtensionCapabilityTable[K]["output"]
>;
