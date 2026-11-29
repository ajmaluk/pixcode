import type { IDisposable } from "@pixcode/rpc";
import type { IPixCodeAgentService } from "@pixcode/services";
import type { ProcessResourceRuntimeSurface } from "@pixcode/shared";
import { HostResponseTypes } from "@pixcode/shared";

interface RegisterHostAgentResourceTelemetryOptions {
  agentService: Pick<IPixCodeAgentService, "onDynamicProcessResourceSample">;
  postMessage(message: unknown): void;
  runtimeSurface: ProcessResourceRuntimeSurface;
  environmentKey?: string;
}

/**
 * Host forwarding of CLI resource samples.
 *
 * Host only does transparent transmission: the lane of the sample has been set by services according to the process manager when parsing the protocol notification.
 * New fields such as heap / uptime / running machine memory / instanceToken are sent to main as they are.
 * Main determines role ownership and aggregation. Host does not do any statistics and does not hold windows.
 */
export function registerHostAgentResourceTelemetry(
  options: RegisterHostAgentResourceTelemetryOptions,
): IDisposable {
  return options.agentService.onDynamicProcessResourceSample()((sample) => {
    try {
      options.postMessage({
        type: HostResponseTypes.AgentResourceSample,
        runtimeSurface: options.runtimeSurface,
        ...(options.environmentKey === undefined ? {} : { environmentKey: options.environmentKey }),
        sample,
      });
    } catch {
      // When main has exited or IPC is unavailable, only the current sample will be lost, and it is prohibited to affect Agent service notification distribution.
    }
  });
}
