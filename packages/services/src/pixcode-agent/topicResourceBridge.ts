import {
  pixcodeTopicResourceReadParamsSchema,
  pixcodeTopicResourceReadResultSchema,
  type PixCodeTopicResourceReadParams,
  type PixCodeTopicResourceReadResult,
  type PixCodePromptAttachment,
  type PixCodeProtocolTrace,
} from "@pixcode/shared";

const RESOURCE_TIMEOUT_MS = 120_000;
export interface TopicResourceBridgeDependencies {
  validate(
    request: PixCodeTopicResourceReadParams,
    signal: AbortSignal,
    trace?: PixCodeProtocolTrace,
  ): Promise<void>;
  read(
    request: PixCodeTopicResourceReadParams,
    signal: AbortSignal,
    trace?: PixCodeProtocolTrace,
  ): Promise<PixCodePromptAttachment>;
  upload(
    request: PixCodeTopicResourceReadParams,
    attachment: PixCodePromptAttachment,
    signal: AbortSignal,
    trace?: PixCodeProtocolTrace,
  ): Promise<PixCodeTopicResourceReadResult>;
}

/** Each actual CLI connection has its own cancellation field and cannot cancel reads from another workspace or another task. */
export function createTopicResourceBridge(
  dependencies: TopicResourceBridgeDependencies | (() => TopicResourceBridgeDependencies),
) {
  const pending = new Map<string, { taskId: string; controller: AbortController }>();
  let disposed = false;
  return {
    async read(
      value: unknown,
      trace?: PixCodeProtocolTrace,
    ): Promise<PixCodeTopicResourceReadResult> {
      const request = pixcodeTopicResourceReadParamsSchema.parse(value);
      if (disposed) throw new Error("Topic resource connection is closed");
      if (pending.has(request.requestId))
        throw new Error("Topic resource request is already active");
      const controller = new AbortController();
      pending.set(request.requestId, { taskId: request.taskId, controller });
      const timer = setTimeout(
        () => controller.abort(new Error("Topic resource request timed out")),
        RESOURCE_TIMEOUT_MS,
      );
      try {
        // The route of this request is fixed. During the asynchronous download, it cannot be redirected to other logical sessions by subsequent workspace access.
        const deps = typeof dependencies === "function" ? dependencies() : dependencies;
        const attachment = await deps.read(request, controller.signal, trace);
        controller.signal.throwIfAborted();
        const result = await deps.upload(request, attachment, controller.signal, trace);
        controller.signal.throwIfAborted();
        // Groups may be deactivated during chunked transfers; authorization is checked before returning references and file paths for expired requests are not exposed.
        await deps.validate(request, controller.signal, trace);
        // Authorization checks also include asynchronous IO, and requests canceled during the check can no longer return attachment references.
        controller.signal.throwIfAborted();
        return pixcodeTopicResourceReadResultSchema.parse(result);
      } finally {
        clearTimeout(timer);
        pending.delete(request.requestId);
      }
    },
    cancel(request: { requestId: string; taskId: string }): boolean {
      const operation = pending.get(request.requestId);
      if (!operation || operation.taskId !== request.taskId) return false;
      operation.controller.abort(new Error("Topic resource request cancelled"));
      return true;
    },
    dispose() {
      disposed = true;
      for (const operation of pending.values())
        operation.controller.abort(new Error("Topic resource connection closed"));
      pending.clear();
    },
  };
}
