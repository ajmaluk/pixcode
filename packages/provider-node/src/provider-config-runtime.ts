import {
  ProviderConfigService,
  type ProviderConfigLayerSnapshot,
  type ProviderConfigLayerUpdate,
} from "@pixcode/provider";
import { NodePixCodeBuiltinProviderConfigSource } from "./pixcode-builtin-provider-config-source.js";
import {
  EndpointScopedPixCodeBuiltinSource,
  type EndpointScopedPixCodeBuiltinSourceOptions,
} from "./endpoint-scoped-pixcode-builtin-source.js";
import {
  PixCodeBuiltinRemoteSynchronizer,
  type PixCodeBuiltinRemoteSynchronizerOptions,
  type PixCodeBuiltinRefreshResult,
} from "./pixcode-builtin-remote-synchronizer.js";
import {
  NodePersonalProviderConfigRepository,
  type PersonalProviderConfigRecoveryEvent,
} from "./personal-provider-config-repository.js";

export interface NodeProviderConfigRuntimeOptions {
  readonly pixcodeBuiltinFilePath: string;
  readonly pixcodeBuiltinActiveFilePath?: string;
  readonly pixcodeBuiltinRemote?: Omit<PixCodeBuiltinRemoteSynchronizerOptions, "source">;
  readonly pixcodeBuiltinEnvironment?: Omit<
    EndpointScopedPixCodeBuiltinSourceOptions,
    "bundledFilePath"
  >;
  readonly onPixCodeBuiltinRefreshError?: (error: unknown) => void;
  readonly onPersonalConfigRecovery?: (event: PersonalProviderConfigRecoveryEvent) => void;
  readonly onPersonalConfigPollingError?: (error: unknown) => void;
  readonly personalFilePath: string;
  readonly personalPollingIntervalMs?: number | false;
  readonly importLegacy?: (
    pixcodeBuiltin: ProviderConfigLayerSnapshot,
  ) => Promise<ProviderConfigLayerUpdate | null>;
  readonly watch?: boolean;
}

/** Assembles the shared PixCode Built-in/Personal Config runtime boundary within a single Node.js process. */
export class NodeProviderConfigRuntime {
  readonly configService: ProviderConfigService;
  readonly #pixcodeBuiltinSource:
    | NodePixCodeBuiltinProviderConfigSource
    | EndpointScopedPixCodeBuiltinSource;
  readonly #personalRepository: NodePersonalProviderConfigRepository;
  readonly #remoteSynchronizer?: PixCodeBuiltinRemoteSynchronizer;
  readonly #onRemoteRefreshError?: (error: unknown) => void;
  #startPromise: Promise<void> | null = null;
  #disposed = false;
  readonly #checkListeners = new Set<() => Promise<void>>();
  #checkTimer: ReturnType<typeof setInterval> | null = null;
  #checkInFlight: Promise<void> | null = null;

  constructor(options: NodeProviderConfigRuntimeOptions) {
    this.#pixcodeBuiltinSource = options.pixcodeBuiltinEnvironment
      ? new EndpointScopedPixCodeBuiltinSource({
          bundledFilePath: options.pixcodeBuiltinFilePath,
          ...options.pixcodeBuiltinEnvironment,
        })
      : new NodePixCodeBuiltinProviderConfigSource({
          bundledFilePath: options.pixcodeBuiltinFilePath,
          activeFilePath: options.pixcodeBuiltinActiveFilePath,
          watch: options.watch,
        });
    this.#remoteSynchronizer =
      options.pixcodeBuiltinRemote &&
      this.#pixcodeBuiltinSource instanceof NodePixCodeBuiltinProviderConfigSource
        ? new PixCodeBuiltinRemoteSynchronizer({
            source: this.#pixcodeBuiltinSource,
            ...options.pixcodeBuiltinRemote,
          })
        : undefined;
    this.#onRemoteRefreshError = options.onPixCodeBuiltinRefreshError;
    this.#personalRepository = new NodePersonalProviderConfigRepository({
      filePath: options.personalFilePath,
      onRecovery: options.onPersonalConfigRecovery,
      onPollingError: options.onPersonalConfigPollingError,
      pollingIntervalMs: options.personalPollingIntervalMs,
      ...(options.importLegacy
        ? {
            importLegacy: async () =>
              options.importLegacy!(await this.#pixcodeBuiltinSource.read()),
          }
        : {}),
    });
    this.configService = new ProviderConfigService({
      pixcodeBuiltinSource: this.#pixcodeBuiltinSource,
      personalRepository: this.#personalRepository,
    });
  }

  resolvePixCodeBuiltinActiveFilePath(): Promise<string> {
    return this.#pixcodeBuiltinSource instanceof NodePixCodeBuiltinProviderConfigSource
      ? Promise.resolve(this.#pixcodeBuiltinSource.activeFilePath)
      : this.#pixcodeBuiltinSource.resolveActiveFilePath();
  }

  get personalRepository(): import("@pixcode/provider").PersonalProviderConfigRepository {
    return this.#personalRepository;
  }

  /** Recovers unaligned dependencies in the same Environment periodic check without being blocked by download TTL or failures. */
  onDidCheckPixCodeBuiltin(listener: () => Promise<void>): () => void {
    this.#checkListeners.add(listener);
    return () => this.#checkListeners.delete(listener);
  }

  start(): Promise<void> {
    if (this.#disposed) throw new Error("NodeProviderConfigRuntime is disposed");
    if (this.#startPromise) return this.#startPromise;
    const startPromise = this.configService.read().then(() => {
      if (this.#disposed) return;
      void this.#checkBackground();
      // Managed Workers have neither download config nor recovery owners, so do not schedule periodic tasks.
      if (
        this.#remoteSynchronizer ||
        this.#pixcodeBuiltinSource instanceof EndpointScopedPixCodeBuiltinSource ||
        this.#checkListeners.size > 0
      ) {
        this.#checkTimer = setInterval(() => {
          void this.#checkBackground();
        }, 60_000);
        this.#checkTimer.unref?.();
      }
    });
    this.#startPromise = startPromise;
    void startPromise.catch(() => {
      if (this.#startPromise === startPromise) this.#startPromise = null;
    });
    return startPromise;
  }

  refreshPixCodeBuiltin(options?: {
    readonly force?: boolean;
  }): Promise<PixCodeBuiltinRefreshResult> {
    if (this.#disposed) return Promise.resolve("disposed");
    if (this.#pixcodeBuiltinSource instanceof EndpointScopedPixCodeBuiltinSource) {
      return this.#pixcodeBuiltinSource.refresh(options);
    }
    return this.#remoteSynchronizer?.refresh(options) ?? Promise.resolve("skipped");
  }

  #checkBackground(): Promise<void> {
    if (this.#disposed) return Promise.resolve();
    if (this.#checkInFlight) return this.#checkInFlight;
    const check = Promise.allSettled([
      this.refreshPixCodeBuiltin(),
      ...[...this.#checkListeners].map((listener) => Promise.resolve().then(listener)),
    ])
      .then((results) => {
        if (this.#disposed) return;
        for (const result of results)
          if (result.status === "rejected") this.#onRemoteRefreshError?.(result.reason);
      })
      .finally(() => {
        if (this.#checkInFlight === check) this.#checkInFlight = null;
      });
    this.#checkInFlight = check;
    return check;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    if (this.#checkTimer) clearInterval(this.#checkTimer);
    this.#checkTimer = null;
    this.#checkListeners.clear();
    this.#remoteSynchronizer?.dispose();
    this.configService.dispose();
    this.#personalRepository.dispose();
    this.#pixcodeBuiltinSource.dispose();
  }
}

export function createNodeProviderConfigRuntime(
  options: NodeProviderConfigRuntimeOptions,
): NodeProviderConfigRuntime {
  return new NodeProviderConfigRuntime(options);
}
