import {
  providerProvisioningResultSchema,
  providerProvisioningTriggerSchema,
  type ProviderProvisioningResult,
  type ProviderProvisioningTrigger,
} from "@pixcode/shared";

export interface ProvisioningSyncEvent {
  kind: "completed" | "warning";
  environmentKey: string;
  trigger: ProviderProvisioningTrigger;
  status: ProviderProvisioningResult["status"];
  durationMs: number;
}

/** Only the structured results of Main's complete placement will be recognized, duplicate events will be retained, and free text errors will not be copied. */
export function parseProvisioningSyncEvents(text: string): ProvisioningSyncEvent[] {
  const events: ProvisioningSyncEvent[] = [];
  for (const line of text.split("\n").slice(0, -1)) {
    const match = line.match(
      /^\[[^\]]+\] \[(\w+)\] \[pid:\d+\] \[main\] \[provider-provisioning\] Environment sync (completed|did not apply) (.+)$/u,
    );
    if (!match) continue;
    const context: Record<string, unknown> = JSON.parse(match[3]!);
    if (
      !context ||
      typeof context !== "object" ||
      typeof context.environmentKey !== "string" ||
      !context.environmentKey ||
      typeof context.durationMs !== "number" ||
      !Number.isFinite(context.durationMs) ||
      context.durationMs < 0
    ) {
      throw new Error("Provisioning Main log is missing a valid context");
    }
    const status = providerProvisioningResultSchema.shape.status.parse(context.status);
    const trigger = providerProvisioningTriggerSchema.parse(context.trigger);
    const kind = match[2] === "completed" ? "completed" : "warning";
    const applied = status === "applied" || status === "already-applied";
    if ((kind === "completed") !== applied || match[1] !== (applied ? "info" : "warn")) {
      throw new Error("Provisioning Main log level, event, and status are inconsistent");
    }
    events.push({
      kind,
      environmentKey: context.environmentKey,
      trigger,
      status,
      durationMs: context.durationMs,
    });
  }
  return events;
}
