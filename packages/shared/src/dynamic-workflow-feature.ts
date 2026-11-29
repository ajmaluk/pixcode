// ============================================================
// Dynamic Workflow rollout: server feature key value domain & client snapshot
// ============================================================
// Server `/api/v1/client/configs` delivers `data.configs.dynamicWorkflow.mode`.

// Only the shared value domain, normalization, and snapshot shape for all three layers
// (Host services, Desktop main, UI) live here; remote fetching, overrides, and delivery
// stay in their respective owners, with no requests made from `shared`.

export const DYNAMIC_WORKFLOW_MODES = ["disabled", "onDemand", "alwaysOn"] as const;
export type DynamicWorkflowMode = (typeof DYNAMIC_WORKFLOW_MODES)[number];

/**
 * Env var for local override. Semantics vary by build flavor and are rewritten or deleted by
 * Desktop main before forking Host (`buildHostProcessEnv` in `desktopRuntimeEnv.ts`), so Host
 * consumes the value without distinguishing its origin:
 *   - unpackaged dev: passes through valid developer shell values;
 *   - packaged preview: always writes `alwaysOn`, ignoring shell;
 *   - packaged production: deletes inherited value, never written.
 * Web/server Hosts without main read process env directly (ops/developer setting).
 */
export const PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV = "PIXCODE_DYNAMIC_WORKFLOW_MODE";

/**
 * Value when server responds successfully without the key or with an invalid value: `disabled`.
 * Removing the key on the server disables the rollout and must not reuse a stale snapshot.
 * Request failures do not take this path; see the next constant.
 */
export const DEFAULT_DYNAMIC_WORKFLOW_MODE: DynamicWorkflowMode = "disabled";

/**
 * Offered mode when fetching the rollout config fails (offline, API error, remote device
 * cannot reach server, read throws): `onDemand`.
 * Why distinguish from missing key: fetch failure does not indicate server intent; previously
 * treating it as `disabled` left offline-started Hosts with no workflow entrypoints until restart.
 * The feature is GA, so entrypoints remain available when unreadable.
 * Why `onDemand` instead of `alwaysOn`: `alwaysOn` registers 10 workflow tools on turn 1 of every
 * new session, consuming too much context; `onDemand` keeps entrypoints (`+` menu, `/` palette,
 * Automations page, Resume) visible while deferring model tool registration until `/workflow`,
 * Resume, or restoring a workflow session (see `launch.md` "On demand: activation").
 * Only a successful server response can turn off the default. User choice and local overrides still apply on top.
 */
export const DYNAMIC_WORKFLOW_MODE_ON_FETCH_FAILURE: DynamicWorkflowMode = "onDemand";

export function normalizeDynamicWorkflowMode(value: unknown): DynamicWorkflowMode | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return (DYNAMIC_WORKFLOW_MODES as readonly string[]).includes(trimmed)
    ? (trimmed as DynamicWorkflowMode)
    : undefined;
}

/**
 * Collapses "whether the feature is offered": both `onDemand` and `alwaysOn` are enabled—
 * `/workflow` in the palette, skills, the workflow tab in Automations, and Resume entrypoints are
 * present in both modes. The only difference is when model tools register (`launch.md` "On demand:
 * activation"), decided by CLI based on `mode` itself without involving this helper.
 */
export function isDynamicWorkflowModeEnabled(mode: DynamicWorkflowMode): boolean {
  return mode !== "disabled";
}

/** Snapshot source: for observability, distinguishing "server disabled" from "local override" in UI and logs. Describes only where the offer came from. */
export type DynamicWorkflowClientConfigSource = "remote" | "override" | "default";

/**
 * Rollout snapshot (`launch.md` "Gray release" / "The user's choice"). Two layers:
 *   - offer: server key or local override decides the default mode, stored in `offeredMode` (`disabled` is just a default);
 *   - effective: explicit user choice in settings always supersedes the offered mode, stored in `mode` / `enabled`.
 * Legacy consumers read `mode` / `enabled` for the effective value; settings page reads `offeredMode` for the "Default" label.
 */
export interface DynamicWorkflowClientConfig {
  /** Effective mode: user choice if set, otherwise `offeredMode`. */
  readonly mode: DynamicWorkflowMode;
  /** Equal to `isDynamicWorkflowModeEnabled(mode)`; stored explicitly so consumers do not duplicate the collapse rule. */
  readonly enabled: boolean;
  readonly source: DynamicWorkflowClientConfigSource;
  /** Mode offered by server (or local override): effective mode when user has not chosen, and the "Default" option in settings. */
  readonly offeredMode: DynamicWorkflowMode;
  /** Effective user choice; absence means follow the offered mode (unset or invalid value). */
  readonly userMode?: DynamicWorkflowMode;
}

export function createDynamicWorkflowClientConfig(
  offeredMode: DynamicWorkflowMode,
  source: DynamicWorkflowClientConfigSource,
): DynamicWorkflowClientConfig {
  return {
    mode: offeredMode,
    enabled: isDynamicWorkflowModeEnabled(offeredMode),
    source,
    offeredMode,
  };
}

/**
 * Reads the server-offered default mode from the snapshot (independent of user choice); settings row and
 * hub "Workflow settings" appear only when readable. `disabled` is also a valid default: the row still
 * appears with the "Default" label on "Off".
 *
 * Snapshots may come from an older Host without `offeredMode` (e.g. new UI / mobile remote bundle connecting
 * to an old desktop). Old Hosts do not honor user choices, so showing the settings row would write a no-op
 * setting; absent or unreadable `offeredMode` returns `undefined` (only Hosts that honor user choices emit it).
 */
export function readDynamicWorkflowOfferedMode(
  config: DynamicWorkflowClientConfig,
): DynamicWorkflowMode | undefined {
  return normalizeDynamicWorkflowMode(config.offeredMode);
}

/**
 * Sole implementation of "server provides default, user choice always wins" (`launch.md` "The user's choice"):
 *   - valid user choice supersedes the offered mode, even when offered is `disabled` (feature is GA, server only sets default);
 *   - absent or invalid value (legacy file, future version value) follows the offered mode.
 * Derived strictly from `offeredMode`, so re-applying to an already-applied snapshot overwrites rather than
 * stacking: Host latches the offer and re-applies the latest user choice on every use.
 */
export function applyDynamicWorkflowUserMode(
  config: DynamicWorkflowClientConfig,
  userMode: unknown,
): DynamicWorkflowClientConfig {
  const offer = createDynamicWorkflowClientConfig(config.offeredMode, config.source);
  const choice = normalizeDynamicWorkflowMode(userMode);
  if (!choice) return offer;
  return {
    ...offer,
    mode: choice,
    enabled: isDynamicWorkflowModeEnabled(choice),
    userMode: choice,
  };
}

/**
 * Pure function: collapses `configs.dynamicWorkflow` from the remote envelope and local override env var
 * into an offer, then applies the user choice.
 * Offer precedence: override > valid remote value > default. Server success omitting the key also resolves
 * to `disabled`—removing the key disables the feature and must not reuse a stale snapshot (same ruling as `desktopContextPromptRollout`).
 */
export function resolveDynamicWorkflowClientConfig(input: {
  remote: unknown;
  env?: Record<string, string | undefined>;
  userMode?: unknown;
}): DynamicWorkflowClientConfig {
  return applyDynamicWorkflowUserMode(resolveDynamicWorkflowOffer(input), input.userMode);
}

function resolveDynamicWorkflowOffer(input: {
  remote: unknown;
  env?: Record<string, string | undefined>;
}): DynamicWorkflowClientConfig {
  const override = normalizeDynamicWorkflowMode(input.env?.[PIXCODE_DYNAMIC_WORKFLOW_MODE_ENV]);
  if (override) return createDynamicWorkflowClientConfig(override, "override");
  const remoteMode = normalizeDynamicWorkflowMode(
    typeof input.remote === "object" && input.remote !== null
      ? (input.remote as { mode?: unknown }).mode
      : undefined,
  );
  if (remoteMode) return createDynamicWorkflowClientConfig(remoteMode, "remote");
  return createDynamicWorkflowClientConfig(DEFAULT_DYNAMIC_WORKFLOW_MODE, "default");
}
