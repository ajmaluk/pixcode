import {
  PIXCODE_AGENT_PROVIDER,
  sanitizeTelemetryEventDetail,
  type TelemetryEventPayload,
} from "@pixcode/shared";
import { ConversationTelemetryEngine } from "@pixcode/shared/conversation-telemetry";
import { buildPromptTelemetryExtraDetail } from "@pixcode/shared/conversation-telemetry/messageTelemetry";
import type { ConversationTelemetryInput } from "@pixcode/shared/pixcode-protocol-v4";

/** Only consumes the live facts of the execution service and does not rely on the life of the mobile attachment or desktop pane. */
export class RemoteConversationTelemetry {
  private readonly commands = new Set<string>();
  private readonly childSessions = new Set<string>();
  private readonly completed = new Map<string, { set: Set<string>; key: string }>();
  private rememberCompleted(set: Set<string>, key: string): void {
    const token = `${set === this.commands ? "command" : "child"}\0${key}`;
    this.completed.set(token, { set, key });
    // On-the-fly execution is not eliminated; only the most recent 2000 ended identities are retained, taking into account late events and long-term workspace memory.
    if (this.completed.size > 2000) {
      const oldest = this.completed.keys().next().value!;
      const item = this.completed.get(oldest)!;
      item.set.delete(item.key);
      this.completed.delete(oldest);
    }
  }
  private readonly engine: ConversationTelemetryEngine;
  private occurredAt = 0;

  constructor(options: {
    workspaceScopeKey: string;
    workspaceTelemetryDetail: {
      workspace_kind: "local" | "remote";
      remote_kind: "" | "ssh" | "wsl" | "docker" | "server";
    };
    report: (event: TelemetryEventPayload) => Promise<void>;
  }) {
    this.engine = new ConversationTelemetryEngine({
      workspaceScopeKey: `remote-execution\0${options.workspaceScopeKey}`,
      workspaceTelemetryDetail: options.workspaceTelemetryDetail,
      // The execution time comes from the same CLI clock, without mixing relay arrival delay or mobile phone clock.
      now: () => this.occurredAt,
      platform: { reportTelemetryEvent: async () => {}, reportArmsCustomEvent: async () => {} },
      reportEvent: async (event) => {
        if (event.elementName !== "message_completion" && event.elementName !== "agent_step")
          return;
        await options.report({
          ...event,
          eventExtraDetail: sanitizeTelemetryEventDetail(event.elementName, {
            ...event.eventExtraDetail,
            client_kind: "mobile",
          }),
        });
      },
    });
  }

  /** The fact that true is returned is exclusive to the execution side and can no longer be given to the renderer reporter. */
  acceptFact(fact: ConversationTelemetryInput): boolean {
    const key = `${fact.sessionId}\0${fact.sourceCommandId ?? ""}`;
    if (
      fact.kind === "turn.started" &&
      fact.inputOrigin === "mobile" &&
      fact.sourceCommandId &&
      !this.childSessions.has(fact.sessionId)
    ) {
      this.commands.add(key);
      // Only the authoritative start fact is seeded, reconnection/duplicate ACK will not repeatedly create or generate send_btn.
      if (fact.inputSource !== "background_task" && !fact.automationId && !fact.offPeakTaskId)
        this.engine.acceptPromptSeed(
          {
            sessionId: fact.sessionId,
            sourceCommandId: fact.sourceCommandId,
            sendTime: fact.occurredAt,
            memoryEnabled: fact.memoryEnabled,
            extraDetail: {
              ...buildPromptTelemetryExtraDetail({
                provider: PIXCODE_AGENT_PROVIDER,
                modelName: fact.modelName,
              }),
              ...(fact.modelProvider ? { model_provider: fact.modelProvider } : {}),
              client_kind: "mobile",
              message_source: "chat",
              task_trigger: "",
            },
          },
          { reportSendButton: false },
        );
    }
    const knownChildLifecycle =
      fact.kind === "subagent.lifecycle" && this.childSessions.has(fact.childSessionId);
    if (!this.commands.has(key) && !this.childSessions.has(fact.sessionId) && !knownChildLifecycle)
      return false;
    if (
      (fact.kind === "subagent.lifecycle" || fact.kind === "workflow.lifecycle") &&
      fact.childSessionId
    ) {
      this.childSessions.add(fact.childSessionId);
    }
    this.occurredAt = fact.occurredAt;
    this.engine.handleFact(fact);
    if (fact.kind === "turn.terminal" && this.commands.has(key))
      this.rememberCompleted(this.commands, key);
    if (fact.kind === "subagent.lifecycle" && fact.phase === "stopped")
      this.rememberCompleted(this.childSessions, fact.childSessionId);
    if (fact.kind === "turn.terminal" && this.childSessions.has(fact.sessionId))
      this.rememberCompleted(this.childSessions, fact.sessionId);
    return true;
  }

  flushReportsForTest(): Promise<void> {
    return this.engine.flushReportsForTest();
  }
  dispose(): void {
    this.engine.dispose();
    this.commands.clear();
    this.childSessions.clear();
    this.completed.clear();
  }
}
