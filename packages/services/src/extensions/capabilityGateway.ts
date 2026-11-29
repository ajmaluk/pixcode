import type { Event, IDisposable } from "@pixcode/rpc";
import {
  ExtensionError,
  capabilityCallInputSchema,
  capabilitySubscribeInputSchema,
  getCapabilityDef,
  grantsCover,
  isExtensionError,
  isProtocolCompatible,
  type CapabilityDef,
  type CapabilityId,
  type CapabilityInput,
  type CapabilityOutput,
  type CapabilitySubscriptionMessage,
  type ExtensionCapabilityTable,
  type ExtensionGrant,
  type ExtensionProtocols,
  type IExtensionWindowChannel,
} from "@pixcode/shared/extension-host";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type {
  CapabilityCallContext,
  CapabilitySubscription,
} from "#src/extensions/capabilityTypes.js";
import type { SessionsBackend } from "#src/extensions/sessionsBackend.js";
import type { SessionReads } from "#src/extensions/sessionReads.js";
import type { SessionControls } from "#src/extensions/sessionControls.js";
import type { ContextPump } from "#src/extensions/contextPump.js";
import type { ExtensionDraftRelay } from "#src/extensions/draftRelay.js";
import type { GrantRequestRelay } from "#src/extensions/grantRequestRelay.js";
import type { NotificationRelay } from "#src/extensions/notificationRelay.js";
import type { PluginProjects } from "#src/extensions/pluginProjects.js";
import type { EnvState } from "#src/extensions/envState.js";
import type { GenerationPump } from "#src/extensions/generationPump.js";
import type { ModelsBackend } from "#src/extensions/modelsBackend.js";
import type { SettingsBackend } from "#src/extensions/settingsBackend.js";
import type { ExtensionViewRelay } from "#src/extensions/viewRelay.js";
import type { WorkbenchState } from "#src/extensions/workbenchState.js";

// Capability gateway (docs/plugins/extension-host.md §3.5, §7.2, §17.1): The only entrance for a plug-in to access the App.
// After receiving the call/subscribe: look up the table → press input to verify → does the list declare the gear (not-declared) →
// Is the declared protocol version compatible (incompatible) → Is the user authorized (not-granted) → Audit → Dispatch.
// There are only two changes to add a new capability: add one row to the capability table in the protocol, and add one item to the processing function table here.

export type { CapabilityCallContext, CapabilitySubscription };

export type CapabilityHandler<K extends CapabilityId> =
  ExtensionCapabilityTable[K]["kind"] extends "call"
    ? (input: CapabilityInput<K>, call: CapabilityCallContext) => Promise<CapabilityOutput<K>>
    : (
        input: CapabilityInput<K>,
        call: CapabilityCallContext,
      ) => CapabilitySubscription<CapabilityOutput<K>>;

/** Processing function table: compilation fails if one less capability is written. */
export type CapabilityHandlerMap = { [K in CapabilityId]: CapabilityHandler<K> };

/**
 * The processing function is dispatched according to the three backends in §3.5: ① Adjust existing services (settings, sessions, models.list), ② Data pump (context, models),
 * ③ Please Renderer (workbench, env, views, drafts, grants.request, notifications.show).
 */
export interface CapabilityBackends {
  workbench: WorkbenchState;
  env: EnvState;
  context: ContextPump;
  generation: GenerationPump;
  models: ModelsBackend;
  views: ExtensionViewRelay;
  settings: SettingsBackend;
  sessions: SessionsBackend;
  /** Plug-in project (§17.4, P3c-2): Used when createSession does not include project. */
  pluginProjects: PluginProjects;
  /** Session read connections (§17.5, P3b): list pumps, session mirrors, and readRows. */
  reads: SessionReads;
  /** Sessions in plug-in projects: answer approval and questions, switch permission modes (§17.12, P3e). */
  controls: SessionControls;
  drafts: ExtensionDraftRelay;
  grantRequests: GrantRequestRelay;
  notifications: NotificationRelay;
}

export function createCapabilityHandlers(backends: CapabilityBackends) {
  return {
    "context.get": (input) => backends.context.get(input.sessionId),
    "context.onDidChange": () => backends.context.onDidChange,
    "models.onDidGenerate": () => backends.generation.onDidGenerate,
    "models.list": () => backends.models.list(),
    "workbench.visibleSessions": async () => backends.workbench.sessions(),
    // The first event after subscribing is the entire list (the same is true for resubscribing), and then it is only pushed when the list changes.
    "workbench.onDidChange": () => (listener) => {
      listener({ sessions: backends.workbench.sessions() });
      return backends.workbench.onDidChangeSessions((sessions) => listener({ sessions }));
    },
    // Please Renderer open a pre-filled draft and wait for the receipt (§18.1 H2); the plugin id is only used for log attribution.
    "workbench.startDraft": (input, call) => backends.drafts.requestStart(call.pluginId, input),
    // Language only in Renderer: no trusted value has been reported yet, handled as host-unavailable (same as views.open).
    "env.get": async () => {
      const env = backends.env.current();
      if (!env)
        throw new ExtensionError("host-unavailable", "no window has reported the app environment");
      return env;
    },
    // The first event after subscribing is the current value (reported as stale), after that it is only pushed if it changes.
    "env.onDidChange": () => (listener) => {
      const env = backends.env.current();
      if (env) listener(env);
      return backends.env.onDidChange(listener);
    },
    "views.open": (input, call) => backends.views.requestOpen(call.pluginId, input),
    // Only ask about the caller's own plug-in (§18.1 H12): the plug-in id comes from the gateway and is not included in the input parameters.
    "grants.request": (_input, call) => backends.grantRequests.request(call.pluginId),
    // The gateway has checked the notifications level; the plug-in id comes from the gateway (§18.1 H8).
    "notifications.show": (input, call) => backends.notifications.show(call.pluginId, input),
    // Only the caller's own plug-in is given: the plug-in id comes from the gateway and is not included in the input parameters (§16.7).
    "settings.get": (_input, call) => backends.settings.get(call.pluginId),
    "settings.onDidChange": (_input, call) => backends.settings.onDidChange(call.pluginId),
    // Four reads of the session facade (§17.3): The plug-in is called by the client class caller, which is the same AppControlService as the model tool.
    "sessions.listProjects": (input, call) =>
      backends.sessions.run(call, "sessions.listProjects", (ctx, control) =>
        control.listProjects(ctx, input),
      ),
    "sessions.listSessions": (input, call) =>
      backends.sessions.run(call, "sessions.listSessions", (ctx, control) =>
        control.listSessions(ctx, input),
      ),
    "sessions.readSession": (input, call) =>
      backends.sessions.run(call, "sessions.readSession", (ctx, control) =>
        control.readSession(ctx, input),
      ),
    "sessions.waitSessions": (input, call) =>
      backends.sessions.run(call, "sessions.waitSessions", (ctx, control) =>
        control.waitSessions(ctx, input),
      ),
    // Eight writes for the session facade (§17.3, P3c): Inject source {kind:"extension"} into the same backend, writing one audit line per call.
    // Without project, first find (or create) a plug-in project, and then enter the facade using the normal call with project (§17.4, P3c-2).
    // Put it in invoke: Failures in building the project are mapped according to error codes and written into the audit like other failures.
    // With mode (§17.12): It can only be built in the plug-in project (same scope as switching permission mode), and sessions.fullAccess is required for full access.
    "sessions.createSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.createSession",
        async (ctx, control) => {
          if (input.mode === "yolo") backends.controls.assertFullAccess(call.pluginId);
          if (input.mode && input.project) {
            const allowed = await backends.pluginProjects.projectIds(call.pluginId);
            if (!allowed.has(input.project.projectId))
              throw new ExtensionError(
                "forbidden",
                "a permission mode can only be chosen for sessions in the plugin's project",
              );
          }
          return control.createSession(ctx, {
            ...input,
            project: input.project ?? (await backends.pluginProjects.ensure(call.pluginId)),
          });
        },
        input,
      ),
    "sessions.forkSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.forkSession",
        (ctx, control) => control.forkSession(ctx, input),
        input,
      ),
    "sessions.sendToSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.sendToSession",
        (ctx, control) => control.sendToSession(ctx, input),
        input,
      ),
    "sessions.interruptSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.interruptSession",
        (ctx, control) => control.interruptSession(ctx, input),
        input,
      ),
    "sessions.renameSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.renameSession",
        (ctx, control) => control.renameSession(ctx, input),
        input,
      ),
    "sessions.openSession": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.openSession",
        (ctx, control) => control.openSession(ctx, input),
        input,
      ),
    "sessions.setSessionArchived": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.setSessionArchived",
        (ctx, control) => control.setSessionArchived(ctx, input),
        input,
      ),
    "sessions.setSessionPinned": (input, call) =>
      backends.sessions.run(
        call,
        "sessions.setSessionPinned",
        (ctx, control) => control.setSessionPinned(ctx, input),
        input,
      ),
    // Session read connection (§17.5): list comes from controller projection, body comes from per-session shared mirror, readRows go v4 rows/range.
    "sessions.readRows": (input, call) => backends.reads.readRows(call, input),
    "sessions.onDidChangeList": (_input, call) => backends.reads.onDidChangeList(call),
    "sessions.onDidChangeConversation": (input, call) =>
      backends.reads.onDidChangeConversation(call, input),
    "sessions.onDidChangeRows": (input, call) => backends.reads.onDidChangeRows(call, input),
    // Sessions in plug-in projects (§17.12): interaction and permission modes come from the same image; answering and switching interfaces use the same set of V4 commands.
    "sessions.onDidChangeInteractions": (input, call) =>
      backends.reads.onDidChangeInteractions(call, input),
    "sessions.resolveInteraction": (input, call) =>
      backends.controls.resolveInteraction(call, input),
    "sessions.setPermissionMode": (input, call) => backends.controls.setPermissionMode(call, input),
    // Only write the caller's own plug-in (§18.1 H1): the plug-in id also comes from the gateway.
    "settings.update": (input, call) => backends.settings.update(call.pluginId, input),
  } satisfies CapabilityHandlerMap;
}

/** The gateway checks two facts for authorization: manifest statement (static table) and user authorization (authorization record). */
export interface CapabilityGrantFacts {
  /** The file level and protocol version declared in the plug-in list; it is null when the plug-in is not in the static list or has no legal extension. */
  declared(
    pluginId: string,
  ): { grants: readonly ExtensionGrant[]; protocols: ExtensionProtocols } | null;
  /** Whether the user authorization covers this gear. */
  granted(pluginId: string, grant: ExtensionGrant): boolean;
  /** Manifest claims or user authorizations may have changed (static table reread, grant, revoke): the gateway reviews open subscriptions accordingly. */
  onDidChange: Event<void>;
}

/**
 * A gateway on a connection (generation extension process). gen comes from the connection itself, handles the function data, constructs fence, and is called in-flight by the old generation.
 * After the generation change, it will not be regarded as a call to the new generation.
 */
export function createCapabilityGateway(
  handlers: CapabilityHandlerMap,
  facts: CapabilityGrantFacts,
  logger: Pick<ServiceLogger, "debug">,
  gen: number,
): IExtensionWindowChannel {
  /** Does the list declare the gear level → Is the protocol version appropriate → Is the user authorized? Click it to review authorization changes while the subscription is open. */
  const assertGranted = (pluginId: string, capabilityId: string, def: CapabilityDef) => {
    if (def.grant === "none") return;
    const declared = facts.declared(pluginId);
    if (!declared || !grantsCover(declared.grants, def.grant)) {
      throw new ExtensionError(
        "not-declared",
        `${capabilityId} needs ${def.grant}; declare it in extension.grants`,
      );
    }
    if (def.protocol && !isProtocolCompatible(declared.protocols, def.protocol)) {
      throw new ExtensionError(
        "incompatible",
        `${capabilityId}: extension.protocols.${def.protocol} does not match this host`,
      );
    }
    if (!facts.granted(pluginId, def.grant)) {
      throw new ExtensionError("not-granted", `${capabilityId} needs ${def.grant}`);
    }
  };
  const admit = (raw: unknown, kind: "call" | "subscribe") => {
    const parsed = (
      kind === "call" ? capabilityCallInputSchema : capabilitySubscribeInputSchema
    ).safeParse(raw);
    if (!parsed.success) throw new ExtensionError("invalid-input", parsed.error.message);
    const { pluginId, capabilityId, input } = parsed.data;
    const def = getCapabilityDef(capabilityId);
    if (!def || def.kind !== kind) {
      throw new ExtensionError("not-declared", `unknown capability: ${capabilityId}`);
    }
    const checked = def.input.safeParse(input);
    if (!checked.success) {
      throw new ExtensionError("invalid-input", `${capabilityId}: ${checked.error.message}`);
    }
    assertGranted(pluginId, capabilityId, def);
    // When calling, press debug and record one line (without input parameters). The audit file for write actions is written by the session backend at the end of the call (§17.8).
    if (kind === "call") {
      logger.debug(undefined, `audit call ${capabilityId} plugin=${pluginId} gen=${gen}`);
    }
    const handler = (handlers as Record<string, unknown>)[capabilityId];
    if (typeof handler !== "function") {
      throw new ExtensionError("internal", `capability has no handler: ${capabilityId}`);
    }
    return {
      handler: handler as (input: unknown, call: CapabilityCallContext) => unknown,
      input: checked.data,
      pluginId,
      capabilityId,
      def,
    };
  };
  const toMessage = (error: unknown, capabilityId: string): CapabilitySubscriptionMessage => {
    if (isExtensionError(error)) return { kind: "error", code: error.code, message: error.message };
    // Original error text may have path: only given to extended fixed copy.
    return { kind: "error", code: "internal", message: `${capabilityId} failed` };
  };
  return {
    async call(raw) {
      const { handler, input, pluginId } = admit(raw, "call");
      return handler(input, { pluginId, gen });
    },
    // The event is an envelope (§17.3 "Subscription Error"): access denied, backend fail, and authorization revocation all end this subscription with an error.
    // Originally, the admission error was thrown directly, and only one line of log was logged in the RPC layer of the extension process, but the extension could not receive it.
    onDynamicSubscribe(raw) {
      return (listener) => {
        const label = (() => {
          const parsed = capabilitySubscribeInputSchema.safeParse(raw);
          return parsed.success
            ? `${parsed.data.capabilityId} plugin=${parsed.data.pluginId} gen=${gen}`
            : `invalid gen=${gen}`;
        })();
        let admitted: ReturnType<typeof admit>;
        try {
          admitted = admit(raw, "subscribe");
        } catch (error) {
          const message = toMessage(error, "subscription");
          logger.debug(
            undefined,
            `subscription rejected ${label} ${message.kind === "error" ? message.code : ""}`,
          );
          listener(message);
          return { dispose() {} };
        }
        const { handler, input, pluginId, capabilityId, def } = admitted;
        let closed = false;
        let inner: IDisposable | null = null;
        let grantWatch: IDisposable | null = null;
        const close = () => {
          closed = true;
          inner?.dispose();
          inner = null;
          grantWatch?.dispose();
          grantWatch = null;
        };
        const end = (error: unknown) => {
          if (closed) return;
          close();
          const message = toMessage(error, capabilityId);
          // The subscription only records the start and end (debug, §17.8), but not the event content.
          logger.debug(
            undefined,
            `subscription ended ${label} ${message.kind === "error" ? message.code : ""}`,
          );
          listener(message);
        };
        const subscribe = handler(input, { pluginId, gen }) as CapabilitySubscription<unknown>;
        try {
          const subscription = subscribe((event) => {
            if (!closed) listener({ kind: "event", event });
          }, end);
          // The backend may fail synchronously during registration (for example, the upper limit is exceeded): at this time, it will be released.
          if (closed) subscription.dispose();
          else inner = subscription;
        } catch (error) {
          end(error);
          return { dispose() {} };
        }
        if (!closed && def.grant !== "none") {
          grantWatch = facts.onDidChange(() => {
            try {
              assertGranted(pluginId, capabilityId, def);
            } catch (error) {
              end(error);
            }
          });
        }
        if (!closed) logger.debug(undefined, `subscription open ${label}`);
        return {
          dispose() {
            if (closed) return;
            close();
            logger.debug(undefined, `subscription close ${label}`);
          },
        };
      };
    },
  };
}
