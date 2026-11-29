import type {
  PixCodeProtocolError,
  PixCodeProtocolMessage,
  PixCodeProtocolNotification,
  PixCodeProtocolRequest,
  PixCodeProtocolRequestId,
  PixCodeProtocolResponse,
} from "@pixcode/shared";
import {
  networkCaptureControlSchema,
  pixcodeProtocolMessageSchema,
  pixcodeProtocolMethods,
  pixcodeProtocolNotifications,
} from "@pixcode/shared";
import { V4_METHODS } from "@pixcode/shared/pixcode-protocol-v4";
import type { Logger } from "@pixcode/contracts";

type PixCodeProtocolOutgoingMessage =
  | PixCodeProtocolError
  | PixCodeProtocolNotification
  | PixCodeProtocolRequest
  | PixCodeProtocolResponse;

type PixCodeProtocolMessageHandler = (
  message: PixCodeProtocolMessage,
) => Promise<PixCodeProtocolOutgoingMessage | undefined>;

const PROTOCOL_EOF_DRAIN_MS = 100;
// The life cycle is serialized by the session owner itself. If it is queued after a long request, starting/stopping will not be visible in the query.
// The startup of different sessions will also be locked by the queue of the entire workspace.
const SESSION_LIFECYCLE_CONCURRENT_METHODS = new Set<string>([
  // V4's admission/resumption already has a session owner; full connection serialization will block the initialization of A from the stop and subscription of B.
  V4_METHODS.command,
  V4_METHODS.conversationSubscribe,
  V4_METHODS.commandsQuery,
  pixcodeProtocolMethods.sessionLifecycleGetState,
  pixcodeProtocolMethods.sessionLifecycleEnsureReady,
  pixcodeProtocolMethods.sessionLifecycleStop,
  pixcodeProtocolMethods.sessionLifecycleRestart,
]);
// Plug-in read requests are processed as soon as they are received, not after installation/update. The branch where describe writes the manifest comes with a storage lock;
// list/overview is a synchronous handler, which does not leave the event loop during execution. The seed only writes to disk when the content changes.
// Will not interleave with installation of read-modify across awaits.
const PLUGIN_READ_IMMEDIATE_METHODS = new Set<string>([
  pixcodeProtocolMethods.pluginsDescribe,
  pixcodeProtocolMethods.pluginsList,
  pixcodeProtocolMethods.pluginsOverview,
  // Read-only query for extension settings.get; queuing after installation will cause extension activation to wait for the entire installation.
  pixcodeProtocolMethods.pluginsReadUserOptions,
  // `@` Panel candidates are key-triggered and read-only; queuing will cause the candidates to lag behind the input.
  pixcodeProtocolMethods.pluginsMentionItems,
]);
// MCP App's requests are isolated by instance credentials and callId; if they wait for completion together with ordinary commands,
// uiCallTool will block its own cancel/close, and the real stdio link will be deadlocked.
const MCP_APP_CONCURRENT_METHODS = new Set<string>([
  pixcodeProtocolMethods.mcpReadResource,
  pixcodeProtocolMethods.mcpUiOpenInstance,
  pixcodeProtocolMethods.mcpUiCloseInstance,
  pixcodeProtocolMethods.mcpUiValidateInstance,
  pixcodeProtocolMethods.mcpUiCallTool,
  pixcodeProtocolMethods.mcpUiSampling,
  pixcodeProtocolMethods.mcpUiCancelSampling,
  pixcodeProtocolMethods.mcpUiCancelCall,
  pixcodeProtocolMethods.mcpUiReadResource,
  pixcodeProtocolMethods.mcpUiListResources,
  pixcodeProtocolMethods.mcpUiListResourceTemplates,
  pixcodeProtocolMethods.mcpUiSubscribeResource,
  pixcodeProtocolMethods.mcpUiUnsubscribeResource,
  pixcodeProtocolMethods.mcpUiRegisterAppTools,
  pixcodeProtocolMethods.mcpUiUnregisterAppTools,
  pixcodeProtocolMethods.mcpUiClaimAppToolCall,
  pixcodeProtocolMethods.mcpUiResolveAppToolCall,
]);

interface PixCodeProtocolNdjsonConnectionOptions {
  signal?: AbortSignal;
  clearPostResponseMessages?: () => void;
  handleMessage: PixCodeProtocolMessageHandler;
  input: NodeJS.ReadableStream;
  logger?: Logger;
  onTransportClosed?: (error: Error) => void;
  output: NodeJS.WritableStream;
  takePostResponseMessages?: (
    requestId: PixCodeProtocolRequestId,
  ) => readonly PixCodeProtocolOutgoingMessage[];
  takePostResponseBatch?: (requestId: PixCodeProtocolRequestId) => {
    readonly messages: readonly PixCodeProtocolOutgoingMessage[];
    commit(): boolean;
  } | null;
}

export class PixCodeProtocolNdjsonConnection {
  private buffer = "";
  private processing: Promise<void> = Promise.resolve();
  private readonly presentationReads = new Set<Promise<void>>();
  private lastQueuedMessageStarted: Promise<void> = Promise.resolve();
  private readonly closedPromise: Promise<void>;
  private resolveClosed!: () => void;
  private rejectClosed!: (error: Error) => void;
  private terminal = false;
  private transportCloseNotified = false;
  private draining = false;
  private drainTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: PixCodeProtocolNdjsonConnectionOptions) {
    this.closedPromise = new Promise((resolve, reject) => {
      this.resolveClosed = resolve;
      this.rejectClosed = reject;
    });
  }

  start(): void {
    this.options.input.on("data", this.onData);
    this.options.input.once("end", this.onClose);
    this.options.input.once("close", this.onClose);
    this.options.input.on("error", this.onError);
    this.options.output.on("error", this.onError);
    this.options.signal?.addEventListener("abort", this.onAbort, { once: true });
    if (this.options.signal?.aborted) this.onAbort();
  }

  waitForClose(): Promise<void> {
    return this.closedPromise;
  }

  send(message: PixCodeProtocolOutgoingMessage): void {
    if (this.terminal) return;
    // Observations can be discarded and cannot be unbounded or crowd out business protocol output when stdout is under back pressure.
    if (
      "method" in message &&
      message.method === pixcodeProtocolNotifications.processNetworkRequests &&
      ((this.options.output as NodeJS.WritableStream & { writableLength?: number })
        .writableLength ?? 0) >=
        256 * 1024
    )
      return;
    try {
      this.options.output.write(`${JSON.stringify(message)}\n`);
    } catch (error) {
      this.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private readonly onData = (chunk: Buffer | string): void => {
    if (this.terminal || this.draining) return;
    this.buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    let newlineIndex = this.buffer.indexOf("\n");
    while (newlineIndex >= 0) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.length > 0) {
        this.dispatchLine(line);
      }
      newlineIndex = this.buffer.indexOf("\n");
    }
  };

  private readonly onClose = (): void => {
    if (this.terminal || this.draining) return;
    const trailing = this.buffer.trim();
    if (trailing.length > 0) {
      this.dispatchLine(trailing);
      this.buffer = "";
    }
    this.draining = true;
    this.notifyTransportClosed(new Error("PixCode Protocol client connection closed"));
    // EOF preserves the short request half-closed response, but suspending the handler does not keep the process alive forever.
    this.drainTimer = setTimeout(() => this.finish(), PROTOCOL_EOF_DRAIN_MS);
    void Promise.all([this.processing, ...this.presentationReads]).then(
      () => this.finish(),
      (error: Error) => this.fail(error),
    );
  };

  private readonly onAbort = (): void => {
    this.notifyTransportClosed(new Error("PixCode Protocol runtime stopping"));
    this.finish();
  };

  private readonly onError = (error: Error): void => {
    this.notifyTransportClosed(error);
    this.fail(error);
  };

  private notifyTransportClosed(error: Error): void {
    if (this.transportCloseNotified) return;
    this.transportCloseNotified = true;
    this.options.onTransportClosed?.(error);
  }

  private finish(): void {
    if (this.terminal) return;
    this.terminal = true;
    this.detachInput();
    this.options.clearPostResponseMessages?.();
    this.resolveClosed();
  }

  private fail(error: Error): void {
    if (this.terminal) return;
    this.terminal = true;
    this.notifyTransportClosed(error);
    this.detachInput();
    this.options.clearPostResponseMessages?.();
    this.rejectClosed(error);
  }

  private detachInput(): void {
    if (this.drainTimer) clearTimeout(this.drainTimer);
    this.options.input.off("data", this.onData);
    this.options.input.off("end", this.onClose);
    this.options.input.off("close", this.onClose);
    this.options.signal?.removeEventListener("abort", this.onAbort);
    // The error listener persists until the end of the stream itself, absorbing late stream errors that have been queued into the event loop.
  }

  private dispatchLine(line: string): void {
    if (this.terminal) return;
    const message = this.decodeLine(line);
    if (!message) {
      return;
    }
    if (
      !("id" in message) &&
      "method" in message &&
      message.method === pixcodeProtocolMethods.processNetworkCapture
    ) {
      // Start and stop are process observation controls, which do not wait for the generated task being executed, nor enter the CommandInbox.
      if (networkCaptureControlSchema.safeParse(message.params).success) {
        void this.handleMessage(message).catch(() => {
          /* Failure to observe does not close the business connection */
        });
      }
      return;
    }
    if ("id" in message && ("result" in message || "error" in message)) {
      // The agent has synchronously registered the pending response before sending the reverse request.
      // If the response waits for "the last queued request to start", subsequent ordinary requests will push the waiting point to after the current long request.
      // Forming a deadlock of "current request, response, response, and subsequent requests".
      void this.handleMessage(message).catch((error: unknown) => {
        this.fail(error instanceof Error ? error : new Error(String(error)));
      });
      return;
    }
    if (
      "id" in message &&
      "method" in message &&
      (PLUGIN_READ_IMMEDIATE_METHODS.has(message.method) ||
        SESSION_LIFECYCLE_CONCURRENT_METHODS.has(message.method))
    ) {
      // Bugfix: Plug-in details and lists were queued in the serial queue, and opening details during installation A download was stuck on component loading.
      // The new right tab page (list/overview loaded for the first time in the new store) is stuck on the skeleton screen. Read requests do not depend on previous requests
      // Execution result, so it does not wait for lastQueuedMessageStarted: otherwise B will still have to wait until A completes when it is queued behind A.
      void this.handleMessage(message).catch((error: unknown) => {
        this.fail(error instanceof Error ? error : new Error(String(error)));
      });
      return;
    }
    if (this.shouldBypassProcessingQueue(message)) {
      // Stop/cancel control must wait for the ordinary request before it to actually enter the handler and establish an abort.
      // controller, and then skip the asynchronous execution of the request; delaying only one round of microtasks will make the control request a no-op in advance.
      void this.lastQueuedMessageStarted
        .then(() => this.handleMessage(message))
        .catch((error: unknown) => {
          this.fail(error instanceof Error ? error : new Error(String(error)));
        });
      return;
    }
    if (
      "id" in message &&
      "method" in message &&
      message.method === pixcodeProtocolMethods.workspaceReadPresentation
    ) {
      // Root cause: The plug-in in the command directory is found to occupy the ordinary queue, and subsequent Provider refreshes and historical subscriptions that depend on it are waiting together.
      // The read still waits for the received preorder configuration update to complete, but its completion no longer blocks subsequent requests; the Provider FIFO is unchanged.
      // The in-transit collection is only used for EOF emptying, and pending/late reads after termination are intercepted by the terminal check of handleMessage.
      const reading = this.processing.then(() => this.handleMessage(message));
      this.presentationReads.add(reading);
      void reading.then(
        () => this.presentationReads.delete(reading),
        (error: unknown) => {
          this.presentationReads.delete(reading);
          this.fail(error instanceof Error ? error : new Error(String(error)));
        },
      );
      return;
    }
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    this.lastQueuedMessageStarted = started;
    this.processing = this.processing
      .then(async () => {
        const handling = this.handleMessage(message);
        markStarted();
        await handling;
      })
      .catch((error: unknown) => {
        markStarted();
        this.fail(error instanceof Error ? error : new Error(String(error)));
      });
  }

  private decodeLine(line: string): PixCodeProtocolMessage | null {
    let decoded: unknown;
    try {
      decoded = JSON.parse(line);
    } catch (error) {
      this.options.logger?.warn("PixCode Protocol JSON parse failed", {
        error: error instanceof Error ? error.message : String(error),
        event: "pixcode_protocol.parse.failed",
        module: "bootstrap.pixcode_protocol",
        status: "failed",
      });
      this.sendError("parse-error", -32700, "Parse error");
      return null;
    }

    const parsed = pixcodeProtocolMessageSchema.safeParse(decoded);
    if (!parsed.success) {
      this.sendError("invalid-message", -32600, "Invalid PixCode Protocol message", {
        issues: parsed.error.issues,
      });
      return null;
    }

    return parsed.data;
  }

  private shouldBypassProcessingQueue(message: PixCodeProtocolMessage): boolean {
    // When the model task occupies the serial queue, stop/cancel requests must still enter the server.
    // Only then can the underlying AbortSignal be passed to the real model request. The control plane only bypasses the current execution, ordinary requests remain serial.
    return (
      "id" in message &&
      "method" in message &&
      (message.method === pixcodeProtocolMethods.sessionStop ||
        message.method === pixcodeProtocolMethods.workspaceCancelGenerateText ||
        MCP_APP_CONCURRENT_METHODS.has(message.method))
    );
  }

  private async handleMessage(message: PixCodeProtocolMessage): Promise<void> {
    if (this.terminal) return;
    const response = await this.options.handleMessage(message);
    if (response) {
      // Deterministic timing: first take the outbox of the current request at once, and then write the response continuously
      // with notification. Disable queueMicrotask/setTimeout or rely on underlying subcontracting order.
      const postResponseBatch =
        "id" in response && ("result" in response || "error" in response)
          ? (this.options.takePostResponseBatch?.(response.id) ?? {
              messages: this.options.takePostResponseMessages?.(response.id) ?? [],
              commit: () => true,
            })
          : { messages: [], commit: () => true };
      // The output EPIPE may occur while the subscribe handler is in transit. fail() cleared
      // The outbox at that time, but the late handler may still create a new request entry; here, take is released first,
      // No longer write response/initial during terminal to avoid reference leakage or continued writing of bad streams after close.
      if (this.terminal) return;
      this.send(response);
      for (const postResponseMessage of postResponseBatch.messages) {
        this.send(postResponseMessage);
      }
      // The old outbox has advanced the publisher water level when generating the logical frame. here with
      // Writable.write() is not synchronized and throws an error as the admission of "entering this connection-owned queue";
      // Subsequent asynchronous EPIPE will terminate the entire connection epoch, and the old subscription will not be reused in the new pipeline.
      if (!this.terminal) postResponseBatch.commit();
    }
  }

  private sendError(id: string, code: number, message: string, data?: unknown): void {
    this.send({
      error: {
        code,
        data,
        message,
      },
      id,
    });
  }
}
