/* eslint-disable max-lines -- SSH backend centralizes connection, exec, SFTP upload, and fallback progress paths to prevent regressions. */
import { Client as SSHClient } from "ssh2";
import type { ConnectConfig } from "ssh2";
import { createReadStream } from "node:fs";
import type { Duplex } from "node:stream";
import { posix } from "node:path";
import { Emitter } from "@pixcode/rpc";
import { resolvePixCodeRuntimeEnv } from "@pixcode/shared";
import type {
  IRemoteBackend,
  RemoteDisconnectEvent,
  RemoteDisconnectReason,
  RemoteEnvironment,
  RemoteUploadOptions,
  StdioStream,
} from "@pixcode/server/remote/backend.js";
import {
  normalizeRemoteArch,
  normalizeRemotePlatform,
  resolveRemotePlatform,
} from "@pixcode/server/remote/detectEnv.js";
import {
  createCloseEventController,
  resolveRemoteExitCode,
} from "@pixcode/server/remote/closeEvent.js";
import {
  buildPosixShellExecCommand,
  quotePosixShellArg,
  resolvePosixHomePath,
} from "@pixcode/server/remote/posixShell.js";
import {
  buildSSHConnectConfig,
  createKeyboardInteractiveResponder,
  normalizeSSHConnectError,
} from "@pixcode/server/remote/sshAuth.js";
import {
  createSSHUploadProgressReporter,
  formatSSHUploadError,
  formatSSHUploadLabel,
  readLocalFileSize,
} from "@pixcode/server/remote/sshUploadProgress.js";

export interface SSHBackendOptions {
  host: string;
  port?: number;
  username: string;
  privateKeyPath?: string;
  privateKey?: string | Buffer;
  privateKeyPassphrase?: string;
  password?: string;
  agent?: string;
  /** App-data file that owns known host key fingerprints; required so verification cannot be skipped. */
  knownHostKeysFilePath: string;
}

type SSHUploadFailureKind = "sftp-session" | "sftp-write" | "local-read" | "aborted";

type SSHUploadFailure = Error & {
  uploadFailureKind?: SSHUploadFailureKind;
};

function normalizeUnknownError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error) {
    return error;
  }

  if (typeof error === "string" && error.length > 0) {
    return new Error(error);
  }

  return new Error(fallbackMessage);
}

function markSSHUploadFailure(
  error: unknown,
  kind: SSHUploadFailureKind,
  fallbackMessage: string,
): SSHUploadFailure {
  const normalizedError = normalizeUnknownError(error, fallbackMessage) as SSHUploadFailure;
  normalizedError.uploadFailureKind = kind;
  return normalizedError;
}

function shouldLogSSHDebugMessage(message: string): boolean {
  return !/\bCHANNEL_(?:DATA|EXTENDED_DATA|WINDOW_ADJUST)\b/u.test(message);
}

function createUploadAbortError(): Error {
  const error = new Error("Remote upload canceled");
  error.name = "AbortError";
  return error;
}

function throwIfUploadAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createUploadAbortError();
}

export class SSHBackend implements IRemoteBackend {
  private client: SSHClient;
  private connected = false;
  private readonly config: ConnectConfig;
  private homeDirPromise: Promise<string> | null = null;
  private execUploadOnly = false;
  private disposed = false;
  private hasEverConnected = false;
  private disconnectReported = false;
  /** Whether keyboard-interactive prompts explicitly requested an OTP in this attempt; cleared before each connect and used only to classify auth failures. */
  private additionalVerificationPrompted = false;
  /** Host-key rejection reason remembered for the current attempt; ssh2 only reports a generic handshake error. */
  private hostKeyVerificationFailure: Error | undefined;
  /** Failure exit for in-flight connection attempts; dispose uses this so awaiting ensureConnected settles immediately. */
  private failPendingConnect: ((error: Error) => void) | undefined;
  private readonly disconnectEmitter = new Emitter<RemoteDisconnectEvent>();
  readonly onDidDisconnect = this.disconnectEmitter.event;

  private readonly onClientError = (error: unknown): void => {
    if (this.disposed) {
      // ssh2 may emit error again during close/end after ready timeout destroys the socket.
      // Keep the listener during dispose only to absorb late events without re-reporting or throwing uncaught errors.
      return;
    }
    // Read connected first: reportDisconnect clears it, while client-timeout after ready only comes from keepalive.
    const normalizedError = normalizeSSHConnectError(error, {
      established: this.connected,
      additionalVerificationPrompted: this.additionalVerificationPrompted,
      hostKeyVerificationFailure: this.hostKeyVerificationFailure,
    });
    // If the underlying connection jitters after ready, ssh2 still emits "error".
    // Without a permanent listener, Node throws it as an uncaught exception and crashes the host process.
    // Log error details before reporting disconnect, since disconnect tears down the host and would drop the real error text.
    console.error("[ssh] client error:", normalizedError);
    this.reportDisconnect("error", normalizedError);
  };

  private readonly onClientClose = (): void => {
    this.reportDisconnect("close");
  };

  private readonly onClientEnd = (): void => {
    this.reportDisconnect("end");
  };

  constructor(options: SSHBackendOptions) {
    this.client = new SSHClient();
    this.client.on("error", this.onClientError);
    this.client.on("close", this.onClientClose);
    this.client.on("end", this.onClientEnd);
    this.config = buildSSHConnectConfig({
      host: options.host,
      port: options.port,
      username: options.username,
      privateKey: options.privateKey,
      passphrase: options.privateKeyPassphrase,
      password: options.password,
      agent: options.agent,
      knownHostKeysFilePath: options.knownHostKeysFilePath,
      onHostKeyVerificationFailure: (error) => {
        this.hostKeyVerificationFailure = error;
      },
    });
    if (resolvePixCodeRuntimeEnv(process.env) === "development") {
      this.config.debug = (message: string) => {
        // Log ssh2 handshake details in dev mode to diagnose whether ready timeout stalled in TCP, negotiation, or auth.
        // Filter out CHANNEL_DATA / EXTENDED_DATA so high-frequency download chunks do not flood logs.
        if (!shouldLogSSHDebugMessage(message)) {
          return;
        }
        console.debug(`[ssh2] ${message}`);
      };
    }
    if (typeof options.password === "string" && options.password.length > 0) {
      // `ssh2` type definitions omit the keyboard-interactive event even though it is supported at runtime.
      // Cast locally to EventEmitter instead of downgrading the whole block to any.
      (
        this.client as unknown as {
          on(event: string, listener: (...args: unknown[]) => void): void;
        }
      ).on(
        "keyboard-interactive",
        createKeyboardInteractiveResponder(options.password, () => {
          this.additionalVerificationPrompted = true;
        }) as unknown as (...args: unknown[]) => void,
      );
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error("SSH backend has been disposed and cannot reconnect");
    }
  }

  private async ensureConnected(): Promise<void> {
    // Cancellation disposes the backend first, but late deploy/cleanup continuations may still call ensureConnected.
    // Since ssh2 Client allows re-connecting after end(), block old-credential resurrection at the backend boundary.
    this.assertNotDisposed();
    if (this.connected) return;
    return new Promise((resolve, reject) => {
      const settle = () => {
        this.client.off("ready", handleReady);
        this.client.off("error", handleConnectError);
        this.failPendingConnect = undefined;
      };
      const handleReady = () => {
        settle();
        this.connected = true;
        this.hasEverConnected = true;
        this.disconnectReported = false;
        this.hostKeyVerificationFailure = undefined;
        resolve();
      };
      const handleConnectError = (error: unknown) => {
        settle();
        reject(
          normalizeSSHConnectError(error, {
            additionalVerificationPrompted: this.additionalVerificationPrompted,
            hostKeyVerificationFailure: this.hostKeyVerificationFailure,
          }),
        );
      };
      // If dispose calls end() after receiving the banner but before auth completes, ssh2 emits neither ready nor error
      // and clears the 60s readyTimeout. Fail in-flight attempts via this exit so the manager writes failed and removes flight.
      this.failPendingConnect = (error) => {
        settle();
        reject(error);
      };
      this.client.once("ready", handleReady);
      this.client.once("error", handleConnectError);
      this.additionalVerificationPrompted = false;
      this.hostKeyVerificationFailure = undefined;
      this.client.connect(this.config);
    });
  }

  private reportDisconnect(reason: RemoteDisconnectReason, error?: Error): void {
    const shouldReport =
      !this.disposed && !this.disconnectReported && (this.connected || this.hasEverConnected);

    this.connected = false;
    this.homeDirPromise = null;

    if (!shouldReport) {
      return;
    }

    this.disconnectReported = true;
    this.disconnectEmitter.fire(error ? { reason, error } : { reason });
  }

  async detect(): Promise<RemoteEnvironment> {
    await this.ensureConnected();
    // Cold start previously spawned 3 serial SSH exec channels for platform, arch, and kernel ostype.
    // Keeping one POSIX channel saves recovery budget and avoids initial multi-channel races.
    const output = await this.execSimple(
      "printf 'platform='; uname -s; printf 'arch='; uname -m; printf 'kernel='; " +
        "if [ -r /proc/sys/kernel/ostype ]; then cat /proc/sys/kernel/ostype; else printf '\\n'; fi",
    );
    const readField = (name: string): string =>
      output
        .split(/\r?\n/u)
        .find((line) => line.startsWith(`${name}=`))
        ?.slice(name.length + 1)
        .trim() ?? "";
    const reportedPlatform = normalizeRemotePlatform(readField("platform"));
    const arch = normalizeRemoteArch(readField("arch"));
    const kernelOstype = readField("kernel");
    const platform = resolveRemotePlatform(reportedPlatform, kernelOstype);

    if (platform !== reportedPlatform) {
      console.warn(
        `[ssh] detect: uname reported ${reportedPlatform}, but kernel ostype is ${kernelOstype}; fallback to ${platform}`,
      );
    }

    return { platform, arch };
  }

  async upload(
    localPath: string,
    remotePath: string,
    options?: RemoteUploadOptions,
  ): Promise<void> {
    throwIfUploadAborted(options?.signal);
    await this.ensureConnected();
    this.assertNotDisposed();
    const resolved = await this.resolveRemotePath(remotePath);
    throwIfUploadAborted(options?.signal);
    this.assertNotDisposed();
    const uploadLabel = formatSSHUploadLabel(resolved);
    console.log(`[ssh] upload: resolved ${uploadLabel} to ${resolved}`);
    const dir = posix.dirname(resolved);
    await this.execSimple(`mkdir -p ${quotePosixShellArg(dir)}`);

    if (this.execUploadOnly) {
      // exec-only only caches transport capability; preserve per-upload abort signal and progress callbacks.
      await this.uploadViaExec(localPath, resolved, options);
      return;
    }

    try {
      await this.uploadViaSftp(localPath, resolved, options);
    } catch (error) {
      if (!this.shouldFallbackToExecUpload(error)) {
        throw error;
      }

      // Some gateway/bastion SSH servers map exec and SFTP to different filesystem views, causing NO_SUCH_FILE on SFTP.
      // Fall back to `cat > file` over the verified shell channel and remember exec-only for this backend.
      this.execUploadOnly = true;
      console.warn(
        `[ssh] upload: switching ${uploadLabel} from sftp to exec pipe after ${this.describeUploadFailure(error)}`,
      );
      await this.uploadViaExec(localPath, resolved, options);
    }
  }

  async exec(command: string): Promise<StdioStream> {
    await this.ensureConnected();
    // Re-check after ensureConnected await in case cancellation occurred before channel creation.
    this.assertNotDisposed();
    return new Promise((resolve, reject) => {
      // SSH exec invokes the remote user's default shell; fish rejects POSIX syntax like `download=`.
      // Enter /bin/sh at the SSH boundary so deploy, preflight, and server scripts run with POSIX semantics.
      this.client.exec(buildPosixShellExecCommand(command), (err, channel) => {
        if (err) return reject(err);

        const onClose = createCloseEventController();
        let fired = false;
        const fireOnce = (code: number) => {
          if (fired) return;
          fired = true;
          // remote deploy runs many short commands; logging code=0 floods logs without diagnostic value.
          if (code !== 0) {
            console.warn(`[ssh] exec channel failed: code=${code}`);
          }
          onClose.fire(code);
        };

        // ssh2 channels may fire 'exit' before 'close', or sometimes
        // only one of them. Listen to both to be safe.
        // ssh2 sets code=null on exit-signal and omits arguments when closed without exit info; neither is success.
        channel.on("exit", (code: number | null, signal?: string) => {
          fireOnce(resolveRemoteExitCode(code, signal));
        });
        channel.on("close", (code?: number | null, signal?: string) => {
          fireOnce(resolveRemoteExitCode(code, signal));
        });

        resolve({
          stdin: channel.stdin,
          stdout: channel,
          stderr: channel.stderr,
          onClose: onClose.event,
        });
      });
    });
  }

  async openDirectTcpChannel(port: number): Promise<Duplex> {
    if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
      throw new Error(`Invalid remote TCP port: ${port}`);
    }
    await this.ensureConnected();
    return await new Promise<Duplex>((resolve, reject) => {
      this.client.forwardOut("127.0.0.1", 0, "127.0.0.1", port, (error, channel) => {
        if (error) reject(error);
        else resolve(channel);
      });
    });
  }

  async exists(remotePath: string): Promise<boolean> {
    try {
      const resolvedRemotePath = await this.resolveRemotePath(remotePath);
      const result = await this.execSimple(
        `test -f ${quotePosixShellArg(resolvedRemotePath)} && printf OK`,
      );
      return result.trim() === "OK";
    } catch {
      return false;
    }
  }

  async readFile(remotePath: string): Promise<string> {
    const resolvedRemotePath = await this.resolveRemotePath(remotePath);
    return this.execSimple(`cat ${quotePosixShellArg(resolvedRemotePath)}`);
  }

  /** Execute a simple command and return stdout as string */
  private execSimple(command: string): Promise<string> {
    this.assertNotDisposed();
    return new Promise((resolve, reject) => {
      // execSimple also runs POSIX snippets (e.g., `[ -r ... ]`, variable expansion);
      // use the same /bin/sh strategy so detect/exists/readFile do not fail under fish.
      this.client.exec(buildPosixShellExecCommand(command), (err, channel) => {
        if (err) return reject(err);
        let stdout = "";
        let stderr = "";
        let done = false;
        let exitCode: number | null = null;

        channel.on("data", (chunk: Buffer) => {
          stdout += chunk.toString();
        });
        channel.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString();
        });

        const finish = (code: number) => {
          if (done) return;
          done = true;
          if (code !== 0) {
            reject(new Error(`Command failed (code ${code}): ${stderr || stdout}`));
          } else {
            resolve(stdout);
          }
        };

        // For short commands, ssh2 may emit exit before dispatching stdout data;
        // finish only on close while recording the exit code so platform/arch are not read as empty.
        channel.on("exit", (code: number | null, signal?: string) => {
          exitCode = resolveRemoteExitCode(code, signal);
        });
        channel.on("close", (code?: number | null, signal?: string) => {
          finish(exitCode ?? resolveRemoteExitCode(code, signal));
        });
      });
    });
  }

  private async resolveHomeDir(): Promise<string> {
    if (this.homeDirPromise) {
      return this.homeDirPromise;
    }

    this.homeDirPromise = this.execSimple('printf %s "$HOME"').then((homeDir) => homeDir.trim());
    return this.homeDirPromise;
  }

  private shouldFallbackToExecUpload(error: unknown): boolean {
    const uploadFailureKind = (error as SSHUploadFailure | undefined)?.uploadFailureKind;
    return uploadFailureKind === "sftp-session" || uploadFailureKind === "sftp-write";
  }

  private describeUploadFailure(error: unknown): string {
    const uploadFailureKind = (error as SSHUploadFailure | undefined)?.uploadFailureKind;
    const errorLabel = formatSSHUploadError(error);
    return uploadFailureKind ? `${uploadFailureKind} failure (${errorLabel})` : errorLabel;
  }

  private async uploadViaSftp(
    localPath: string,
    resolvedRemotePath: string,
    options?: RemoteUploadOptions,
  ): Promise<void> {
    throwIfUploadAborted(options?.signal);
    this.assertNotDisposed();
    const uploadLabel = formatSSHUploadLabel(resolvedRemotePath);
    const totalBytes = await readLocalFileSize(localPath);
    const progressReporter = createSSHUploadProgressReporter("sftp", uploadLabel, totalBytes);
    const reportProgress = (uploadedBytes: number, force: boolean) => {
      progressReporter(uploadedBytes, force);
      options?.onProgress?.({ uploadedBytes, totalBytes: totalBytes ?? 0 });
    };

    return new Promise((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) {
          // session/write failure is downgraded and logged as a warning by upload(); logging error here would mislead.
          reject(markSSHUploadFailure(err, "sftp-session", "Failed to open SFTP session"));
          return;
        }
        console.log(
          `[ssh] upload: started via sftp for ${uploadLabel} (${localPath} -> ${resolvedRemotePath})`,
        );

        const readStream = createReadStream(localPath);
        const writeStream = sftp.createWriteStream(resolvedRemotePath);
        let transferredBytes = 0;
        let settled = false;
        let suppressFollowupStreamErrors = false;

        const resolveOnce = () => {
          if (settled) {
            return;
          }
          settled = true;
          options?.signal?.removeEventListener("abort", abortOnce);
          reportProgress(transferredBytes, true);
          console.log(`[ssh] upload: completed via sftp for ${uploadLabel}`);
          sftp.end();
          resolve();
        };

        const rejectOnce = (error: unknown, kind: SSHUploadFailureKind, message: string) => {
          if (settled) {
            return;
          }
          settled = true;
          options?.signal?.removeEventListener("abort", abortOnce);
          suppressFollowupStreamErrors = true;
          // Stop the local read stream immediately on SFTP failure so it does not keep emitting `[sftp] upload progress`
          // after switching to exec pipe. Do not pass the original error to destroy() to avoid duplicate error logs.
          readStream.unpipe(writeStream);
          readStream.destroy();
          const destroyableWriteStream = writeStream as NodeJS.WritableStream & {
            destroy?: (error?: Error) => void;
          };
          if (typeof destroyableWriteStream.destroy === "function") {
            destroyableWriteStream.destroy();
          }
          sftp.end();
          reject(markSSHUploadFailure(error, kind, message));
        };

        const abortOnce = () => {
          rejectOnce(createUploadAbortError(), "aborted", "Remote upload canceled");
        };
        if (options?.signal?.aborted) {
          abortOnce();
          return;
        }
        options?.signal?.addEventListener("abort", abortOnce, { once: true });

        readStream.on("data", (chunk: Buffer) => {
          if (settled) {
            return;
          }
          transferredBytes += chunk.length;
          reportProgress(transferredBytes, false);
        });
        writeStream.on("close", resolveOnce);
        writeStream.on("error", (error: Error) => {
          if (settled || suppressFollowupStreamErrors) {
            return;
          }
          rejectOnce(error, "sftp-write", `Failed to write ${resolvedRemotePath} over SFTP`);
        });
        readStream.on("error", (error: Error) => {
          if (settled || suppressFollowupStreamErrors) {
            return;
          }
          console.error(
            `[ssh] upload: local read failed for ${uploadLabel}: ${formatSSHUploadError(error)}`,
          );
          rejectOnce(error, "local-read", `Failed to read local file ${localPath}`);
        });
        readStream.pipe(writeStream);
      });
    });
  }

  private async uploadViaExec(
    localPath: string,
    resolvedRemotePath: string,
    options?: RemoteUploadOptions,
  ): Promise<void> {
    const uploadLabel = formatSSHUploadLabel(resolvedRemotePath);
    const totalBytes = await readLocalFileSize(localPath);
    const progressReporter = createSSHUploadProgressReporter("exec", uploadLabel, totalBytes);
    const reportProgress = (uploadedBytes: number, force: boolean) => {
      progressReporter(uploadedBytes, force);
      options?.onProgress?.({ uploadedBytes, totalBytes: totalBytes ?? 0 });
    };
    throwIfUploadAborted(options?.signal);
    const parentDir = posix.dirname(resolvedRemotePath);
    const command = `mkdir -p ${quotePosixShellArg(parentDir)} && cat > ${quotePosixShellArg(resolvedRemotePath)}`;
    console.log(
      `[ssh] upload: started via exec pipe for ${uploadLabel} (${localPath} -> ${resolvedRemotePath})`,
    );
    const stream = await this.exec(command);

    await new Promise<void>((resolve, reject) => {
      const readStream = createReadStream(localPath);
      const stdin = stream.stdin;
      let transferredBytes = 0;
      let settled = false;

      const finishWithError = (error: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        options?.signal?.removeEventListener("abort", abortOnce);
        readStream.destroy();
        const destroyableStdin = stdin as NodeJS.WritableStream & {
          destroy?: (reason?: Error) => void;
        };
        if (typeof destroyableStdin.destroy === "function") {
          destroyableStdin.destroy(error);
        } else {
          stdin.end();
        }
        reject(error);
      };

      const abortOnce = () => finishWithError(createUploadAbortError());
      if (options?.signal?.aborted) {
        abortOnce();
        return;
      }
      options?.signal?.addEventListener("abort", abortOnce, { once: true });

      readStream.on("error", (error) => finishWithError(error));
      readStream.on("data", (chunk: Buffer) => {
        transferredBytes += chunk.length;
        reportProgress(transferredBytes, false);
      });
      stdin.on("error", (error: Error) => finishWithError(error));
      readStream.pipe(stdin);
      stream.onClose((code) => {
        if (settled) {
          return;
        }
        settled = true;
        options?.signal?.removeEventListener("abort", abortOnce);
        reportProgress(transferredBytes, true);
        if (code !== 0) {
          console.error(`[ssh] upload: exec pipe failed for ${uploadLabel}: exit code ${code}`);
          reject(new Error(`SSH exec upload failed with exit code ${code}`));
          return;
        }
        console.log(`[ssh] upload: completed via exec pipe for ${uploadLabel}`);
        resolve();
      });
    });
  }

  private async resolveRemotePath(remotePath: string): Promise<string> {
    const homeDir = await this.resolveHomeDir();
    return resolvePosixHomePath(remotePath, homeDir);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    // Fail in-flight connections and detach ready listeners so late ready events cannot mark cancelled connections as connected.
    this.failPendingConnect?.(new Error("SSH backend has been disposed and cannot reconnect"));
    // Keep onClientError as a no-op sink after dispose so late socket errors do not escape as uncaughtException.
    this.client.off("close", this.onClientClose);
    this.client.off("end", this.onClientEnd);
    this.client.end();
    this.connected = false;
    this.disconnectEmitter.dispose();
  }
}
