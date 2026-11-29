import type { Logger } from "@pixcode/contracts";
import { startCliMemoryDiagnostics } from "@pixcode/adapters/memory-diagnostics";
import {
  createMemorySampleWriteGate,
  memoryUsageToSampleFields,
  pixcodeProtocolNotifications,
  type MemorySample,
  type PixCodeProtocolNotification,
} from "@pixcode/shared";
import {
  createPixCodeProcessResourceSampler,
  type PixCodeProcessResourceSampler,
} from "../process-resource-sampler.js";
import type { PixCodeProtocolAgentServer } from "./server.js";

export function startProtocolResourceSampler(
  server: PixCodeProtocolAgentServer,
  send: (message: PixCodeProtocolNotification) => void,
  logger: Logger,
): PixCodeProcessResourceSampler | undefined {
  try {
    // Local memory diagnostic log: reuse the same 60s beat,
    // Write a line after change/heartbeat gating to avoid flushing the disk at the same time as the message flow.
    const memoryDiagnosticsGate = createMemorySampleWriteGate();
    const sampler = createPixCodeProcessResourceSampler({
      onSample: (sample, memoryUsage) => {
        send({
          method: pixcodeProtocolNotifications.processResourceSample,
          params: sample,
        });
        // resident session TTL / water level convergence borrows the resource sampling beat (60s) as a back-up, and does not add a new timer;
        // The sampler has an exception for onSample, and a single rebalance failure will not affect telemetry reporting.
        server.rebalanceResidentSessions();
        try {
          // In the same beat, transient event time is first eliminated and then sampled. The eventRows in the log reflect the dwell amount after elimination.
          server.pruneSessionEventStores();
          server.pruneDetachedChildPublishers();
        } catch {
          // Failure to eliminate all resources will not affect resource reporting and diagnosis logs.
        }
        try {
          const memorySample: MemorySample = {
            role: "agent_node",
            ...memoryUsageToSampleFields(memoryUsage),
            counters: server.collectMemoryDiagnostics(),
          };
          const reason = memoryDiagnosticsGate.evaluate(memorySample, Date.now());
          if (reason) {
            const { role: _role, counters, ...memoryFields } = memorySample;
            logger.info("Process memory sample", {
              event: "pixcode_protocol.process.memory_sample",
              reason,
              ...memoryFields,
              counters,
            });
          }
        } catch {
          // If the diagnostic log fails, only the current sample will be lost, and resource reporting and rebalance will not be affected.
        }
      },
    });
    sampler.start();
    let diagnostics: { stop(): void } | undefined;
    try {
      diagnostics = startCliMemoryDiagnostics(() =>
        server.collectMemoryDiagnostics({ includeEventStats: false }),
      );
    } catch {
      // Unavailability of the inspector cannot affect protocol handshakes and existing resource sampling.
    }
    return {
      start: () => sampler.start(),
      stop: () => {
        diagnostics?.stop();
        sampler.stop();
      },
    };
  } catch {
    // Resource telemetry is best effort, and initialization failure cannot change the Agent startup results.
    return undefined;
  }
}
