import {
  pixcodeProtocolMethods,
  sessionLifecycleParamsSchema,
  sessionLifecycleActivationParamsSchema,
  pixcodeRuntimeCapabilitiesSchema,
  type PixCodeWorkspaceRef,
  sessionLifecycleSnapshotSchema,
  sessionLifecycleResultSchema,
} from "@pixcode/shared";
import { PixCodeStorageStartupGate } from "#src/pixcode-agent/pixcodeStorageStartupGate.js";
import { Emitter } from "@pixcode/rpc";
import { pixcodePluginStartupDegradedSchema, pixcodeProtocolNotifications } from "@pixcode/shared";
import type { IDisposable } from "@pixcode/rpc";
import type {
  PixCodeProtocolMethod,
  PixCodeProtocolNotification,
  PixCodeProtocolRequest,
  PixCodeProtocolRequestId,
  PixCodeProtocolTrace,
} from "@pixcode/shared";
import type { V4Method } from "@pixcode/shared/pixcode-protocol-v4";
import type { z } from "zod";
import type { PixCodeProtocolTransport } from "./pixcodeProtocolTransport.js";

/** Method names that can be sent by the client: old pixcodeProtocolMethods + v4/* (coexisting from M3 onwards, M5 wave 2 converges to v4). */
export type PixCodeProtocolClientMethod = PixCodeProtocolMethod | V4Method;

interface PixCodeProtocolClientOptions {
  requireStorageStartup?: boolean;
  requestTimeoutMs?: number;
}

export interface PixCodeProtocolRequestTimeoutEvent {
  method: PixCodeProtocolClientMethod;
  requestId: PixCodeProtocolRequestId;
  timeoutMs: number;
}

interface PendingRequest<T> {
  method: string;
  observation: boolean;
  timeout: ReturnType<typeof setTimeout>;
  resumeTimeout: () => void;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
  /** When dispose batch rejects, hang no-op catch here to prevent "cancellation or unhandled" (see rejectAll). */
  promise?: Promise<T>;
  resultSchema?: z.ZodType<T>;
  cleanupAbort?: () => void;
}

interface PixCodeProtocolClientRequestOptions {
  /** If a single session operation times out, the entire workspace cannot be recycled without authorization; the backend still holds operations and can be queried separately. */
  invalidateConnectionOnTimeout?: boolean;
  /** Observations must not participate in runtime health determination or business idle renewal; business request semantics are maintained by default. */
  lifecycle?: "operation" | "observation";
  signal?: AbortSignal;
  trace?: PixCodeProtocolTrace;
  timeoutMs?: number;
}

export const DEFAULT_PIXCODE_PROTOCOL_REQUEST_TIMEOUT_MS = 3 * 60_000;

class PixCodeProtocolClientError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = "PixCodeProtocolClientError";
  }
}

export class PixCodeProtocolRequestTimeoutError extends Error {
  constructor(
    readonly method: PixCodeProtocolClientMethod,
    readonly requestId: PixCodeProtocolRequestId,
    readonly timeoutMs: number,
  ) {
    super(`PixCode Protocol request timed out: ${method}`);
    this.name = "PixCodeProtocolRequestTimeoutError";
  }
}

export class PixCodeProtocolClient implements IDisposable {
  /** Communicates with the CLI lifecycle owner of the connected workspace; this entry does not pull up or restart the entire process. */
  readonly sessionLifecycle = {
    getState: (sessionId: string) =>
      this.request(
        pixcodeProtocolMethods.sessionLifecycleGetState,
        sessionLifecycleParamsSchema.parse({ sessionId }),
        sessionLifecycleSnapshotSchema,
        { lifecycle: "observation" },
      ),
    ensureReady: (sessionId: string, workspace?: PixCodeWorkspaceRef) =>
      this.requestSessionActivation(
        pixcodeProtocolMethods.sessionLifecycleEnsureReady,
        sessionId,
        workspace,
      ),
    stop: async (sessionId: string): Promise<void> => {
      await this.request(
        pixcodeProtocolMethods.sessionLifecycleStop,
        sessionLifecycleParamsSchema.parse({ sessionId }),
        sessionLifecycleResultSchema,
        { invalidateConnectionOnTimeout: false },
      );
    },
    restart: (sessionId: string, workspace?: PixCodeWorkspaceRef) =>
      this.requestSessionActivation(
        pixcodeProtocolMethods.sessionLifecycleRestart,
        sessionId,
        workspace,
      ),
  };

  private async requestSessionActivation(
    method:
      | typeof pixcodeProtocolMethods.sessionLifecycleEnsureReady
      | typeof pixcodeProtocolMethods.sessionLifecycleRestart,
    sessionId: string,
    workspace?: PixCodeWorkspaceRef,
  ) {
    if (workspace) {
      // The strict parameters of the old CLI did not accept workspaces; there was no way to fall back on a restart that would lose ownership, nor to restart the entire process.
      const capabilities = await this.request(
        pixcodeProtocolMethods.runtimeCapabilities,
        {},
        pixcodeRuntimeCapabilitiesSchema,
        // Capability queries are watch requests and waiting for a timeout does not evict shared CLI connections.
        { lifecycle: "observation" },
      );
      if (!capabilities.sessionLifecycleWorkspace)
        throw new Error("fault.sessionLifecycle.unsupported");
    }
    return this.request(
      method,
      sessionLifecycleActivationParamsSchema.parse({ sessionId, workspace }),
      sessionLifecycleResultSchema,
      { invalidateConnectionOnTimeout: false },
    );
  }

  readonly storageStartup: PixCodeStorageStartupGate;
  private readonly pending = new Map<string, PendingRequest<unknown>>();
  private readonly notificationEmitter = new Emitter<PixCodeProtocolNotification>();
  private readonly requestEmitter = new Emitter<PixCodeProtocolRequest>();
  private readonly requestTimeoutEmitter = new Emitter<PixCodeProtocolRequestTimeoutEvent>();
  // Triggered when the business request returns to zero; the observed process cannot be renewed after the observation is completed.
  private readonly pendingDrainedEmitter = new Emitter<void>();
  private readonly closeEmitter = new Emitter<void>();
  private readonly disposables: IDisposable[] = [];
  private nextRequestId = 1;
  private disposed = false;
  private readonly requestTimeoutMs: number;

  /**
   * Whether the client has been disposed (true after the process is recycled/transport is closed).
   * The caller (such as getClient reusing the active entry) must check this tag before reusing it.
   * Avoid making requests to a client that has been recycled by processManager but has not yet triggered onClose.
   * Otherwise, "PixCode Protocol client is disposed" will be thrown immediately.
   */
  get isDisposed(): boolean {
    return this.disposed;
  }

  readonly onNotification = this.notificationEmitter.event;
  /** Degraded projection of the current connection; new connections for new processes are reset naturally and are not saved across processes. */
  pluginStartupDegraded = false;
  readonly onRequest = this.requestEmitter.event;
  readonly onRequestTimeout = this.requestTimeoutEmitter.event;
  readonly onPendingRequestsDrained = this.pendingDrainedEmitter.event;
  readonly onClose = this.closeEmitter.event;

  /** The number of requests that have not yet received a response. */
  get pendingRequestCount(): number {
    return this.pending.size;
  }

  get pendingOperationRequestCount(): number {
    let count = 0;
    for (const pending of this.pending.values()) if (!pending.observation) count += 1;
    return count;
  }

  constructor(
    private readonly transport: PixCodeProtocolTransport,
    options?: PixCodeProtocolClientOptions,
  ) {
    this.storageStartup = new PixCodeStorageStartupGate(options?.requireStorageStartup ?? false);
    this.requestTimeoutMs =
      options?.requestTimeoutMs ?? DEFAULT_PIXCODE_PROTOCOL_REQUEST_TIMEOUT_MS;
    this.disposables.push(
      transport.onMessage((message) => this.handleMessage(message)),
      transport.onClose((event) => {
        this.storageStartup.dispose();
        const suffix = event.reason ? `: ${event.reason}` : "";
        this.rejectAll(new Error(`PixCode agent transport closed${suffix}`));
        this.closeEmitter.fire();
      }),
    );
  }

  get transportKind() {
    return this.transport.kind;
  }

  /**
   * Non-async wrapper (CR opinion): The caller holds the Promise returned by this method, and the async implementation internal
   * When resultPromise is rejected through return propagation, the outer Promise independently participates in the unhandledRejection determination.
   * no-op catch Must hang at the final return object creation point to overwrite dispose/transport close bulk rejection of
   * The timing window between calls to .catch(). This handler only affects the unhandled determination and does not change
   * Propagation of rejection to the real awaiter; the cost is that the caller fire-and-forget forgets to hook the catch no longer
   * Unhandled noise exposure is an acceptable trade-off (void call points in the warehouse all have their own catch).
   */
  request<T = unknown>(
    method: PixCodeProtocolClientMethod,
    params?: unknown,
    resultSchema?: z.ZodType<T>,
    options?: PixCodeProtocolClientRequestOptions,
  ): Promise<T> {
    const requestPromise = this.requestImpl(method, params, resultSchema, options);
    void requestPromise.catch(() => undefined);
    return requestPromise;
  }

  private async requestImpl<T = unknown>(
    method: PixCodeProtocolClientMethod,
    params?: unknown,
    resultSchema?: z.ZodType<T>,
    options?: PixCodeProtocolClientRequestOptions,
  ): Promise<T> {
    this.assertNotDisposed();
    // Do not create a request/start watchdog first; only enter the original protocol request life cycle after the real COMMIT.
    if (this.storageStartup.isWaiting) await this.storageStartup.wait(options?.signal);
    this.assertNotDisposed();
    options?.signal?.throwIfAborted();
    const id = this.nextRequestId++;
    const requestKey = String(id);
    const requestTimeoutMs = options?.timeoutMs ?? this.requestTimeoutMs;
    const observation = options?.lifecycle === "observation";

    const resultPromise = new Promise<T>((resolve, reject) => {
      const expire = () => {
        const pending = this.pending.get(requestKey);
        pending?.cleanupAbort?.();
        this.deletePending(requestKey);
        const error = new PixCodeProtocolRequestTimeoutError(method, id, requestTimeoutMs);
        // When the child process is still alive but the protocol event loop is unresponsive, it is not enough to let a single request timeout:
        // The process manager still reuses this stale client, causing subsequent plugins/list and other requests to be continuously stuck in the timeout window.
        // The timeout event throws the fact that "the connection is no longer trustworthy" to the owner, who is responsible for eliminating the process.
        // The short timeout of resource query only means that there is no data in this round and cannot be upgraded to the fault recovery of the entire Agent.
        if (!observation && options?.invalidateConnectionOnTimeout !== false) {
          this.requestTimeoutEmitter.fire({ method, requestId: id, timeoutMs: requestTimeoutMs });
        }
        reject(error);
      };
      const timeout = setTimeout(expire, requestTimeoutMs);

      const abortHandler = () => {
        const pending = this.pending.get(requestKey);
        if (!pending) return;
        clearTimeout(pending.timeout);
        pending.cleanupAbort?.();
        this.deletePending(requestKey);
        const reason = options?.signal?.reason;
        reject(
          reason instanceof Error ? reason : new DOMException("Request aborted", "AbortError"),
        );
      };
      const pending: PendingRequest<T> = {
        method,
        observation,
        timeout,
        resumeTimeout: () => {
          pending.timeout = setTimeout(expire, requestTimeoutMs);
        },
        resolve: resolve as (value: unknown) => void,
        reject,
        // Bug review: Here, the outer resultPromise was directly referenced in the executor, triggering TDZ
        // ReferenceError (the executor runs synchronously before the const assignment is completed), which is thrown every time the request is made.
        // Promise binding defers completion until new Promise returns.
        resultSchema,
        cleanupAbort: () => options?.signal?.removeEventListener("abort", abortHandler),
      };
      this.pending.set(requestKey, pending as PendingRequest<unknown>);
      if (options?.signal?.aborted) {
        abortHandler();
      } else {
        options?.signal?.addEventListener("abort", abortHandler, { once: true });
      }
    });

    // The pending.set in the executor has been completed synchronously; the resultPromise here is ready and is bound to
    // rejectAll does a dispose no-op catch for bulk rejection. Synchronize abort scenario pending
    // Delete, get returns undefined, safe to skip.
    const registeredPending = this.pending.get(requestKey);
    if (registeredPending) {
      registeredPending.promise = resultPromise;
    }

    // A request that has been canceled before being sent cannot continue to be written to the transport; otherwise the server will execute a request that the client has already
    // The model task was abandoned and could not receive a response.
    if (!this.pending.has(requestKey)) {
      return resultPromise;
    }

    try {
      await this.transport.send({
        id,
        method,
        params,
        ...(options?.trace ? { trace: options.trace } : {}),
      });
    } catch (error) {
      const pending = this.pending.get(requestKey);
      if (pending) {
        clearTimeout(pending.timeout);
        pending.cleanupAbort?.();
        this.deletePending(requestKey);
      }
      throw error;
    }

    return resultPromise;
  }

  async notify(method: PixCodeProtocolClientMethod, params?: unknown): Promise<void> {
    this.assertNotDisposed();
    await this.transport.send({ method, params });
  }

  async respond(id: PixCodeProtocolRequestId, result: unknown): Promise<void> {
    this.assertNotDisposed();
    await this.transport.send({ id, result });
  }

  async respondError(
    id: PixCodeProtocolRequestId,
    error: { code: number; message: string; data?: unknown },
  ): Promise<void> {
    this.assertNotDisposed();
    await this.transport.send({ id, error });
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.disposeLocalResources();
    this.transport.dispose();
  }

  async disposeAndWait(options?: { deadlineAtMs?: number }): Promise<void> {
    const wasDisposed = this.disposed;
    if (!wasDisposed) {
      this.disposed = true;
      this.disposeLocalResources();
    }
    if (this.transport.disposeAndWait) {
      await this.transport.disposeAndWait(options);
      return;
    }
    if (!wasDisposed) {
      this.transport.dispose();
    }
  }

  private handleMessage(message: unknown): void {
    if (!message || typeof message !== "object") {
      return;
    }

    if ("result" in message && "id" in message) {
      this.resolveResponse(
        (message as { id: PixCodeProtocolRequestId; result: unknown }).id,
        (message as { result: unknown }).result,
      );
      return;
    }

    if ("error" in message && "id" in message) {
      const errorMessage = message as {
        id: PixCodeProtocolRequestId;
        error: { code: number; message: string; data?: unknown };
      };
      this.rejectResponse(
        errorMessage.id,
        new PixCodeProtocolClientError(
          errorMessage.error.message,
          errorMessage.error.code,
          errorMessage.error.data,
        ),
      );
      return;
    }

    if ("method" in message && "id" in message) {
      this.requestEmitter.fire(message as PixCodeProtocolRequest);
      return;
    }

    if ("method" in message) {
      if (
        message.method === pixcodeProtocolNotifications.pluginStartupDegraded &&
        pixcodePluginStartupDegradedSchema.safeParse(
          (message as PixCodeProtocolNotification).params,
        ).success
      ) {
        this.pluginStartupDegraded = true;
      }
      if (
        message.method === "startup/storageState" &&
        this.storageStartup.accept((message as PixCodeProtocolNotification).params)
      ) {
        // Custom/legacy deployment commands cannot declare capabilities in advance; the first request may have already been made. Only the first legal start frame
        // These timers can be suspended and resumed after ready; the final state of the process cannot be renewed by subsequent notifications.
        for (const pending of this.pending.values()) {
          clearTimeout(pending.timeout);
          if (this.storageStartup.snapshot?.phase === "ready") pending.resumeTimeout();
        }
        if (this.storageStartup.snapshot?.phase === "failed") {
          this.rejectAll(
            new Error(`SQLite startup failed: ${this.storageStartup.snapshot.errorCode}`),
          );
        }
      }
      this.notificationEmitter.fire(message as PixCodeProtocolNotification);
    }
  }

  private resolveResponse(id: PixCodeProtocolRequestId, result: unknown): void {
    const requestKey = String(id);
    const pending = this.pending.get(requestKey);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timeout);
    pending.cleanupAbort?.();
    this.deletePending(requestKey);

    try {
      const parsed = pending.resultSchema ? pending.resultSchema.parse(result) : result;
      pending.resolve(parsed);
    } catch (error) {
      pending.reject(
        error instanceof Error
          ? error
          : new Error(`PixCode Protocol response parse failed: ${pending.method}`),
      );
    }
  }

  private rejectResponse(id: PixCodeProtocolRequestId, error: Error): void {
    const requestKey = String(id);
    const pending = this.pending.get(requestKey);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timeout);
    pending.cleanupAbort?.();
    this.deletePending(requestKey);
    pending.reject(error);
  }

  private rejectAll(error: Error): void {
    const hadPending = this.pendingOperationRequestCount > 0;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.cleanupAbort?.();
      // Bug reason: dispose batch rejection occurs outside the caller's await (such as dispose and in-flight observer polling)
      // Race condition), rejecting any disposal before the caller is judged unhandledRejection (vitest run-level failure, production
      // Equivalent unhandled rejection crashes). The rejection semantics caused by dispose is "cancel", so here is the no-op catch first;
      // The real awaiter still receives the rejection as usual, and the timeout/abort path is not affected and is reported as usual.
      void pending.promise?.catch(() => undefined);
      pending.reject(error);
    }
    this.pending.clear();
    if (hadPending && !this.disposed) {
      this.pendingDrainedEmitter.fire();
    }
  }

  private deletePending(requestKey: string): void {
    const pending = this.pending.get(requestKey);
    if (!this.pending.delete(requestKey)) {
      return;
    }
    if (!pending?.observation && this.pendingOperationRequestCount === 0 && !this.disposed) {
      this.pendingDrainedEmitter.fire();
    }
  }

  private disposeLocalResources(): void {
    this.rejectAll(new Error("PixCode Protocol client disposed"));
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.disposables.length = 0;
    this.storageStartup.dispose();
    this.notificationEmitter.dispose();
    this.requestEmitter.dispose();
    this.requestTimeoutEmitter.dispose();
    this.pendingDrainedEmitter.dispose();
    this.closeEmitter.dispose();
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error("PixCode Protocol client is disposed");
    }
  }
}
