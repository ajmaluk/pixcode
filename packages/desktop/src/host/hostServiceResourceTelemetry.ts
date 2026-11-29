import { HostResponseTypes } from "@pixcode/shared";
import { registerHostToolExecResourceTelemetry } from "./hostToolExecResourceTelemetry.js";
import { registerHostMcpResourceTelemetry } from "./hostMcpResourceTelemetry.js";
import type { IDisposable } from "@pixcode/rpc";
import { IPixCodeAgentService, type ServiceCollection } from "@pixcode/services";
import type { ProcessResourceRuntimeSurface } from "@pixcode/shared";
import { registerHostAgentResourceTelemetry } from "./hostAgentResourceTelemetry.js";
import { registerHostMcpTelemetry } from "./hostMcpTelemetry.js";

interface RegisterHostServiceResourceTelemetryOptions {
  services: Pick<ServiceCollection, "getOptional">;
  postMessage(message: unknown): void;
  runtimeSurface: ProcessResourceRuntimeSurface;
  /** Locally supported by default; all remote ends must be explicitly passed in according to the server-info capability declaration. */
  telemetrySupported?: boolean;
  remoteConversationTelemetrySupported?: boolean;
  /** The hashed running environment identity of the Host is only transparently transmitted to the main resource group and does not enter ARMS. */
  environmentKey?: string;
  onError?(error: unknown): void;
}

const NO_TELEMETRY: IDisposable = { dispose() {} };

function disposeAll(registrations: IDisposable[]): void {
  while (registrations.length > 0) {
    try {
      registrations.pop()?.dispose();
    } catch {
      // Failure to release a single subscription cannot block other subscriptions, otherwise the listener will remain when the connection is closed.
    }
  }
}

/**
 * A resource telemetry subscription for a service collection. Forward CLI self-collected resource samples and MCP process tree resource samples,
 * Bash slow command completion facts with MCP lifecycle telemetry.
 *
 * local host services are called once for each remote workspace connection, with `runtimeSurface` given by the caller:
 * The native CLI is local, and the CLI on the remote pixcode-server is remote. The hardware dimensions self-reported by the sample are overridden by main to override the global default value.
 * The subscription life is equal to the life of the collection. When the remote connection is released, the handle calls `dispose()` without leaving a listener.
 * When there are multiple dedicated connections on the same remote machine, there will be multiple subscriptions; main merges CLI/MCP by environment and instance
 * Recently read, Bash completion facts are deduplicated by main by completionToken to avoid repeated counting for multiple connections or multiple windows.
 *
 * Attachment (desktop renderer/mobile phone remote control) is not the entry point here: attachment only reuses ready collections.
 * These events are restricted to the trusted host relay in the Agent connection scope and do not enter the session message plane.
 */
export function registerHostServiceResourceTelemetry(
  options: RegisterHostServiceResourceTelemetryOptions,
): IDisposable {
  // The unknown event exception of the old server occurs in the peer's asynchronous read loop, and the following local try/catch cannot protect it;
  // Therefore, when capabilities are lacking, you must exit before obtaining services and sending any EventListen.
  if (
    options.telemetrySupported === false &&
    options.remoteConversationTelemetrySupported !== true
  ) {
    return NO_TELEMETRY;
  }
  const agentService = options.services.getOptional(IPixCodeAgentService);
  if (!agentService) {
    return NO_TELEMETRY;
  }
  const registrations: IDisposable[] = [];
  try {
    if (
      options.remoteConversationTelemetrySupported !== false &&
      typeof agentService.onDynamicRemoteConversationTelemetry === "function"
    ) {
      registrations.push(
        agentService.onDynamicRemoteConversationTelemetry()((event) => {
          try {
            options.postMessage({ type: HostResponseTypes.RemoteConversationTelemetry, event });
          } catch {
            /* Main exits without changing the final execution state. */
          }
        }),
      );
    }
    if (options.telemetrySupported !== false) {
      registrations.push(
        registerHostAgentResourceTelemetry({
          agentService,
          postMessage: options.postMessage,
          runtimeSurface: options.runtimeSurface,
          environmentKey: options.environmentKey,
        }),
      );
      registrations.push(
        registerHostMcpTelemetry({
          agentService,
          postMessage: options.postMessage,
          runtimeSurface: options.runtimeSurface,
        }),
      );
      registrations.push(
        registerHostMcpResourceTelemetry({
          agentService,
          postMessage: options.postMessage,
          runtimeSurface: options.runtimeSurface,
          environmentKey: options.environmentKey,
        }),
      );
      registrations.push(
        registerHostToolExecResourceTelemetry({
          agentService,
          postMessage: options.postMessage,
          runtimeSurface: options.runtimeSurface,
        }),
      );
    }
  } catch (error) {
    // Telemetry subscription failure cannot change the Host service initialization or remote connection results, nor can it leave half of the link.
    disposeAll(registrations);
    options.onError?.(error);
    return NO_TELEMETRY;
  }
  let disposed = false;
  return {
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      disposeAll(registrations);
    },
  };
}
