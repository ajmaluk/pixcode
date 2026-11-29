import { channelReplyResultSchema } from "@pixcode/shared";
import { randomUUID } from "node:crypto";
import type { TopicResourcePort } from "@pixcode/contracts";
import {
  pixcodeProtocolMethods,
  pixcodeTopicResourceReadResultSchema,
  pixcodeTopicResourceCancelResultSchema,
} from "@pixcode/shared";
import {
  protocolTraceFromTraceContext,
  type PixCodeProtocolAgentServerContext,
} from "./server-types.js";

const RESOURCE_TIMEOUT_MS = 120_000;

export function createProtocolTopicResourcePort(
  context: PixCodeProtocolAgentServerContext,
): TopicResourcePort {
  return {
    async reply(request, options) {
      options.signal.throwIfAborted();
      return context.requestClient(
        pixcodeProtocolMethods.channelReply,
        request,
        channelReplyResultSchema,
        {
          signal: options.signal,
          trace: options.trace ? protocolTraceFromTraceContext(options.trace) : undefined,
          timeoutMs: 60_000,
        },
      );
    },
    async read(request, options) {
      options.signal.throwIfAborted();
      const requestId = randomUUID();
      // Reason: Core trace contains extra fields such as sessionId. If sent as is, the Host will fail strict verification and disconnect the entire CLI.
      const trace = options.trace ? protocolTraceFromTraceContext(options.trace) : undefined;
      const cancel = async () => {
        try {
          await context.requestClient(
            pixcodeProtocolMethods.topicResourceCancel,
            { requestId, taskId: request.taskId },
            pixcodeTopicResourceCancelResultSchema,
            { timeoutMs: RESOURCE_TIMEOUT_MS, trace },
          );
        } catch {
          // Reason: requestClient will throw an error synchronously when disconnected, and cannot bubble up and terminate the CLI from the abort listener.
          // Cancellation is a best-effort notification; the original read request still retains the cancellation/disconnect error and will not be reconnected or re-executed.
        }
      };
      options.signal.addEventListener("abort", cancel, { once: true });
      try {
        const result = await context.requestClient(
          pixcodeProtocolMethods.topicResourceRead,
          { ...request, requestId },
          pixcodeTopicResourceReadResultSchema,
          { signal: options.signal, trace, timeoutMs: RESOURCE_TIMEOUT_MS },
        );
        options.signal.throwIfAborted();
        return result;
      } finally {
        options.signal.removeEventListener("abort", cancel);
      }
    },
  };
}
