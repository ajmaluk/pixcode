import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import {
  createConfig,
  resolveWorkspaceHookTrustIdentityForWorkspace,
  type ConfigResult,
} from "@pixcode/adapters/config";
import { inspectWorkspacePluginRoot, workspacePluginRootKey } from "@pixcode/adapters/plugins";
import { resolveWorkspaceHookTrustStorePath } from "@pixcode/adapters/storage";
import type { Logger, WorkspacePluginDiscovery } from "@pixcode/contracts";
import { atomicWritePrivateTextFile, withFileLock } from "@pixcode/shared/node";
import type {
  WorkspacePluginTrustReasonCode,
  WorkspacePluginTrustTarget,
} from "./contract.js";

export type { WorkspacePluginTrustContract, WorkspacePluginTrustReasonCode } from "./contract.js";

// ============================================================
// Project Directory Plugin Trust (docs/plugins/workspace-plugin-dir-trust.md).
// The `plugins.dirs` of the project `.pixcode/config.json` only generates candidates; only users trust and trust one by one on the settings page.
// Plug-in discovery will not enable it until the record is written to user domain storage. The record key is Trust identity (same as Hook trust
// resolver: remote use workspaceIdentity, managed worktree normalized to the source warehouse) + plug-in root relative path +
// Statement summary. Repository files cannot be written to or falsified records here.
// ============================================================

const STORE_NAME = "workspace-plugin-trust-v1.json";
const DIGEST_PATTERN = /^[a-f0-9]{64}$/u;

const recordSchema = z
  .object({
    workspaceIdentity: z.string().min(1),
    pluginRoot: z.string().min(1),
    declarationDigest: z.string().regex(DIGEST_PATTERN),
    grantedAt: z.string().datetime(),
  })
  .strict();
const storeSchema = z
  .object({ schemaVersion: z.literal(1), records: z.array(recordSchema) })
  .strict();
type TrustRecord = z.infer<typeof recordSchema>;

type WorkspaceTarget = WorkspacePluginTrustTarget;

/** The same directory as the Hook trust store; the project configuration cannot overwrite the user storage root. */
async function resolveStorePath(userConfigPath: string | undefined): Promise<string> {
  return join(
    dirname(await resolveWorkspaceHookTrustStorePath({ userConfigPath })),
    STORE_NAME,
  );
}

function resolveTrustIdentity(target: WorkspaceTarget): Promise<string> {
  return resolveWorkspaceHookTrustIdentityForWorkspace({
    workspacePath: resolve(target.workingDirectory),
    ...(target.workspaceIdentity?.trim()
      ? { workspaceIdentity: target.workspaceIdentity.trim() }
      : {}),
    ...(target.env ? { env: target.env } : {}),
  });
}

async function readRecords(path: string): Promise<TrustRecord[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return storeSchema.parse(JSON.parse(text)).records;
}

/**
 * Prepare project directory candidates and trust records for the current workspace for plugin discovery. Returns undefined if there are no candidates.
 * If the storage cannot be read or is damaged, it will be treated as "no trust": the candidates will still be displayed as to be trusted, but they will not be enabled.
 */
export async function resolveWorkspacePluginDiscovery(
  input: WorkspaceTarget & { configResult: ConfigResult; logger?: Logger },
): Promise<WorkspacePluginDiscovery | undefined> {
  const roots = input.configResult.sources.plugins.dirs.workspace;
  if (roots.length === 0) return undefined;
  let trusted: WorkspacePluginDiscovery["trusted"] = [];
  try {
    const identity = await resolveTrustIdentity(input);
    const records = await readRecords(
      await resolveStorePath(input.configResult.sources.user.path),
    );
    trusted = records
      .filter((record) => record.workspaceIdentity === identity)
      .map(({ pluginRoot, declarationDigest }) => ({ pluginRoot, declarationDigest }));
  } catch (error) {
    input.logger?.warn("Workspace plugin trust store unreadable; project plugins stay pending", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return { workspaceRoot: resolve(input.workingDirectory), roots, trusted };
}

/**
 * Write or revoke a trust. When trusting, reread the project configuration and plug-in declaration in the file lock. The summary must be the same as the user in the settings page.
 * What you see is consistent; reject the statement if it is changed after review, to avoid "approve A, implement B". Revocation does not require consistent digests.
 */
export async function setWorkspacePluginTrust(
  input: WorkspaceTarget & {
    pluginRoot: string;
    declarationDigest: string;
    trusted: boolean;
    userConfigPath?: string;
  },
): Promise<{ accepted: boolean; reasonCode?: WorkspacePluginTrustReasonCode }> {
  const workingDirectory = resolve(input.workingDirectory);
  let identity: string;
  let path: string;
  try {
    identity = await resolveTrustIdentity(input);
    path = await resolveStorePath(input.userConfigPath);
  } catch {
    return { accepted: false, reasonCode: "workspace_plugin_trust_unavailable" };
  }
  return withFileLock(path, async () => {
    if (input.trusted) {
      const config = createConfig({
        workingDirectory,
        ...(input.env ? { env: input.env } : {}),
        ...(input.userConfigPath ? { userConfigPath: input.userConfigPath } : {}),
      });
      const rootPath = config.sources.plugins.dirs.workspace.find(
        (root) => workspacePluginRootKey(workingDirectory, root) === input.pluginRoot,
      );
      const current = rootPath
        ? await inspectWorkspacePluginRoot({ workspaceRoot: workingDirectory, rootPath })
        : undefined;
      if (current?.declarationDigest !== input.declarationDigest)
        return { accepted: false, reasonCode: "workspace_plugin_declaration_changed" as const };
    }
    let records: TrustRecord[];
    try {
      records = await readRecords(path);
    } catch {
      // The damaged storage cannot be overwritten to only this one; keep the original file for troubleshooting by the user or support personnel.
      return { accepted: false, reasonCode: "workspace_plugin_trust_unavailable" as const };
    }
    // Only the latest one is retained for the same plug-in root: re-trusting after the statement is updated will replace the old summary and undo all records of the root that were deleted.
    const next = records.filter(
      (record) => record.workspaceIdentity !== identity || record.pluginRoot !== input.pluginRoot,
    );
    if (input.trusted)
      next.push({
        workspaceIdentity: identity,
        pluginRoot: input.pluginRoot,
        declarationDigest: input.declarationDigest,
        grantedAt: new Date().toISOString(),
      });
    await atomicWritePrivateTextFile(path, JSON.stringify({ schemaVersion: 1, records: next }));
    return { accepted: true };
  });
}
