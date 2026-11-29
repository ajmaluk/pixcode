import type { IDisposable } from "@pixcode/rpc";
import type { IPixCodeAgentService } from "@pixcode/services";
import type { ProcessResourceRuntimeSurface } from "@pixcode/shared";
import { HostResponseTypes } from "@pixcode/shared";

interface RegisterHostMcpTelemetryOptions {
  agentService: Pick<IPixCodeAgentService, "onDynamicMcpTelemetry">;
  postMessage(message: unknown): void;
  runtimeSurface: ProcessResourceRuntimeSurface;
}

export function registerHostMcpTelemetry(options: RegisterHostMcpTelemetryOptions): IDisposable {
  return options.agentService.onDynamicMcpTelemetry()((event) => {
    try {
      options.postMessage({
        type: HostResponseTypes.McpTelemetry,
        runtimeSurface: options.runtimeSurface,
        event,
      });
    } catch {
      // When main has exited or IPC is unavailable, only the current telemetry is lost and the MCP life cycle is not affected.
    }
  });
}
