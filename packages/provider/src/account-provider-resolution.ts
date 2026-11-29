import {
  ProviderConfig,
  ProviderConfigMap,
  AccountAccessConfig,
  type ModelId,
  type ProviderId,
} from "./config/index.js";
import type {
  AccountProviderResolveInput,
  AccountProviderResolver,
} from "./account-provider-service.js";
import type {
  AccountProviderState,
  AccountProviderUnavailableReason,
} from "./account-provider-state.js";

export type AccountProviderConnectionResult = {
  /** Disallow reusing the previous snapshot after account/org identity changes; used only for this resolution round, not persisted in config. */
  readonly resetPrevious?: boolean;
  /** Derived execution entrypoints do not own independent entitlements; on publish they inherit the final entitlement of this parent Provider. */
  readonly entitlementSourceProviderId?: ProviderId;
  readonly current?: boolean;
  readonly connectionKey?: string;
  readonly effectiveAt?: number;
} & (
  | {
      readonly providerId: ProviderId;
      readonly status: "available" | "pending";
      readonly models?: readonly ModelId[];
    }
  | {
      readonly providerId: ProviderId;
      readonly status: "unavailable" | "unknown";
      /** Carried only when status === "unavailable"; unknown means the reason could not be determined in this round. */
      readonly unavailableReason?: AccountProviderUnavailableReason;
    }
);

export interface ResolveAccountProviderConfigsInput {
  readonly configuredProviders: ProviderConfigMap;
  readonly previousProviders: ProviderConfigMap;
  readonly connections: readonly AccountProviderConnectionResult[];
}

export type AccountProviderConnectionResolver = (
  input: Omit<AccountProviderResolveInput, "previousProviders">,
) => Promise<readonly AccountProviderConnectionResult[]>;

export function createAccountProviderConfigResolver(
  resolveConnections: AccountProviderConnectionResolver,
): AccountProviderResolver {
  return async (input) => {
    const connections = await resolveConnections({
      configRevision: input.configRevision,
      configuredProviders: input.configuredProviders,
      reasons: input.reasons ?? [],
    });
    const providers = resolveAccountProviderConfigs({
      configuredProviders: input.configuredProviders,
      previousProviders: input.previousProviders,
      connections,
    });
    const states: Record<string, AccountProviderState> = {};
    const connectionByProviderId = indexConnections(input.configuredProviders, connections);
    const resolveState = (connection: AccountProviderConnectionResult): AccountProviderState => {
      const existing = states[connection.providerId];
      if (existing) return existing;
      const previous = connection.resetPrevious
        ? undefined
        : input.previousStates?.[connection.providerId];
      const access = providers.get(connection.providerId)?.access;
      const sourceId = connection.entitlementSourceProviderId;
      const sourceConnection = sourceId ? connectionByProviderId.get(sourceId) : undefined;
      // Bug root cause: derived entrypoints previously consumed the parent's raw availability directly and treated unknown as unentitled,
      // while the parent reused last-known-good here, splitting Registry state in the same round. Derived state must read the parent's
      // final published facts after identity isolation and last-known-good instead of maintaining a second entitlement check.
      const inheritedState = sourceConnection ? resolveState(sourceConnection) : undefined;
      // On unknown, preserve only the previous display facts; current always comes from this round's selection so stale connections never resurrect.
      const unavailableReason = inheritedState
        ? inheritedState.unavailableReason
        : connection.status === "unknown" && previous
          ? previous.unavailableReason
          : connection.status === "unavailable"
            ? connection.unavailableReason
            : undefined;
      const availability = inheritedState
        ? inheritedState.entitled
          ? "available"
          : "unavailable"
        : connection.status === "unknown" && previous
          ? previous.availability
          : connection.status;
      const state = Object.freeze({
        ...(connection.status === "unknown" && !inheritedState ? previous : {}),
        availability,
        entitled: access?.type === "account" && access.entitled === true,
        ...(unavailableReason === undefined ? {} : { unavailableReason }),
        ...(connection.current === undefined ? {} : { current: connection.current }),
        connectionKey: connection.connectionKey,
        ...(connection.effectiveAt === undefined ? {} : { effectiveAt: connection.effectiveAt }),
      });
      states[connection.providerId] = state;
      return state;
    };
    for (const connection of connections) resolveState(connection);
    return Object.freeze({ providers, states: Object.freeze(states) });
  };
}

/** Convert account connection results into the third-layer Account Provider Config used by the Registry. */
export function resolveAccountProviderConfigs(
  input: ResolveAccountProviderConfigsInput,
): ProviderConfigMap {
  const connectionByProviderId = indexConnections(input.configuredProviders, input.connections);
  const resolvedByProviderId = new Map<ProviderId, ProviderConfig>();
  const resolving = new Set<ProviderId>();
  const resolveProvider = (providerId: ProviderId): ProviderConfig | undefined => {
    const existing = resolvedByProviderId.get(providerId);
    if (existing) return existing;
    const configured = input.configuredProviders.get(providerId);
    if (!configured || configured.access?.type !== "account") return undefined;
    if (resolving.has(providerId)) {
      throw new Error(`Cycle detected in Account Provider entitlement inheritance: ${providerId}`);
    }
    resolving.add(providerId);
    const connection = connectionByProviderId.get(providerId) ?? {
      providerId,
      status: "unknown" as const,
    };
    let resolved: ProviderConfig;
    if (connection.entitlementSourceProviderId) {
      const source = resolveProvider(connection.entitlementSourceProviderId);
      // Derived entrypoints inherit only the parent's final Overlay for this round. Parent unknown has already applied
      // last-known-good in the regular branch above; when parent identity changes, resetPrevious clears old entitlements first so stale Teams cannot resurrect.
      resolved = createEntitlementOverlay(
        source?.access?.type === "account" && source.access.entitled === true,
      );
    } else if (connection.status === "available" || connection.status === "pending") {
      if (configured.access.mode === "start-plan") {
        resolved = new ProviderConfig({
          // Explicit empty models list is the authoritative result for this round; do not keep stale allowlists.
          access: new AccountAccessConfig({ entitled: connection.status === "available" }),
          builtinModelIds: normalizeModelIds(connection.models),
        });
      } else {
        resolved = createEntitlementOverlay(connection.status === "available");
      }
    } else if (connection.status === "unavailable") {
      resolved = createEntitlementOverlay(false);
    } else {
      resolved =
        (connection.resetPrevious ? undefined : input.previousProviders.get(providerId)) ??
        createEntitlementOverlay(false);
    }
    resolving.delete(providerId);
    resolvedByProviderId.set(providerId, resolved);
    return resolved;
  };

  const resolved: Array<readonly [ProviderId, ProviderConfig]> = [];
  for (const [providerId, configured] of input.configuredProviders.entries()) {
    if (configured.access?.type !== "account") continue;
    const provider = resolveProvider(providerId);
    if (provider) resolved.push([providerId, provider]);
  }
  return new ProviderConfigMap(resolved);
}

function createEntitlementOverlay(entitled: boolean): ProviderConfig {
  return new ProviderConfig({ access: new AccountAccessConfig({ entitled }) });
}

function indexConnections(
  configuredProviders: ProviderConfigMap,
  connections: readonly AccountProviderConnectionResult[],
): ReadonlyMap<ProviderId, AccountProviderConnectionResult> {
  const result = new Map<ProviderId, AccountProviderConnectionResult>();
  for (const connection of connections) {
    if (result.has(connection.providerId)) {
      throw new Error(`Duplicate Account Provider connection result: ${connection.providerId}`);
    }
    const configured = configuredProviders.get(connection.providerId);
    if (!configured) {
      throw new Error(
        `Account connection references unconfigured Provider: ${connection.providerId}`,
      );
    }
    if (!isAccountConstrainedProvider(configured)) {
      throw new Error(
        `Account connection references non-Account Provider: ${connection.providerId}`,
      );
    }
    const sourceId = connection.entitlementSourceProviderId;
    if (sourceId === connection.providerId) {
      throw new Error(
        `Account Provider cannot inherit entitlement from itself: ${connection.providerId}`,
      );
    }
    if (sourceId && !configuredProviders.get(sourceId)) {
      throw new Error(
        `Account Provider entitlement parent is not configured: ${connection.providerId} -> ${sourceId}`,
      );
    }
    result.set(connection.providerId, connection);
  }
  return result;
}

function isAccountConstrainedProvider(config: ProviderConfig): boolean {
  return config.access?.type === "account";
}

function normalizeModelIds(values: readonly ModelId[] | null | undefined): readonly ModelId[] {
  const result: ModelId[] = [];
  for (const value of values ?? []) {
    const modelId = value.trim();
    if (!modelId) continue;
    result.push(modelId);
  }
  return Object.freeze(result);
}
