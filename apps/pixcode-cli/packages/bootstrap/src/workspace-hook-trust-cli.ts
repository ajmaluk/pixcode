import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createDefaultFileWorkspaceHookTrustStore } from "@pixcode/adapters/storage";
import {
  getDefaultConfigPath,
  resolveWorkspaceHookTrustIdentityForWorkspace,
} from "@pixcode/adapters/config";
import {
  DefaultRuntimeConfig,
  createWorkspaceHookBundleSnapshot,
  isWorkspaceHookScriptUnavailable,
  type WorkspaceHookBundleSnapshot,
  type WorkspaceHookTrustRecord,
} from "@pixcode/contracts";
import {
  buildWorkspaceHookBundleSnapshot,
  readWorkspaceHookProjectSources,
  readWorkspaceHookScriptStates,
  resolveWorkspaceHookRuntimeRoot,
  workspaceHooksConfigSchema,
  type WorkspaceHooksConfig,
} from "@pixcode/shared/workspace-hook-discovery";

export interface WorkspaceHookTrustCliTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  userConfigPath?: string;
  /** Resolve the managed worktree's data root directory (PIXCODE_DATA_BASE_DIR); default process.env. */
  env?: Record<string, string | undefined>;
}

export interface WorkspaceHookTrustCliItem {
  reviewItemId: string;
  event: string;
  matcher: string | null;
  displayCommand: string;
  sourcePath: string;
  configuredEnabled: boolean;
  hookDeclarationDigest: string;
  /** blocked_untrusted: The entry script does not exist or cannot be read, and cannot be authorized (D24). */
  trustState: "trusted_persistent" | "pending_trust" | "blocked_untrusted";
}

export interface WorkspaceHookTrustCliStatus {
  workspacePath: string;
  workspaceIdentity: string;
  bundleDigest: string | null;
  reasonCode:
    | "workspace_hooks_not_applicable"
    | "workspace_hooks_no_enabled_hooks"
    | "workspace_hooks_pending_trust"
    | "workspace_hooks_trusted_persistent"
    | "workspace_hooks_feature_disabled"
    | "workspace_hooks_require_trust_capable_host"
    // status must be consistent with the failure semantics of grant/revoke - corrupting the store if disguised as
    // pending_trust, if the user presses the prompt to grant, it will only run into trust_store_corrupt, and the recovery guidance is contradictory.
    | "workspace_hooks_trust_store_corrupt"
    | "workspace_hook_script_unavailable";
  items: WorkspaceHookTrustCliItem[];
}

export async function inspectWorkspaceHookTrust(
  input: WorkspaceHookTrustCliTarget,
): Promise<WorkspaceHookTrustCliStatus> {
  const target = await normalizeTarget(input);
  const snapshot = await discoverSnapshot(target);
  const store = await createDefaultFileWorkspaceHookTrustStore({
    userConfigPath: target.userConfigPath,
  });
  const loaded = await store.load();
  // Corrupting the store takes precedence over any trust calculations - all records are untrusted (adapters load has
  // fail-closed returns empty records), explicitly reports corrupt to allow users to repair/remove damaged files first,
  // No more "grant is enough" error guidance. Recovery: adapters load has renamed the damaged file
  // *.corrupt-<ts>, confirm that it does not need to be retained and then delete the file or restore it from backup to rebuild.
  if (loaded.status === "corrupt") {
    const corruptItems = (snapshot?.hooks ?? []).map((entry) => ({
      reviewItemId: entry.reviewItemId,
      event: entry.event,
      matcher: entry.matcher,
      displayCommand: formatCommand(entry),
      sourcePath: entry.sourceRelativePath,
      configuredEnabled: entry.configuredEnabled,
      hookDeclarationDigest: entry.hookDeclarationDigest,
      trustState: "pending_trust" as const,
    }));
    return {
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
      bundleDigest: snapshot?.bundleDigest ?? null,
      reasonCode: "workspace_hooks_trust_store_corrupt",
      items: corruptItems,
    };
  }
  const trusted = new Set(
    loaded.records
      .filter((record) => record.workspaceIdentity === target.workspaceIdentity)
      .map((record) => record.hookDeclarationDigest),
  );
  if (!snapshot) {
    return {
      workspacePath: target.workspacePath,
      workspaceIdentity: target.workspaceIdentity,
      bundleDigest: null,
      reasonCode: "workspace_hooks_not_applicable",
      items: [],
    };
  }
  const items = snapshot.hooks.map((entry) => ({
    reviewItemId: entry.reviewItemId,
    event: entry.event,
    matcher: entry.matcher,
    displayCommand: formatCommand(entry),
    sourcePath: entry.sourceRelativePath,
    configuredEnabled: entry.configuredEnabled,
    hookDeclarationDigest: entry.hookDeclarationDigest,
    trustState: isWorkspaceHookScriptUnavailable(entry)
      ? ("blocked_untrusted" as const)
      : trusted.has(entry.hookDeclarationDigest)
        ? ("trusted_persistent" as const)
        : ("pending_trust" as const),
  }));
  const enabled = items.filter((item) => item.configuredEnabled);
  const reasonCode =
    enabled.length === 0
      ? "workspace_hooks_no_enabled_hooks"
      : enabled.every((item) => item.trustState === "trusted_persistent")
        ? "workspace_hooks_trusted_persistent"
        : enabled.some((item) => item.trustState === "pending_trust")
          ? "workspace_hooks_pending_trust"
          : "workspace_hook_script_unavailable";
  return {
    workspacePath: target.workspacePath,
    workspaceIdentity: target.workspaceIdentity,
    bundleDigest: snapshot.bundleDigest,
    reasonCode,
    items,
  };
}

export async function grantWorkspaceHookTrust(
  input: WorkspaceHookTrustCliTarget & {
    hookDeclarationDigests?: readonly string[];
    allCurrent?: boolean;
    bundleDigest?: string;
    appVersion?: string;
  },
): Promise<WorkspaceHookTrustCliStatus> {
  const target = await normalizeTarget(input);
  const snapshot = await requireSnapshot(target);
  const selected = selectGrantEntries(snapshot, input);
  // There is no auditable content when the entry script does not exist or cannot be read (D24): the entire command is rejected and the store is not written.
  // message remains public reason code (as the protocol side converges); rejected entries are placed in unavailableItems for listing by the CLI (second round of SG-02).
  const unavailable = selected.filter(isWorkspaceHookScriptUnavailable);
  if (unavailable.length > 0) {
    throw Object.assign(new Error("workspace_hook_script_unavailable"), {
      unavailableItems: unavailable.map(
        (entry) => `${entry.event} ${formatCommand(entry)} (${entry.sourceRelativePath})`,
      ),
    });
  }
  const grantedAt = new Date().toISOString();
  const records: WorkspaceHookTrustRecord[] = selected.map((entry) => ({
    workspaceIdentity: snapshot.workspaceIdentity,
    hookDeclarationDigest: entry.hookDeclarationDigest,
    digestAlgorithm: "sha256",
    decision: "trusted",
    grantedAt,
    bundleDigestAtGrant: snapshot.bundleDigest,
    eventAtGrant: entry.event,
    displayCommandAtGrant: formatCommand(entry),
    sourcePathAtGrant: entry.sourceRelativePath,
    sourceDiscoveryOrderAtGrant: snapshot.sourceFiles[entry.sourceFileIndex]?.discoveryOrder,
    matcherAtGrant: entry.matcher,
    matcherIndexAtGrant: entry.matcherIndex,
    hookIndexAtGrant: entry.hookIndex,
    ...(input.appVersion ? { appVersionAtGrant: input.appVersion } : {}),
  }));
  const store = await createDefaultFileWorkspaceHookTrustStore({
    userConfigPath: target.userConfigPath,
  });
  // Workspace-level Settings pre-trust does not have a session controller to help intercept damaged storage;
  // If granted directly, the store's recovery logic will record corrupt as empty and overwrite it immediately. Explicit authorization for the first time is required
  // fail closed, let the user see the damage status first, and the recovery side effects cannot be disguised as a successful authorization.
  const loaded = await store.load();
  if (loaded.status === "corrupt") {
    throw new Error("workspace_hooks_trust_store_corrupt");
  }
  await store.grant(records);
  return inspectWorkspaceHookTrust(target);
}

export async function revokeWorkspaceHookTrustCli(
  input: WorkspaceHookTrustCliTarget & {
    hookDeclarationDigests?: readonly string[];
    all?: boolean;
  },
): Promise<WorkspaceHookTrustCliStatus> {
  const target = await normalizeTarget(input);
  const digests = unique(input.hookDeclarationDigests ?? []);
  if ((input.all === true) === digests.length > 0) {
    throw new Error("Specify exactly one of --all or --hook-digest.");
  }
  const store = await createDefaultFileWorkspaceHookTrustStore({
    userConfigPath: target.userConfigPath,
  });
  await store.revoke({
    workspaceIdentity: target.workspaceIdentity,
    ...(input.all ? {} : { hookDeclarationDigests: digests }),
  });
  return inspectWorkspaceHookTrust(target);
}

async function discoverSnapshot(
  target: Required<Pick<WorkspaceHookTrustCliTarget, "workspacePath">> &
    WorkspaceHookTrustCliTarget & {
      workspaceIdentity: string;
    },
): Promise<WorkspaceHookBundleSnapshot | undefined> {
  const discovery = await readWorkspaceHookProjectSources({
    workingDirectory: target.workspacePath,
  });
  if (discovery.errors.length > 0) {
    throw new Error(`Unable to read Workspace Hook config: ${discovery.errors[0]?.path}`);
  }
  const userHooks = await readUserHooks(target.userConfigPath ?? getDefaultConfigPath());
  const runtimeRoot = resolveWorkspaceHookRuntimeRoot([
    DefaultRuntimeConfig.hooks,
    userHooks,
    ...discovery.sources.map((source) => source.hooks),
  ]);
  const data = buildWorkspaceHookBundleSnapshot({
    workspaceIdentity: target.workspaceIdentity,
    workspacePath: target.workspacePath,
    sources: discovery.sources,
    runtimeRoot,
    scriptStates: await readWorkspaceHookScriptStates({
      workspacePath: target.workspacePath,
      sources: discovery.sources,
    }),
  });
  return data ? createWorkspaceHookBundleSnapshot(data) : undefined;
}

async function requireSnapshot(
  target: Awaited<ReturnType<typeof normalizeTarget>>,
): Promise<WorkspaceHookBundleSnapshot> {
  const snapshot = await discoverSnapshot(target);
  if (!snapshot) throw new Error("No Workspace Hook declarations were discovered.");
  return snapshot;
}

function selectGrantEntries(
  snapshot: WorkspaceHookBundleSnapshot,
  input: {
    hookDeclarationDigests?: readonly string[];
    allCurrent?: boolean;
    bundleDigest?: string;
  },
) {
  const digests = unique(input.hookDeclarationDigests ?? []);
  if ((input.allCurrent === true) === digests.length > 0) {
    throw new Error("Specify exactly one of --all-current or --hook-digest.");
  }
  if (input.bundleDigest && input.bundleDigest !== snapshot.bundleDigest) {
    throw new Error("workspace_hooks_bundle_changed");
  }
  if (input.allCurrent) {
    if (!input.bundleDigest) {
      throw new Error("workspace_hooks_bundle_changed");
    }
    return snapshot.hooks.filter((entry) => entry.configuredEnabled);
  }
  if (digests.length === 0) throw new Error("At least one --hook-digest is required.");
  const selected = snapshot.hooks.filter((entry) => digests.includes(entry.hookDeclarationDigest));
  if (new Set(selected.map((entry) => entry.hookDeclarationDigest)).size !== digests.length) {
    throw new Error("workspace_hooks_snapshot_mismatch");
  }
  return selected;
}

async function readUserHooks(path: string): Promise<WorkspaceHooksConfig | undefined> {
  try {
    const value = JSON.parse(await readFile(path, "utf8")) as unknown;
    if (!isRecord(value) || value.hooks === undefined) return undefined;
    return workspaceHooksConfigSchema.parse(value.hooks);
  } catch (error) {
    if (isNodeError(error, "ENOENT")) return undefined;
    throw error;
  }
}

async function normalizeTarget(input: WorkspaceHookTrustCliTarget) {
  const workspacePath = resolve(input.workspacePath);
  return {
    workspacePath,
    // The read and write key of the Trust record is Trust identity (D23): the managed worktree is normalized to the source warehouse path,
    // Use the same shared resolver as Runtime snapshot and Host Settings; the remote identity remains unchanged.
    workspaceIdentity: await resolveWorkspaceHookTrustIdentityForWorkspace({
      workspacePath,
      ...(input.workspaceIdentity?.trim()
        ? { workspaceIdentity: input.workspaceIdentity.trim() }
        : {}),
      ...(input.env ? { env: input.env } : {}),
    }),
    ...(input.userConfigPath ? { userConfigPath: input.userConfigPath } : {}),
    ...(input.env ? { env: input.env } : {}),
  };
}

function formatCommand(entry: WorkspaceHookBundleSnapshot["hooks"][number]): string {
  return entry.type === "process" && entry.args?.length
    ? [entry.command, ...entry.args].join(" ")
    : entry.command;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNodeError(error: unknown, code: string): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === code;
}
