import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import type { NodePixCodeBuiltinProviderConfigSource } from "./pixcode-builtin-provider-config-source.js";
import type { PixCodeBuiltinDownloadResult } from "./pixcode-builtin-download.js";

const HOUR_MS = 60 * 60 * 1_000;
// Scheduled checks run every 60 seconds, so phase lands slightly before due time; without tolerance a 1-minute interval degrades to every 2 minutes.
const DUE_TOLERANCE_MS = 5_000;
// Skip CDN when the delivered URL is unchanged, but still re-download hourly as a fallback in case the target file was replaced in place.
const RELEASE_REDOWNLOAD_INTERVAL_MS = HOUR_MS;

export type PixCodeBuiltinRefreshResult =
  | "updated"
  | "unchanged"
  | "stale"
  | "missing"
  | "skipped"
  | "disposed";

export interface PixCodeBuiltinFetchReleaseOptions {
  /** When the first-hop URL equals this value, the downloader skips the CDN request. */
  readonly reuseUrl?: string;
}

export interface PixCodeBuiltinRemoteSynchronizerOptions {
  readonly source: NodePixCodeBuiltinProviderConfigSource;
  readonly controlFilePath: string;
  readonly resolveEndpointKey: () => string | Promise<string>;
  readonly fetchRelease: (
    endpointKey: string,
    signal: AbortSignal,
    options: PixCodeBuiltinFetchReleaseOptions,
  ) => Promise<PixCodeBuiltinDownloadResult>;
  readonly onRefreshResult?: (event: PixCodeBuiltinRefreshEvent) => void;
  readonly now?: () => number;
  readonly leaseDurationMs?: number;
  readonly failureBaseDelayMs?: number;
  readonly failureMaxDelayMs?: number;
}

export interface PixCodeBuiltinRefreshEvent {
  readonly result: PixCodeBuiltinRefreshResult;
  readonly reason?: "lease-held" | "not-due" | "endpoint-changed" | "release-url-unchanged";
  readonly revision?: number;
}

interface RefreshControl {
  readonly schemaVersion: 1;
  readonly endpointKey: string;
  readonly leaseId?: string;
  readonly leaseUntil: number;
  readonly nextEligibleAt: number;
  readonly failureCount: number;
  /** Last successfully downloaded CDN URL and timestamp; when absent the next round downloads on demand, not used for revision checks. */
  readonly releaseUrl?: string;
  readonly releaseDownloadedAt?: number;
}

type ReleaseRecord = Pick<RefreshControl, "releaseUrl" | "releaseDownloadedAt">;

/** On success, `release === undefined` preserves the previous download record, while `null` means the server revoked the URL. */
type LeaseOutcome =
  | {
      readonly kind: "success";
      readonly startedAt: number;
      readonly intervalMs: number;
      readonly release?: { readonly url: string; readonly downloadedAt: number } | null;
    }
  | { readonly kind: "failure" }
  | { readonly kind: "cancelled" };

/** Shared Environment control file coalesces multi-process refreshes; no file lock is held during network requests. */
export class PixCodeBuiltinRemoteSynchronizer {
  readonly #options: PixCodeBuiltinRemoteSynchronizerOptions;
  readonly #now: () => number;
  #inFlight: {
    readonly promise: Promise<PixCodeBuiltinRefreshResult>;
    readonly force: boolean;
  } | null = null;
  #queuedForce: Promise<PixCodeBuiltinRefreshResult> | null = null;
  #disposed = false;
  #abortController: AbortController | null = null;

  constructor(options: PixCodeBuiltinRemoteSynchronizerOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  refresh(options: { readonly force?: boolean } = {}): Promise<PixCodeBuiltinRefreshResult> {
    if (this.#disposed) return Promise.resolve("disposed");
    const force = options.force === true;
    const inFlight = this.#inFlight;
    if (inFlight && (!force || inFlight.force)) return inFlight.promise;
    if (inFlight) {
      // Root cause: `force` previously reused the in-flight normal refresh, which may skip CDN via URL reuse,
      // so manual refresh did not actually re-download. Wait for it to finish and run one forced refresh, shared by concurrent force calls.
      const runQueued = () => {
        this.#queuedForce = null;
        return this.refresh({ force: true });
      };
      this.#queuedForce ??= inFlight.promise.then(runQueued, runQueued);
      return this.#queuedForce;
    }
    const controller = new AbortController();
    this.#abortController = controller;
    const promise = this.#refresh(force, controller.signal).finally(() => {
      if (this.#inFlight?.promise === promise) {
        this.#inFlight = null;
        this.#abortController = null;
      }
    });
    this.#inFlight = { promise, force };
    return promise;
  }

  dispose(): void {
    this.#disposed = true;
    this.#abortController?.abort();
  }

  async #refresh(force: boolean, signal: AbortSignal): Promise<PixCodeBuiltinRefreshResult> {
    const endpointKey = (await this.#options.resolveEndpointKey()).trim();
    if (this.#disposed) return "disposed";
    if (!endpointKey) throw new Error("PixCode Built-in remote endpoint cannot be empty");
    const leaseId = randomUUID();
    const acquired = await withFileLock(this.#options.controlFilePath, async () => {
      const now = this.#now();
      const current = await readControl(this.#options.controlFilePath);
      const sameEndpoint = current.endpointKey === endpointKey;
      if (sameEndpoint && current.leaseUntil > now) return "lease-held" as const;
      if (!force && sameEndpoint && current.nextEligibleAt - DUE_TOLERANCE_MS > now)
        return "not-due" as const;
      const release = sameEndpoint ? releaseRecord(current) : {};
      await writeControl(this.#options.controlFilePath, {
        schemaVersion: 1,
        endpointKey,
        leaseId,
        leaseUntil: now + (this.#options.leaseDurationMs ?? 30_000),
        nextEligibleAt: sameEndpoint ? current.nextEligibleAt : 0,
        failureCount: sameEndpoint ? current.failureCount : 0,
        ...release,
      });
      // Manual `force` is for troubleshooting and immediate activation and must genuinely re-download from CDN.
      // Root cause: fallback re-download previously had no tolerance while round start and last download came from the same timer phase;
      // hourly due rounds arrived slightly before 1h and reused the URL, delaying another hour. Share the same tolerance for both due checks.
      const reusable =
        !force &&
        release.releaseUrl !== undefined &&
        release.releaseDownloadedAt !== undefined &&
        release.releaseDownloadedAt + RELEASE_REDOWNLOAD_INTERVAL_MS - DUE_TOLERANCE_MS > now;
      return { startedAt: now, reuseUrl: reusable ? release.releaseUrl : undefined };
    });
    if (typeof acquired === "string") {
      this.#report({ result: "skipped", reason: acquired });
      return "skipped";
    }

    try {
      signal.throwIfAborted();
      const fetched = await this.#options.fetchRelease(
        endpointKey,
        signal,
        acquired.reuseUrl ? { reuseUrl: acquired.reuseUrl } : {},
      );
      if (this.#disposed) {
        await this.#finishLease(endpointKey, leaseId, { kind: "cancelled" });
        return "disposed";
      }
      const currentEndpointKey = (await this.#options.resolveEndpointKey()).trim();
      signal.throwIfAborted();
      const success = { kind: "success", startedAt: acquired.startedAt } as const;
      if (currentEndpointKey !== endpointKey) {
        await this.#finishLease(endpointKey, leaseId, {
          ...success,
          intervalMs: fetched.refreshIntervalMs,
        });
        this.#report({ result: "skipped", reason: "endpoint-changed" });
        return "skipped";
      }
      if (fetched.kind === "not-modified") {
        await this.#finishLease(endpointKey, leaseId, {
          ...success,
          intervalMs: fetched.refreshIntervalMs,
        });
        this.#report({ result: "unchanged", reason: "release-url-unchanged" });
        return "unchanged";
      }
      if (fetched.kind === "missing") {
        await this.#finishLease(endpointKey, leaseId, {
          ...success,
          intervalMs: fetched.refreshIntervalMs,
          release: null,
        });
        this.#report({ result: "missing" });
        return "missing";
      }
      const result = await this.#options.source.applyRemoteRelease(fetched.release);
      await this.#finishLease(endpointKey, leaseId, {
        ...success,
        intervalMs: fetched.refreshIntervalMs,
        release: { url: fetched.url, downloadedAt: acquired.startedAt },
      });
      this.#report({ result, revision: fetched.release.revision });
      return result;
    } catch (error) {
      await this.#finishLease(endpointKey, leaseId, {
        kind: this.#disposed ? "cancelled" : "failure",
      });
      if (this.#disposed) return "disposed";
      throw error;
    }
  }

  #report(event: PixCodeBuiltinRefreshEvent): void {
    if (this.#disposed) return;
    try {
      this.#options.onRefreshResult?.(event);
    } catch {
      /* Logging errors must not turn a successful apply into a download failure. */
    }
  }

  async #finishLease(endpointKey: string, leaseId: string, outcome: LeaseOutcome): Promise<void> {
    await withFileLock(this.#options.controlFilePath, async () => {
      const current = await readControl(this.#options.controlFilePath);
      if (current.endpointKey !== endpointKey || current.leaseId !== leaseId) return;
      const now = this.#now();
      const failureCount =
        outcome.kind === "cancelled"
          ? current.failureCount
          : outcome.kind === "success"
            ? 0
            : current.failureCount + 1;
      // Success counts from round start so the next round stays in phase; failure still backs off exponentially by minutes from completion time.
      const nextEligibleAt =
        outcome.kind === "success"
          ? outcome.startedAt + outcome.intervalMs
          : outcome.kind === "cancelled"
            ? now
            : now +
              Math.min(
                (this.#options.failureBaseDelayMs ?? 60_000) * 2 ** Math.max(0, failureCount - 1),
                this.#options.failureMaxDelayMs ?? HOUR_MS,
              );
      const release =
        outcome.kind === "success" && outcome.release !== undefined
          ? outcome.release
            ? { releaseUrl: outcome.release.url, releaseDownloadedAt: outcome.release.downloadedAt }
            : {}
          : releaseRecord(current);
      await writeControl(this.#options.controlFilePath, {
        schemaVersion: 1,
        endpointKey,
        leaseUntil: 0,
        nextEligibleAt,
        failureCount,
        ...release,
      });
    });
  }
}

function releaseRecord(control: RefreshControl): ReleaseRecord {
  return control.releaseUrl !== undefined && control.releaseDownloadedAt !== undefined
    ? { releaseUrl: control.releaseUrl, releaseDownloadedAt: control.releaseDownloadedAt }
    : {};
}

async function readControl(filePath: string): Promise<RefreshControl> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) return emptyControl();
    throw error;
  }
  try {
    const input = JSON.parse(raw) as unknown;
    return isRefreshControl(input) ? input : emptyControl();
  } catch {
    // The control file is not business state; rebuild corrupted content left by a crash inside the lock so refreshes are never permanently blocked.
    return emptyControl();
  }
}

function emptyControl(): RefreshControl {
  return { schemaVersion: 1, endpointKey: "", leaseUntil: 0, nextEligibleAt: 0, failureCount: 0 };
}

function writeControl(filePath: string, control: RefreshControl): Promise<void> {
  return atomicWritePrivateTextFile(filePath, JSON.stringify(control, null, 2));
}

function isRefreshControl(input: unknown): input is RefreshControl {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const value = input as Record<string, unknown>;
  return (
    value.schemaVersion === 1 &&
    typeof value.endpointKey === "string" &&
    (value.leaseId === undefined || typeof value.leaseId === "string") &&
    typeof value.leaseUntil === "number" &&
    typeof value.nextEligibleAt === "number" &&
    Number.isInteger(value.failureCount) &&
    (value.failureCount as number) >= 0 &&
    (value.releaseUrl === undefined || typeof value.releaseUrl === "string") &&
    (value.releaseDownloadedAt === undefined || typeof value.releaseDownloadedAt === "number")
  );
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
