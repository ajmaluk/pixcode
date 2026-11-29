import type { WindowsRuntimeHost } from "#src/windows-runtime-host/contract.js";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { Emitter } from "@pixcode/rpc";
import type { PixCodeProtocolMessage } from "@pixcode/shared";
import { pixcodeProtocolMessageSchema } from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import type {
  PixCodeProtocolTransport,
  PixCodeProtocolTransportClosedEvent,
} from "./pixcodeProtocolTransport.js";
import {
  captureProcessGroupSnapshot,
  captureExitedRootDescendantsSnapshotAsync,
  captureProcessTreeSnapshotAsync,
  terminateProcessTree,
  terminateProcessTreeAndWait,
} from "#src/process/processTreeTerminator.js";
import type { ProcessTreeSnapshot } from "#src/process/processTreeTerminator.js";
import { AgentStderrCollector, EXIT_STDERR_DRAIN_MS } from "./agentStderrCollector.js";

interface PixCodeStdioTransportOptions {
  windowsRuntime?: WindowsRuntimeHost;
  onStderrLine?: (line: string) => void;
  ownedProcessGroupId?: number;
  ownedProcessStartedAtMs?: number;
}

const STDIO_EOF_EXIT_WAIT_MS = 1_800;
const DISPOSE_STDERR_DRAIN_MS = 3_250;
const E2E_COVERAGE_STDIO_EOF_EXIT_WAIT_MS = 5_000;
const PROCESS_TREE_FORCE_AFTER_MS = 2_000;
const processTreeLogger = createServiceLogger("pixcode-agent-process-tree");

export class PixCodeStdioTransport implements PixCodeProtocolTransport {
  readonly kind = "stdio" as const;

  private readonly messageEmitter = new Emitter<PixCodeProtocolMessage>();
  private readonly closeEmitter = new Emitter<PixCodeProtocolTransportClosedEvent>();
  private readonly stderrCollector: AgentStderrCollector;
  private readonly stdoutDecoder = new StringDecoder("utf8");
  // Chunks of the current incomplete line; joined only once on LF, see the handleStdoutData comment.
  private stdoutPendingChunks: string[] = [];
  private stdoutFlushed = false;
  private readersDisposed = false;
  private disposed = false;
  private closed = false;
  private disposeAndWaitPromise: Promise<void> | undefined;
  private cleanupProcessTreeSnapshot: ProcessTreeSnapshot | undefined;
  private cleanupAttemptCount = 0;
  private childExitedAtMs: number | undefined;

  readonly onMessage = this.messageEmitter.event;
  readonly onClose = this.closeEmitter.event;

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly options?: PixCodeStdioTransportOptions,
  ) {
    this.stderrCollector = new AgentStderrCollector(child.stderr, options?.onStderrLine);

    // PixCode Protocol stdio frame boundaries only recognize LF. Node readline treats
    // U+2028/U+2029 as line breaks, so model text containing such characters would cut a
    // valid JSON string into half frames.
    child.stdout.on("data", this.handleStdoutData);
    child.stdout.once("end", this.handleStdoutEnd);
    child.stdout.once("close", this.handleStdoutEnd);
    child.stdin.on("error", (error) => this.handleStreamError("stdin", error));
    child.stdout.on("error", (error) => this.handleStreamError("stdout", error));
    const onRootExit = (code: number | null, signal: NodeJS.Signals | null) => {
      this.childExitedAtMs = Date.now();
      this.fireClose({ code, signal });
      this.disposeReaders();
      void this.waitForStderrDrain();
    };
    if (options?.windowsRuntime) options.windowsRuntime.onRootExit(onRootExit);
    else child.once("exit", onRootExit);
    child.once("error", (error) => {
      this.fireClose({ reason: error.message });
      this.disposeReaders();
      void this.waitForStderrDrain();
    });
  }

  async send(message: PixCodeProtocolMessage): Promise<void> {
    if (this.disposed || this.closed || this.child.killed || !this.child.stdin.writable) {
      throw new Error("PixCode agent stdio transport is closed");
    }
    const frame = `${JSON.stringify(message)}\n`;
    await new Promise<void>((resolve, reject) => {
      this.child.stdin.write(frame, (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  dispose(): void {
    if (this.options?.windowsRuntime || process.platform === "win32") {
      void this.disposeAndWait().catch((error) =>
        processTreeLogger.warn("runtime Job cleanup incomplete", { error: String(error) }),
      );
      return;
    }
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.disposeLocalResources();
    void this.stderrCollector.waitForDrain(DISPOSE_STDERR_DRAIN_MS);
    if (!this.hasChildExited()) {
      // On POSIX the agent wrapper may keep spawning runtime/MCP child processes;
      // killing only the parent leaves descendants behind or briefly locks the workspace cwd.
      const ownedProcessGroupId = this.options?.ownedProcessGroupId;
      terminateProcessTree(this.child, ownedProcessGroupId ? { ownedProcessGroupId } : {});
    }
  }

  disposeAndWait(options?: { deadlineAtMs?: number }): Promise<void> {
    if (!this.disposeAndWaitPromise) {
      const inFlight = this.disposeAndWaitOnce(options?.deadlineAtMs).finally(() => {
        if (this.disposeAndWaitPromise === inFlight) {
          this.disposeAndWaitPromise = undefined;
        }
      });
      this.disposeAndWaitPromise = inFlight;
    }
    return this.disposeAndWaitPromise;
  }

  waitForStderrDrain(): Promise<void> {
    return this.stderrCollector.waitForDrain();
  }

  private async disposeAndWaitOnce(deadlineAtMs?: number): Promise<void> {
    if (!this.disposed) {
      this.disposed = true;
      this.disposeLocalResources();
    }
    if (this.options?.windowsRuntime) {
      const deadline = deadlineAtMs ?? Date.now() + DISPOSE_STDERR_DRAIN_MS;
      await this.options.windowsRuntime.close(deadline);
      await this.stderrCollector.waitForDrain(
        Math.max(0, Math.min(EXIT_STDERR_DRAIN_MS, deadline - Date.now())),
      );
      return;
    }
    this.cleanupAttemptCount += 1;
    const cleanupStartedAtMs = Date.now();
    const forceBudgetMs = this.cleanupAttemptCount > 1 ? 0 : PROCESS_TREE_FORCE_AFTER_MS;
    if (process.platform === "win32")
      throw new Error("Windows CLI cleanup requires a runtime Job owner");
    this.cleanupProcessTreeSnapshot ??= await this.captureCleanupSnapshot();
    const processTreeSnapshot = this.cleanupProcessTreeSnapshot;
    if (!this.hasChildExited()) {
      // The normal exit boundary of app-server --stdio is stdin EOF. Task-killing the
      // process tree directly both skips the agent's own shutdown and makes the host wait the
      // full force-kill fallback window. Here we first ask the protocol entry to wind down
      // naturally; if it does not respond promptly we fall back to the process tree, still
      // guaranteeing no child processes remain.
      this.requestStdioClose();
      // The POSIX coverage CLI bundle ships full source maps and starts/winds down slower than
      // the release package, so keep a write allowance.
      const configuredEofWaitMs =
        process.env.PIXCODE_E2E_COVERAGE === "1"
          ? E2E_COVERAGE_STDIO_EOF_EXIT_WAIT_MS
          : STDIO_EOF_EXIT_WAIT_MS;
      await this.waitForChildExit(configuredEofWaitMs);
    }
    // When the app closes, the host must wait for the process tree's SIGTERM/SIGKILL fallback
    // to finish; even if the root child already exited within the EOF window, we still use the
    // snapshot saved up front to reclaim descendants.
    const terminationResult = await terminateProcessTreeAndWait(this.child, {
      ...(this.options?.ownedProcessGroupId
        ? { ownedProcessGroupId: this.options.ownedProcessGroupId }
        : {}),
      ...(this.options?.ownedProcessStartedAtMs
        ? {
            ownedProcessStartedAtMs: this.options.ownedProcessStartedAtMs,
            ownedProcessExitedAtMs: this.childExitedAtMs ?? Date.now(),
          }
        : {}),
      ...(processTreeSnapshot ? { snapshot: processTreeSnapshot } : {}),
      log: processTreeLogger,
      // If the previous cleanup reported leftovers, the final retry during app quit must not
      // wait a full graceful window again; go straight to force so it still fits within the
      // exit budget main gives the Host.
      forceAfterMs: Math.max(forceBudgetMs - (Date.now() - cleanupStartedAtMs), 0),
    });
    const remainingPids = terminationResult.remainingPids;
    await this.stderrCollector.waitForDrain();
    if (remainingPids.length > 0) {
      processTreeLogger.warn("runtime process tree cleanup incomplete", {
        pid: this.child.pid,
        durationMs: Date.now() - cleanupStartedAtMs,
        remainingPids,
      });
      // Just write warning and treat cleanup as successful, which will cause the manager to release ownership immediately.
      // app quit cannot process the residue again. Here the residual is promoted to failure and the snapshot is retained for eventual retry.
      throw new Error(
        `runtime process tree cleanup incomplete; remaining pid=${[...new Set(remainingPids)].join(",")}`,
      );
    }
  }

  private readonly handleStdoutData = (chunk: Buffer | string): void => {
    if (this.closed) {
      return;
    }
    // Bug reason: The old implementation `stdoutBuffer += chunk` then indexOf("\n") the entire buffer, each 64KB
    // Chunk will ask V8 to flatten the cons string and scan it from the beginning. When the single-line frame length is n, the total overhead is O(n²).
    // task index resync's session/read returns a full snapshot of about 15MB in one line; measured within 30s
    // The real stdout is 95MB, but the allocation is 9.4GB, the Host CPU is 100%, and the RSS is 1.5–1.9GB.
    // Repair: Only find LF in the new chunk, the unfinished part is stored in the shard array, join once during framing, linear overhead.
    const text = typeof chunk === "string" ? chunk : this.stdoutDecoder.write(chunk);
    this.consumeStdoutText(text);
  };

  private readonly handleStdoutEnd = (): void => {
    if (this.stdoutFlushed) {
      return;
    }
    this.stdoutFlushed = true;
    this.stdoutPendingChunks.push(this.stdoutDecoder.end());
    const trailing = this.stdoutPendingChunks.join("");
    this.stdoutPendingChunks = [];
    if (trailing.length > 0 && !this.closed) {
      this.handleStdoutFrame(trailing);
    }
    this.fireClose({ reason: "stdout_closed" });
  };

  private consumeStdoutText(text: string): void {
    let start = 0;
    let newlineIndex = text.indexOf("\n", start);
    while (newlineIndex >= 0) {
      this.stdoutPendingChunks.push(text.slice(start, newlineIndex));
      const frame = this.stdoutPendingChunks.join("");
      this.stdoutPendingChunks = [];
      start = newlineIndex + 1;
      this.handleStdoutFrame(frame);
      if (this.closed) {
        return;
      }
      newlineIndex = text.indexOf("\n", start);
    }
    if (start < text.length) {
      this.stdoutPendingChunks.push(text.slice(start));
    }
  }

  private handleStdoutFrame(frame: string): void {
    const line = frame.endsWith("\r") ? frame.slice(0, -1) : frame;
    if (line.trim().length === 0) {
      return;
    }
    try {
      const parsed = pixcodeProtocolMessageSchema.parse(JSON.parse(line));
      // Protocol frame distribution has synchronously queried the system process table, and telemetry/streaming peaks will be blocked.
      // Host event loop and leave the subagent panel with no output. During runtime, the data plane only does parsing and forwarding;
      // Full process tree queries remain strictly within dispose cleanup boundaries.
      this.messageEmitter.fire(parsed);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.fireClose({ reason: `protocol_parse_error: ${reason}` });
    }
  }

  private handleStreamError(stream: "stdin" | "stdout", error: Error): void {
    // After the remote WSL/SSH agent backs off for seconds, the host may still be writing unfinished protocol requests.
    // Node's stdin write callback will reject, but the underlying Socket will also trigger an additional error event; if there is no long-term monitoring,
    // pixcode-server will crash directly due to unhandled EPIPE, and the UI can only see that the remote connection is disconnected rather than that the protocol request fails.
    // Here, the stream error is regarded as the transport being closed, preventing subsequent writes to the failed agent.
    this.fireClose({ reason: `${stream}_error: ${error.message}` });
  }

  private fireClose(event: PixCodeProtocolTransportClosedEvent): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.closeEmitter.fire(event);
  }

  private disposeReaders(): void {
    if (this.readersDisposed) {
      return;
    }
    this.readersDisposed = true;
    this.child.stdout.off("data", this.handleStdoutData);
    this.child.stdout.off("end", this.handleStdoutEnd);
    this.child.stdout.off("close", this.handleStdoutEnd);
    this.child.stdout.resume();
  }

  private disposeLocalResources(): void {
    this.disposeReaders();
    this.messageEmitter.dispose();
    this.closeEmitter.dispose();
  }

  private requestStdioClose(): void {
    if (this.child.stdin.destroyed || !this.child.stdin.writable) {
      return;
    }
    try {
      this.child.stdin.once("error", () => undefined);
      this.child.stdin.end();
    } catch {
      // The agent may exit exactly during disposeAndWait, and the EOF request fails when stdin is half closed;
      // Failure should not interrupt subsequent processes, otherwise closing the path may leave runtime residue.
    }
  }

  private waitForChildExit(timeoutMs: number): Promise<void> {
    if (this.hasChildExited()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settle = () => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }
        this.child.off?.("exit", settle);
        resolve();
      };
      this.child.once("exit", settle);
      timer = setTimeout(settle, timeoutMs);
      timer.unref?.();
    });
  }

  private hasChildExited(): boolean {
    return this.child.exitCode !== null || this.child.signalCode !== null;
  }

  private async captureCleanupSnapshot(): Promise<ProcessTreeSnapshot | undefined> {
    if (!this.hasChildExited()) {
      const liveTree = await captureProcessTreeSnapshotAsync(this.child, {
        log: processTreeLogger,
      });
      if (liveTree) return liveTree;
    }
    const processGroupId = this.options?.ownedProcessGroupId;
    if (processGroupId) return captureProcessGroupSnapshot(processGroupId);
    return await captureExitedRootDescendantsSnapshotAsync(this.child.pid ?? 0, {
      log: processTreeLogger,
      ownedProcessStartedAtMs: this.options?.ownedProcessStartedAtMs,
      ownedProcessExitedAtMs: this.childExitedAtMs ?? Date.now(),
    });
  }
}
