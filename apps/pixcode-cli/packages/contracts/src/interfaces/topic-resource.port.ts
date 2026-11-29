import type { TraceContext } from "../tracing/tracer.js";

/** Only used for topic attachments that have been received by the current task. The identity is resolved by trusted input and cannot be specified by the model. */
export interface TopicResourcePort {
  /** Explicit sending capability for the same trusted Host channel; the default does not allow the CLI to find other robot credentials on its own. */
  reply?(
    request: import("@pixcode/shared").ChannelReplyRequest,
    context: { signal: AbortSignal; trace?: TraceContext },
  ): Promise<import("@pixcode/shared").ChannelReplyResult>;
  read(
    request: {
      taskId: string;
      inputId: string;
      authorizationId: string;
      messageId: string;
      resourceIndex: number;
    },
    context: { signal: AbortSignal; trace?: TraceContext },
  ): Promise<{ ref: string; fileName: string; mime: string; bytes: number }>;
}
