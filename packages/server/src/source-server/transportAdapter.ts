/* eslint-disable max-lines -- Source Server transport converges install, daemon, channel, and target lifecycle in one adapter; splitting further would fracture cancellation boundaries. */
import { Duplex } from "node:stream";
import {
  isPublicPixCodeErrorCode,
  normalizeRemoteConnectionError,
  normalizeRemoteAssetInstallMode,
  sourceServerInstallProgressSchema,
  type SourceServerInstallProgress,
  type PublicPixCodeErrorCode,
  type RemoteTarget,
} from "@pixcode/shared";
import type { IRemoteBackend } from "@pixcode/server/remote/backend.js";
import { createRemoteBackend } from "@pixcode/server/remote/create-backend.js";
import { detectRemoteTarTool } from "@pixcode/server/remote/remoteAssetPreflight.js";
import {
  probeSourceServer,
  SourceServerProbeEnvironmentError,
} from "@pixcode/server/source-server/sourceServerProbe.js";
import { buildSourceServerReleaseDownloadCommand } from "@pixcode/server/source-server/sourceServerReleaseDownload.js";
import {
  collectCommand,
  duplexFromStdio,
  quoteShellArg,
  readLastJsonLine,
  readStructuredCommandCode,
  readStructuredCommandError,
  throwIfAborted,
  type RemoteExecResult,
} from "@pixcode/server/source-server/sourceServerTransportRuntime.js";

export type { RemoteExecResult } from "@pixcode/server/source-server/sourceServerTransportRuntime.js";

export interface SourceServerProbeResult {
  platform: string;
  arch: string;
  installed: boolean;
  installPath?: string;
  installedVersion?: string;
  installedArchiveSha256?: string;
  /** Version replaced when the current release was installed by explicit downgrade. */
  downgradedFrom?: string;
  daemonStatus?: Record<string, unknown> & { state: string; port?: number };
}

export interface SourceServerProbeOptions {
  includeReleaseIdentity?: boolean;
}

export interface SourceServerIngressInfo {
  port: number;
  ingressToken: string;
  /** Port came from the status.json snapshot read by probe; serve --daemon was not run this time. */
  reusedProbeStatus?: true;
}

export interface ServerReleaseAsset {
  localArchivePath?: string;
  target: string;
  version: string;
  sha256: string;
  sizeBytes: number;
  urls: string[];
}

export interface TransportContext {
  signal?: AbortSignal;
  onLog?: (event: {
    phase: string;
    message: string;
    progress?: number;
    level?: "info" | "warn" | "error";
  }) => void;
}

export interface SourceServerInstallOrUpdateOptions {
  force?: boolean;
  /** User confirmed switching remote to an older version; direction is determined by the remote CLI against the actual current release. */
  allowDowngrade?: boolean;
}

export interface SourceServerEnsureDaemonOptions {
  observedStatus?: SourceServerProbeResult["daemonStatus"];
}

export class SourceServerTransportOperationError extends Error {
  public constructor(
    message: string,
    public readonly code: PublicPixCodeErrorCode,
    public readonly retryable?: boolean,
  ) {
    super(message);
    this.name = "SourceServerTransportOperationError";
  }
}

/**
 * Remote Server CLI `--json` failures output `{ok:false,error,code?,retryable?}` (on stdout).
 * Public error codes must be preserved verbatim for Host/UI classification rather than taking only the error text.
 */
function createServerCommandError(result: RemoteExecResult, fallbackMessage: string): Error {
  try {
    const response = readLastJsonLine(result.stdout);
    if (isPublicPixCodeErrorCode(response.code)) {
      return new SourceServerTransportOperationError(
        typeof response.error === "string" && response.error.trim()
          ? response.error
          : fallbackMessage,
        response.code,
        typeof response.retryable === "boolean" ? response.retryable : undefined,
      );
    }
  } catch {
    // Fall back to text diagnostics when output is not JSON.
  }
  // Cause: CLI --json errors are written to stdout while stderr may only contain SQLite warnings;
  // install path and daemon startup share this error parser so warnings do not mask the real failure reason.
  return new Error(
    (readStructuredCommandError(result.stdout) ?? result.stderr.trim()) || fallbackMessage,
  );
}

/** Reads the final JSON from a remote Server CLI `--json` command; non-zero exit fails via {@link createServerCommandError}. */
export function readServerCommandResult(
  result: RemoteExecResult,
  fallbackMessage: string,
): Record<string, unknown> {
  if (result.exitCode !== 0) throw createServerCommandError(result, fallbackMessage);
  return readLastJsonLine(result.stdout);
}

export type SourceServerFileTransfer = Pick<IRemoteBackend, "exec" | "upload">;

export interface SourceServerTransportAdapter {
  readonly kind: "ssh" | "wsl" | "docker";
  /** Host attachment staging reuses the current target's transport without opening a second remote connection. */
  createFileTransfer(target: RemoteTarget): SourceServerFileTransfer;
  /** Cancels the underlying transport for a single target so a late timed-out flight cannot register an online Source. */
  cancel?(target: RemoteTarget): void;
  probe(
    target: RemoteTarget,
    context: TransportContext,
    options?: SourceServerProbeOptions,
  ): Promise<SourceServerProbeResult>;
  installOrUpdate(
    target: RemoteTarget,
    release: ServerReleaseAsset,
    context: TransportContext,
    options?: SourceServerInstallOrUpdateOptions,
  ): Promise<void>;
  ensureDaemon(
    target: RemoteTarget,
    context: TransportContext,
    options?: SourceServerEnsureDaemonOptions,
  ): Promise<SourceServerIngressInfo>;
  openChannel(
    target: RemoteTarget,
    ingress: SourceServerIngressInfo,
    context: TransportContext,
  ): Promise<Duplex>;
  exec(target: RemoteTarget, argv: string[], context: TransportContext): Promise<RemoteExecResult>;
  dispose?(): void;
}

export interface CreateSourceServerTransportAdapterOptions {
  createBackend?: (target: RemoteTarget) => Promise<IRemoteBackend>;
}

const SERVER_ROOT_READ_PATH = "~/.pixcode/server";
const SERVER_ROOT_SHELL = '"$HOME/.pixcode/server"';
const SERVER_BIN_SHELL = '"$HOME/.pixcode/server/bin/pixcode"';
const STALE_BOOTSTRAP_AGE_MS = 30 * 60 * 1_000;
const INSTALL_PROGRESS_MESSAGES: Record<SourceServerInstallProgress["phase"], string> = {
  "verify-archive": "Verifying Source Server archive",
  extract: "Extracting Source Server files",
  verify: "Verifying Source Server files",
  restart: "Restarting Source Server",
};

type DirectChannelBackend = IRemoteBackend & {
  openDirectTcpChannel?: (port: number) => Promise<Duplex>;
};

class BackendSourceServerTransportAdapter implements SourceServerTransportAdapter {
  private readonly backends = new WeakMap<object, Promise<IRemoteBackend>>();
  private readonly backendPromises = new Set<Promise<IRemoteBackend>>();

  public constructor(
    public readonly kind: "ssh" | "wsl" | "docker",
    private readonly createBackend: (target: RemoteTarget) => Promise<IRemoteBackend>,
  ) {}

  public createFileTransfer(target: RemoteTarget): SourceServerFileTransfer {
    // R3 full forwarding missed the desktop localPath cross-machine boundary; reuse only existing backend file primitives.
    const backend = this.getBackend(target);
    return {
      exec: async (command) => (await backend).exec(command),
      upload: async (localPath, remotePath, options) =>
        (await backend).upload(localPath, remotePath, options),
    };
  }

  public async probe(
    target: RemoteTarget,
    context: TransportContext,
    options: SourceServerProbeOptions = {},
  ): Promise<SourceServerProbeResult> {
    throwIfAborted(context.signal);
    const backend = await this.getBackend(target);
    try {
      return await probeSourceServer(backend, context, options);
    } catch (error) {
      // Cause: catch previously defaulted all failures to the preflight phase, so unrecognized transport failures
      // (handshake timeout, disconnect before handshake) were reported as "device environment does not meet install requirements", and reconnect exhaustion banners reused that misreport.
      // Only failures of the remote environment check itself are preflight failures; unrecognized transport failures are unknown.
      const failure = normalizeRemoteConnectionError(
        error,
        error instanceof SourceServerProbeEnvironmentError ? "preflight" : undefined,
      );
      throw Object.assign(error instanceof Error ? error : new Error(failure.message), failure);
    }
  }

  public async installOrUpdate(
    target: RemoteTarget,
    release: ServerReleaseAsset,
    context: TransportContext,
    options: SourceServerInstallOrUpdateOptions = {},
  ): Promise<void> {
    let phase = "preflight";
    try {
      await this.installRelease(
        target,
        release,
        {
          ...context,
          onLog: (event) => {
            phase = event.phase;
            context.onLog?.(event);
          },
        },
        options,
      );
    } catch (error) {
      const failure = normalizeRemoteConnectionError(error, phase);
      throw Object.assign(error instanceof Error ? error : new Error(failure.message), failure);
    }
  }

  private async installRelease(
    target: RemoteTarget,
    release: ServerReleaseAsset,
    context: TransportContext,
    options: SourceServerInstallOrUpdateOptions,
  ): Promise<void> {
    throwIfAborted(context.signal);
    const backend = await this.getBackend(target);
    const operationId = `${process.pid}-${Date.now()}`;
    const bootstrapRootShell = `${SERVER_ROOT_SHELL}/.bootstrap-${operationId}`;
    const bootstrapDirShell = `${bootstrapRootShell}/extract`;
    const remoteArchive = `~/.pixcode/server/.bootstrap-${operationId}/pixcode-server.tar.gz`;
    const remoteArchiveShell = `${bootstrapRootShell}/pixcode-server.tar.gz`;
    const cleanupCommand = `rm -rf ${bootstrapRootShell}`;
    const cleanupStaleBootstrapRootsCommand =
      "now_ms=$(($(date +%s) * 1000)); " +
      `for candidate in ${SERVER_ROOT_SHELL}/.bootstrap-*; do ` +
      '[ -d "$candidate" ] || continue; ' +
      "name=${candidate##*/}; " +
      "created_ms=${name##*-}; " +
      'case "$created_ms" in ""|*[!0-9]*) continue ;; esac; ' +
      "age_ms=$((now_ms - created_ms)); " +
      `[ "$age_ms" -le ${STALE_BOOTSTRAP_AGE_MS} ] || rm -rf -- "$candidate"; ` +
      "done";
    const prepareBootstrapRoot = async (): Promise<void> => {
      const result = await collectCommand(
        await backend.exec(
          // Cause: when Controller is force-killed during SFTP/upload, neither JS catch nor remote EXIT trap
          // runs, leaving tens of MiB of partial packages in Server root forever. Next install reclaims only
          // private staging dirs with a valid epoch suffix older than 30 minutes; fresh concurrent ops and unknown dirs are preserved.
          `${cleanupStaleBootstrapRootsCommand} && rm -rf ${bootstrapRootShell} && mkdir -p ${bootstrapRootShell}`,
        ),
      );
      if (result.exitCode !== 0) {
        throw new Error(result.stderr.trim() || "Source Server bootstrap staging failed");
      }
    };
    // Cause: after switching to full archive in R3, Desktop upload was used unconditionally, making
    // remote-download saved in the SSH form a no-op. Branch only on where the archive is fetched; both paths converge on the same installer.
    const remoteDownload =
      target.kind === "ssh" &&
      normalizeRemoteAssetInstallMode(target.assetInstallMode) === "remote-download" &&
      // Cause: dev resolver already pins a local archive for this run; following Profile preference would
      // replace the bootstrap artifact with a same-version CDN release. Explicit local path takes precedence.
      !release.localArchivePath;
    if (remoteDownload) {
      context.onLog?.({
        phase: "download",
        message: `Downloading Source Server ${release.version} on remote host`,
      });
      const downloadCommand = await buildSourceServerReleaseDownloadCommand({
        backend,
        release,
        remoteArchive,
        onLog: (message) => context.onLog?.({ phase: "download", message }),
      });
      await prepareBootstrapRoot();
      const downloadResult = await collectCommand(await backend.exec(downloadCommand), (line) => {
        if (/^download progress:/iu.test(line.trim()))
          context.onLog?.({ phase: "download", message: line.trim() });
      });
      if (downloadResult.exitCode !== 0) {
        await collectCommand(await backend.exec(cleanupCommand)).catch(() => undefined);
        throw new Error(
          downloadResult.stderr.trim() || "Remote Source Server archive download failed",
        );
      }
    } else {
      if (!release.localArchivePath) {
        throw new Error("Source Server local archive is unavailable for upload");
      }
      // Cause: the local download-and-upload path previously skipped tar preflight, uploading the full archive
      // before failing at remote extraction; the old prompt also wrongly suggested switching to local upload, which still needs tar.
      context.onLog?.({
        phase: "preflight",
        message: "Checking remote installation prerequisites",
      });
      await detectRemoteTarTool(backend, {
        log: (message) => context.onLog?.({ phase: "preflight", message: String(message) }),
      });
      await prepareBootstrapRoot();
      context.onLog?.({
        phase: "upload",
        message: `Uploading Source Server ${release.version}`,
      });
      const uploadStartedAt = Date.now();
      try {
        await backend.upload(release.localArchivePath, remoteArchive, {
          signal: context.signal,
          onProgress: ({ uploadedBytes, totalBytes }) =>
            context.onLog?.({
              phase: "upload",
              message: `upload progress: ${(totalBytes > 0 ? (uploadedBytes / totalBytes) * 100 : 0).toFixed(1)}% (${(uploadedBytes / 1048576).toFixed(1)}/${(totalBytes / 1048576).toFixed(1)} MB, ${(uploadedBytes / 1048576 / Math.max(0.001, (Date.now() - uploadStartedAt) / 1000)).toFixed(2)} MB/s)`,
              progress: totalBytes > 0 ? uploadedBytes / totalBytes : 0,
            }),
        });
      } catch (error) {
        await collectCommand(await backend.exec(cleanupCommand)).catch(() => undefined);
        throw error;
      }
    }
    context.onLog?.({ phase: "extract", message: INSTALL_PROGRESS_MESSAGES.extract });
    const command = [
      "set -eu",
      // Cause: when running-task guard made update exit non-zero, `&& rm` never ran, leaving remote
      // archive and bootstrap staging behind. EXIT trap covers success, guard, extraction failure, and interrupts.
      `trap ${quoteShellArg(cleanupCommand)} EXIT`,
      // Cause: hardened/minimal servers often mount /tmp as noexec or a tiny tmpfs. Moving only the extract dir
      // to Server root still wrote the 75MB archive to /tmp first, failing with EPIPE at 90% upload when /tmp filled.
      // Both the archive and executable bootstrap must live inside the same private Server staging root.
      `rm -rf ${bootstrapDirShell}`,
      `mkdir -p ${bootstrapDirShell}`,
      `tar -xzf ${remoteArchiveShell} -C ${bootstrapDirShell} --strip-components=1`,
      // Cause: update now restarts the full daemon; without passing existing transport capability boundaries to
      // the target bootstrap CLI, WSL/Docker would mistakenly try to register an unavailable systemd user service on handoff.
      `${this.kind === "ssh" ? "" : "PIXCODE_SERVER_SKIP_SERVICE_REGISTRATION=1 "}${bootstrapDirShell}/bin/pixcode update --from-archive ${remoteArchiveShell}${options.force ? " --force" : ""}${options.allowDowngrade ? " --allow-downgrade" : ""} --server-root ${SERVER_ROOT_SHELL} --json --progress --prepare-credentials`,
    ].join(" && ");
    // After upload finishes, the command still extracts, verifies the full tree, and swaps the daemon; consume phases live instead of waiting for exit.
    const result = await collectCommand(await backend.exec(command), (line) => {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        return;
      }
      const event = sourceServerInstallProgressSchema.safeParse(value);
      if (event.success) {
        context.onLog?.({
          phase: event.data.phase,
          message: INSTALL_PROGRESS_MESSAGES[event.data.phase],
        });
      }
    });
    if (result.exitCode !== 0) {
      throw createServerCommandError(result, "Source Server archive installation failed");
    }
    const response = readLastJsonLine(result.stdout);
    if (response.ok === false || response.applied !== true) {
      throw new Error("Source Server archive installation did not apply the release");
    }
    context.onLog?.({
      phase: "install",
      message: `Source Server ${release.version} installed`,
    });
  }

  public async ensureDaemon(
    target: RemoteTarget,
    context: TransportContext,
    options: SourceServerEnsureDaemonOptions = {},
  ): Promise<SourceServerIngressInfo> {
    throwIfAborted(context.signal);
    let status = options.observedStatus;
    const observedReady =
      status?.state === "ready" && Number.isInteger(status.port) && (status.port as number) > 0;
    if (!observedReady) {
      context.onLog?.({ phase: "daemon", message: "Starting Source Server" });
      const result = await this.exec(
        target,
        ["serve", "--daemon", "--json", "--prepare-credentials"],
        context,
      );
      if (result.exitCode !== 0) {
        // Cause: Server CLI --json errors are written to stdout while Node runtime warnings go to stderr.
        // Old logic only read stderr, showing SQLite warnings to the user as the connection root cause.
        const message =
          (readStructuredCommandError(result.stdout) ?? result.stderr.trim()) ||
          "Source Server daemon failed to start";
        // CLI failure messages append Core's failure reason; use the code already carried by the CLI's first sentence instead of letting detail text reclassify it.
        const code = readStructuredCommandCode(result.stdout);
        throw code ? new SourceServerTransportOperationError(message, code) : new Error(message);
      }
      status = readLastJsonLine(result.stdout) as SourceServerProbeResult["daemonStatus"];
    }
    // Cause: running serve --daemon again right after probe confirmed ready wasted another remote round-trip,
    // pushing cold starts past the 10s budget. Ready status reuses only the port; ingress token is still read fresh each time.
    if (!status) throw new Error("Source Server daemon status is unavailable");
    const port = status.port;
    if (!Number.isInteger(port) || (port as number) <= 0) {
      throw new Error("Source Server daemon did not report a valid ingress port");
    }
    // Cause: when reusing a daemon already confirmed ready by probe, printing "started in detached fallback mode"
    // via serviceRegistered made logs look like a new instance was started on every connection.
    // Report the startup mode only when serve --daemon was actually executed in this call.
    if (observedReady) {
      context.onLog?.({ phase: "daemon", message: "Reusing running Source Server" });
    } else if (status.serviceRegistered === false) {
      // Cause: when systemd loading fails and CLI falls back, the reason is only in serviceFallbackReason from this output;
      // without logging it, users and diagnostics cannot see why the OS user service was skipped. Redaction is handled by the connection log.
      const fallbackReason =
        typeof status.serviceFallbackReason === "string" ? status.serviceFallbackReason.trim() : "";
      context.onLog?.({
        phase: "daemon",
        message: `Source Server started in detached fallback mode for this remote environment${fallbackReason ? ` (${fallbackReason})` : ""}`,
      });
    } else if (status.serviceRegistered === true) {
      context.onLog?.({
        phase: "daemon",
        message: "Source Server registered with the remote OS user service manager",
      });
    }
    const backend = await this.getBackend(target);
    const ingressToken = (
      await backend.readFile(`${SERVER_ROOT_READ_PATH}/run/ingress-token`)
    ).trim();
    if (!ingressToken) throw new Error("Source Server ingress token is missing");
    return {
      port: port as number,
      ingressToken,
      ...(observedReady ? { reusedProbeStatus: true } : {}),
    };
  }

  public async openChannel(
    target: RemoteTarget,
    ingress: SourceServerIngressInfo,
    context: TransportContext,
  ): Promise<Duplex> {
    throwIfAborted(context.signal);
    const backend = (await this.getBackend(target)) as DirectChannelBackend;
    if (this.kind === "ssh" && backend.openDirectTcpChannel) {
      try {
        return await backend.openDirectTcpChannel(ingress.port);
      } catch (error) {
        context.onLog?.({
          phase: "channel",
          message: `SSH direct-tcpip unavailable; using proxy-stdio (${error instanceof Error ? error.message : String(error)})`,
        });
      }
    }
    return duplexFromStdio(
      await backend.exec(
        `${SERVER_BIN_SHELL} server proxy-stdio --server-root ${SERVER_ROOT_SHELL}`,
      ),
    );
  }

  public async exec(
    target: RemoteTarget,
    argv: string[],
    context: TransportContext,
  ): Promise<RemoteExecResult> {
    throwIfAborted(context.signal);
    const backend = await this.getBackend(target);
    const hasServerRoot = argv.includes("--server-root");
    // `restart` re-executes serve --daemon on the remote and must likewise stay in detached fallback (R2 §8.1).
    const startsDaemon =
      (argv[0] === "serve" && argv.includes("--daemon")) || argv[0] === "restart";
    const daemonEnvironment =
      this.kind !== "ssh" && startsDaemon ? "PIXCODE_SERVER_SKIP_SERVICE_REGISTRATION=1 " : "";
    const command = [
      // Cause: WSL/Docker lack a stable user-level service manager; using the SSH command would attempt
      // to register a systemd user service and fail in common environments. Both must explicitly enter detached fallback.
      `${daemonEnvironment}${SERVER_BIN_SHELL}`,
      ...argv.map(quoteShellArg),
      ...(hasServerRoot ? [] : ["--server-root", SERVER_ROOT_SHELL]),
    ].join(" ");
    return await collectCommand(await backend.exec(command));
  }

  public dispose(): void {
    for (const backend of this.backendPromises) {
      void backend.then(
        (resolved) => resolved.dispose(),
        () => undefined,
      );
    }
    this.backendPromises.clear();
  }

  public cancel(target: RemoteTarget): void {
    if (target.kind !== this.kind) return;
    const key = target as object;
    const backend = this.backends.get(key);
    if (!backend) return;
    // Cause: startup 10s timeout previously only rejected the outer Promise while the SSH handshake kept running,
    // registering the Source online if it arrived late. Remove this target's backend cleanly so manual retries can create a new transport.
    this.backends.delete(key);
    this.backendPromises.delete(backend);
    void backend.then(
      (resolved) => resolved.dispose(),
      () => undefined,
    );
  }

  private async getBackend(target: RemoteTarget): Promise<IRemoteBackend> {
    if (target.kind !== this.kind) {
      throw new Error(`Transport ${this.kind} cannot handle target ${target.kind}`);
    }
    const key = target as object;
    let backend = this.backends.get(key);
    if (!backend) {
      backend = this.createBackend(target);
      this.backends.set(key, backend);
      this.backendPromises.add(backend);
    }
    return await backend;
  }
}

export function createSourceServerTransportAdapter(
  kind: "ssh" | "wsl" | "docker",
  options: CreateSourceServerTransportAdapterOptions = {},
): SourceServerTransportAdapter {
  return new BackendSourceServerTransportAdapter(
    kind,
    options.createBackend ?? createRemoteBackend,
  );
}
