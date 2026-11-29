import {
  ExtensionError,
  getCapabilityDef,
  isExtensionError,
  type ExtensionAuditEntry,
  type ExtensionErrorCode,
  type ExtensionGrant,
} from "@pixcode/shared/extension-host";
import {
  SessionControlError,
  type AppSessionControl,
  type AppTrustedContext,
  type SessionControlErrorCode,
} from "@pixcode/session-control/contracts";
import type {
  AppControlClientBinding,
  AppControlServiceHandle,
} from "#src/app-control/contract.js";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import { buildSessionWriteAudit } from "#src/extensions/sessionsAudit.js";

// Session-capable backend (docs/plugins/extension-host.md §17.2, §17.3, ① Calling existing services): Extend the client class caller
// Call the session-control facade, which is the same AppControlService as the model's session control tool. The business layer only knows about "trusted non-session
// Client" does not know the plug-in; the plug-in id only appears in clientId and connectionId for attribution (§7.3).
//
//   Gateway (checked table, verified, checked statement and authorization)──► run(call, capabilityId, invoke)
//       ├─ bindClient({ clientId: extension:<pluginId>, connectionId: extension-host:<gen>:<pluginId> })
//       │ assertCurrent: The generation has not changed, has not been released, and the authorization is still there
//       ├─ invoke(ctx, control) ──► AppSessionControl (authorization, owner call, output verification)
//       └─ The error is mapped to ExtensionError by name; check generation and authorization again at the end
//
// In-flight calls are registered according to the plug-in: all are suspended when upgrading or disconnecting (the wait is up to 300 seconds, and cannot be canceled across RPC); the plug-in is suspended when the authorization is revoked.

/** Maximum number of waitSessions in transit per plugin simultaneously (§17.2). */
export const MAX_WAITS_PER_PLUGIN = 4;

const WAIT_CAPABILITY = "sessions.waitSessions";

/** session-control error codes are mapped by name (§17.3); those that do not correspond to extended error codes are internal. */
const SESSION_CONTROL_ERROR_CODES: Partial<Record<SessionControlErrorCode, ExtensionErrorCode>> = {
  invalid_input: "invalid-input",
  forbidden: "forbidden",
  unavailable: "unavailable",
  conflict: "conflict",
  cancelled: "cancelled",
};

export interface SessionsBackendCall {
  pluginId: string;
  /** The extended process generation reached by the call. */
  gen: number;
}

export interface SessionsBackendDeps {
  /** The session control facade handed over by createLocalServices; when there is no session capability, it reports unavailable. */
  appControl: AppControlServiceHandle | undefined;
  /** The extended process generation for the current connection; null if there is no connection. */
  currentGen(): number | null;
  /** Whether the user authorization still covers this level (judgment by the owner of the authorization record). */
  covers(pluginId: string, grant: ExtensionGrant): boolean;
  /** Auditing of write actions (§17.8): Write one line at the end of each call; do not write if there is none. */
  audit?: { append(entry: Omit<ExtensionAuditEntry, "v" | "ts">): Promise<void> };
  logger: Pick<ServiceLogger, "warn">;
}

/** Supplementary fields for audit lines (§17.12): filled in by the call during execution, and written into the audit line for this call at the end. Contains no content. */
export interface SessionAuditDetails {
  interactionKind?: "permission" | "userInput";
  choice?: string;
  mode?: string;
}

export interface SessionsBackend {
  /**
   * Call the facade as the client of the plug-in. capabilityId determines the required gear and whether it is included in the wait limit.
   * The binding of the write action takes the source {kind: "extension", pluginId} (§17.8). At the end, press input and write an audit line with the result.
   */
  run<T>(
    call: SessionsBackendCall,
    capabilityId: string,
    invoke: (ctx: AppTrustedContext, control: AppSessionControl) => Promise<T>,
    input?: unknown,
    details?: SessionAuditDetails,
  ): Promise<T>;
  /** Authorization revocation or narrowing: abort the call of the plug-in in progress (the end time is not-granted). */
  abortPlugin(pluginId: string): void;
  /** Replacement or disconnection: terminate all in-transit calls. */
  abortAll(): void;
}

interface InFlight {
  controller: AbortController;
  wait: boolean;
}

export function createSessionsBackend(deps: SessionsBackendDeps): SessionsBackend {
  const inFlight = new Map<string, Set<InFlight>>();

  const register = (pluginId: string, entry: InFlight) => {
    let entries = inFlight.get(pluginId);
    if (!entries) inFlight.set(pluginId, (entries = new Set()));
    entries.add(entry);
    return () => {
      entries.delete(entry);
      if (entries.size === 0 && inFlight.get(pluginId) === entries) inFlight.delete(pluginId);
    };
  };

  const toExtensionError = (error: unknown, capabilityId: string): ExtensionError => {
    if (error instanceof ExtensionError) return error;
    if (isExtensionError(error)) return new ExtensionError(error.code, error.message);
    if (error instanceof SessionControlError) {
      const code = SESSION_CONTROL_ERROR_CODES[error.code];
      // The error text of session-control is fixed text, does not include path and text, and can be handed over to the extension.
      if (code) return new ExtensionError(code, error.message);
      deps.logger.warn(undefined, `${capabilityId} failed with session-control ${error.code}`);
      return new ExtensionError("internal", `${capabilityId} failed`);
    }
    // The original error text may contain a path or remote address: the log only records the type, not the text.
    deps.logger.warn(
      undefined,
      `${capabilityId} failed (${error instanceof Error ? error.name : typeof error})`,
    );
    return new ExtensionError("internal", `${capabilityId} failed`);
  };

  return {
    async run(call, capabilityId, invoke, input, details) {
      const def = getCapabilityDef(capabilityId);
      const grant = def?.grant;
      if (!grant || grant === "none")
        throw new ExtensionError("internal", `${capabilityId} is not a session capability`);
      const handle = deps.appControl;
      if (!handle) throw new ExtensionError("unavailable", "session control is unavailable");
      const { pluginId, gen } = call;
      const wait = capabilityId === WAIT_CAPABILITY;
      const write = grant === "sessions.write";
      if (wait) {
        const waits = [...(inFlight.get(pluginId) ?? [])].filter((entry) => entry.wait).length;
        if (waits >= MAX_WAITS_PER_PLUGIN)
          throw new ExtensionError(
            "limit-exceeded",
            `at most ${MAX_WAITS_PER_PLUGIN} waitSessions calls may be in flight per plugin`,
          );
      }
      // This function shall prevail at the end: if the generation is changed or authorization is revoked during the calling process, the results will no longer be handed over to the extension.
      const assertAllowed = () => {
        if (deps.currentGen() !== gen)
          throw new ExtensionError("cancelled", "the extension host generation changed");
        if (!deps.covers(pluginId, grant))
          throw new ExtensionError("not-granted", `${grant} is not granted`);
      };
      const entry: InFlight = { controller: new AbortController(), wait };
      const unregister = register(pluginId, entry);
      const binding: AppControlClientBinding = {
        kind: "client",
        // It is unchanged across generations and is part of the idempotent key; connectionId is different for each generation and is a fence.
        clientId: `extension:${pluginId}`,
        connectionId: `extension-host:${gen}:${pluginId}`,
        sourceServerId: handle.sourceServerId,
        // The source is only injected from here (the gateway side); the extension source sent by the rendering process and the mobile phone is rejected by the connection scope.
        ...(write ? { inputSource: { kind: "extension" as const, pluginId } } : {}),
        signal: entry.controller.signal,
        assertCurrent: assertAllowed,
      };
      const startedAt = Date.now();
      const audit = (outcome: { result?: unknown; errorCode?: string }) => {
        if (!write || !deps.audit) return;
        void deps.audit.append(
          buildSessionWriteAudit({
            pluginId,
            gen,
            capability: capabilityId,
            sourceServerId: handle.sourceServerId,
            input,
            ...outcome,
            ...(details ? { details } : {}),
            durationMs: Date.now() - startedAt,
          }),
        );
      };
      try {
        assertAllowed();
        const ctx = await handle.service.bindClient(binding);
        const result = await invoke(ctx, handle.service.control);
        assertAllowed();
        audit({ result });
        return result;
      } catch (error) {
        let failure: ExtensionError;
        try {
          // Failures caused by generation replacement or authorization revocation are reported according to the current status (cancelled / not-granted), and the underlying cancellation reason is not reported.
          assertAllowed();
          failure = toExtensionError(error, capabilityId);
        } catch (current) {
          failure = toExtensionError(current, capabilityId);
        }
        audit({ errorCode: failure.code });
        throw failure;
      } finally {
        unregister();
      }
    },
    abortPlugin(pluginId) {
      for (const entry of inFlight.get(pluginId) ?? []) entry.controller.abort();
    },
    abortAll() {
      for (const entries of inFlight.values()) {
        for (const entry of entries) entry.controller.abort();
      }
    },
  };
}
