import { watch, type FSWatcher } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import type { ProviderConfigLayerSnapshot, ProviderSource } from "@pixcode/provider";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import {
  decodePixCodeBuiltinRelease,
  encodePixCodeBuiltinRelease,
  serializePixCodeBuiltinRelease,
  type PixCodeBuiltinRelease,
} from "./pixcode-builtin-release.js";

export interface NodePixCodeBuiltinProviderConfigSourceOptions {
  readonly bundledFilePath: string;
  readonly activeFilePath?: string;
  readonly watch?: boolean;
}

export type ApplyPixCodeBuiltinReleaseResult = "updated" | "unchanged" | "stale";

/** Bundled, Active/LKG, and Remote share the same Release format and are published as the Config Snapshot. */
export class NodePixCodeBuiltinProviderConfigSource implements ProviderSource<ProviderConfigLayerSnapshot> {
  readonly #bundledFilePath: string;
  readonly #activeFilePath: string;
  readonly #sourceKey: string;
  readonly #watchEnabled: boolean;
  readonly #listeners = new Set<(reason: string) => void>();
  #watcher: FSWatcher | null = null;
  #observedSignature: string | null = null;
  #watchRefresh = Promise.resolve();
  #disposed = false;

  constructor(options: NodePixCodeBuiltinProviderConfigSourceOptions) {
    const bundledFilePath = options.bundledFilePath.trim();
    if (!bundledFilePath) throw new Error("PixCode Built-in bundledFilePath cannot be empty");
    this.#bundledFilePath = bundledFilePath;
    this.#activeFilePath = options.activeFilePath?.trim() || bundledFilePath;
    // Legacy identifier used only the release revision, causing different endpoints with the same revision to wrongly reuse the previous source in the Registry.
    // The Active path already includes the normalized endpoint isolation scope; Workers receive the same path without assembling account facts separately.
    this.#sourceKey = createHash("sha256").update(resolve(this.#activeFilePath)).digest("hex");
    this.#watchEnabled = options.watch !== false;
  }

  get activeFilePath(): string {
    return this.#activeFilePath;
  }

  async read(): Promise<ProviderConfigLayerSnapshot> {
    this.#assertNotDisposed();
    let release: PixCodeBuiltinRelease;
    try {
      await this.#ensureWatcher();
      release = await withFileLock(this.#activeFilePath, () => this.#readAndMaterializeLocked());
    } catch {
      // Active is only a discardable cache; directory lock, watcher, or atomic materialization failures must not block
      // the Bundled baseline. Bypass Active when the cache boundary is unavailable; invalid Bundled still throws here.
      release = selectReleaseCandidate(
        await readBundledReleaseCandidate(this.#bundledFilePath),
        null,
      );
    }
    this.#observedSignature ??= signatureOf(release);
    return snapshotFromRelease(release, this.#sourceKey);
  }

  async applyRemoteRelease(
    release: PixCodeBuiltinRelease,
  ): Promise<ApplyPixCodeBuiltinReleaseResult> {
    this.#assertNotDisposed();
    await this.#ensureWatcher();
    const result = await withFileLock(this.#activeFilePath, async () => {
      this.#assertNotDisposed();
      const current = await this.#readAndMaterializeLocked();
      this.#assertNotDisposed();
      if (release.revision < current.revision) return "stale" as const;
      if (release.revision === current.revision) {
        if (serializePixCodeBuiltinRelease(release) === serializePixCodeBuiltinRelease(current)) {
          return "unchanged" as const;
        }
        throw new Error(`PixCode Built-in revision ${release.revision} has mismatched content`);
      }
      await this.#writeActiveLocked(release);
      this.#observedSignature = signatureOf(release);
      return "updated" as const;
    });
    if (result === "updated" && !this.#disposed) this.#emit("remote-updated");
    return result;
  }

  onDidChange(listener: (reason: string) => void): () => void {
    this.#assertNotDisposed();
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#watcher?.close();
    this.#watcher = null;
    this.#listeners.clear();
  }

  async #readAndMaterializeLocked(): Promise<PixCodeBuiltinRelease> {
    const [bundled, active] = await Promise.all([
      readBundledReleaseCandidate(this.#bundledFilePath),
      this.#activeFilePath === this.#bundledFilePath
        ? Promise.resolve(null)
        : readReleaseCandidate(this.#activeFilePath),
    ]);
    const selected = selectReleaseCandidate(bundled, active);
    if (this.#activeFilePath !== this.#bundledFilePath) {
      const activeSignature = active?.release ? signatureOf(active.release) : null;
      if (activeSignature !== signatureOf(selected)) await this.#writeActiveLocked(selected);
    }
    return selected;
  }

  async #writeActiveLocked(release: PixCodeBuiltinRelease): Promise<void> {
    this.#assertNotDisposed();
    await atomicWritePrivateTextFile(
      this.#activeFilePath,
      JSON.stringify(encodePixCodeBuiltinRelease(release), null, 2),
    );
  }

  async #ensureWatcher(): Promise<void> {
    await mkdir(dirname(this.#activeFilePath), { recursive: true });
    if (!this.#watchEnabled || this.#watcher || this.#disposed) return;
    const target = basename(this.#activeFilePath);
    this.#watcher = watch(dirname(this.#activeFilePath), (_eventType, fileName) => {
      if (fileName === null || fileName.toString() === target) this.#scheduleWatchRefresh();
    });
    this.#watcher.on("error", () => this.#emit("watch-error"));
  }

  #scheduleWatchRefresh(): void {
    this.#watchRefresh = this.#watchRefresh.then(async () => {
      if (this.#disposed) return;
      try {
        const release = await withFileLock(this.#activeFilePath, () =>
          this.#readAndMaterializeLocked(),
        );
        const signature = signatureOf(release);
        if (this.#disposed || signature === this.#observedSignature) return;
        this.#observedSignature = signature;
        this.#emit("file-changed");
      } catch {
        this.#emit("watch-error");
      }
    });
  }

  #emit(reason: string): void {
    if (this.#disposed) return;
    for (const listener of this.#listeners) listener(reason);
  }

  #assertNotDisposed(): void {
    if (this.#disposed) throw new Error("NodePixCodeBuiltinProviderConfigSource is disposed");
  }
}

export function createNodePixCodeBuiltinProviderConfigSource(
  options: NodePixCodeBuiltinProviderConfigSourceOptions,
): NodePixCodeBuiltinProviderConfigSource {
  return new NodePixCodeBuiltinProviderConfigSource(options);
}

interface ReleaseCandidate {
  readonly release?: PixCodeBuiltinRelease;
  readonly error?: unknown;
}

/**
 * Root cause: Remote Core previously materialized the embedded Bundled config to `runtime/provider/bundled` only at startup;
 * if that directory and Endpoint Active were deleted at runtime, every read hit two ENOENTs and Provisioning
 * sync kept failing until Core restarted. Bundled is immutable during a process lifetime (upgrades require exiting the old process),
 * so remember the latest valid parsed Bundled release by path as a fallback only when the file is missing, then rebuild Active from
 * the selected candidate as usual. Never write back to the Bundled path: Desktop's Bundled lives in read-only installation assets.
 * Stored in module-level cache rather than instance fields because Endpoint switching creates a new Source instance that must still see the same baseline.
 * When Workers read Host's Active as Bundled, this is equivalent to the latest successfully read LKG.
 */
const lastValidBundledReleaseByPath = new Map<string, PixCodeBuiltinRelease>();

async function readBundledReleaseCandidate(filePath: string): Promise<ReleaseCandidate> {
  const key = resolve(filePath);
  const candidate = await readReleaseCandidate(filePath);
  if (candidate.release) {
    lastValidBundledReleaseByPath.set(key, candidate.release);
    return candidate;
  }
  const baseline = isFileNotFound(candidate.error)
    ? lastValidBundledReleaseByPath.get(key)
    : undefined;
  return baseline ? { release: baseline } : candidate;
}

async function readReleaseCandidate(filePath: string): Promise<ReleaseCandidate> {
  try {
    return { release: decodePixCodeBuiltinRelease(JSON.parse(await readFile(filePath, "utf8"))) };
  } catch (error) {
    // Root cause: ENOENT previously returned null directly, leaving AggregateError's error list empty when both files were missing
    // so logs only showed "unavailable" without paths. Missing is also an invalid candidate; preserve the original error for aggregate reporting.
    return { error };
  }
}

function selectReleaseCandidate(
  bundled: ReleaseCandidate | null,
  active: ReleaseCandidate | null,
): PixCodeBuiltinRelease {
  if (
    bundled?.release &&
    active?.release &&
    bundled.release.revision === active.release.revision &&
    serializePixCodeBuiltinRelease(bundled.release) !==
      serializePixCodeBuiltinRelease(active.release)
  ) {
    // Same-revision conflict indicates stale Active cache and must not prevent trusted Bundled from starting.
    // Returning Bundled lets the caller atomically replace Active when writable.
    return bundled.release;
  }
  const valid = [bundled?.release, active?.release].filter(
    (candidate): candidate is PixCodeBuiltinRelease => candidate !== undefined,
  );
  if (valid.length === 0) {
    throw new AggregateError(
      [bundled?.error, active?.error].filter((error) => error !== undefined),
      "Neither Bundled nor Active PixCode Built-in Release is available",
    );
  }
  return valid.reduce((newest, candidate) =>
    candidate.revision > newest.revision ? candidate : newest,
  );
}

function snapshotFromRelease(
  release: PixCodeBuiltinRelease,
  sourceKey: string,
): ProviderConfigLayerSnapshot {
  return Object.freeze({
    revision: `pixcode-builtin:${release.revision}:${sourceKey}`,
    providers: release.config.providers,
    providerTemplates: release.config.providerTemplates,
    models: release.config.modelConfigRules,
  });
}

function signatureOf(release: PixCodeBuiltinRelease): string {
  return `${release.revision}:${serializePixCodeBuiltinRelease(release)}`;
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
