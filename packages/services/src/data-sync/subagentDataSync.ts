import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  createAgentStateId,
  modelSelectionSchema,
  type BuiltInSubagentModelSelectionOverrides,
  type BuiltInSubagentName,
  type DataSyncImportItem,
  type DataSyncItemDependencies,
  type DataSyncImportResultItem,
  type DataSyncListItem,
  type DataSyncModelOverrideSummary,
  type ModelSelection,
  type SubagentDataSyncPayload,
} from "@pixcode/shared";
import { migrateSubagentStateFile, migrateUserSubagentMarkdown } from "@pixcode/shared/node";
import {
  pathExists,
  readJsonObjectFileForUpdate,
  updateJsonObjectFile,
  writeFileAtomically,
} from "#src/fs/atomicFileUtils.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { checkRemoteSyncDirectoriesWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import { parseSubagentMarkdown } from "#src/subagents/subagentMarkdown.js";
import { normalizeSubagentModelSelection } from "#src/subagents/subagentModelSelection.js";
import {
  resolveSubagentStateFile,
  resolveUserHomeDir,
  resolveUserSubagentRoot,
} from "#src/subagents/subagentStorage.js";
import {
  collectAgentMarkdownPaths,
  normalizeBuiltInSelectionOverrides,
} from "#src/subagents/subagentsService.js";
import type { IDataSyncCategoryService } from "./contract.js";
import { errorMessage, stableStringify } from "./syncUtils.js";

const logger = createServiceLogger("subagent-data-sync");

const AGENT_FILE_NAME = /^[^/\\]+\.(md|markdown)$/iu;

const BUILT_IN_AGENT_NAMES: readonly BuiltInSubagentName[] = ["general-purpose", "Explore"];

interface ResolvedUserSubagent {
  key: string;
  name: string;
  description: string;
  filePath: string;
  dependencies?: DataSyncItemDependencies;
  /** File bytes after migration. */
  content: Buffer;
}

function hashContent(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

function toSubagentKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Dependencies only recognize string names supported by the runtime (see CLI `parseAgentMcpServers`): MCP's object form is configured inline and does not depend on the target.
 * skills have been normalized to a list of strings by parseSubagentMarkdown.
 */
function resolveDependencies(agent: {
  skills?: readonly string[];
  mcpServers?: readonly unknown[];
}): DataSyncItemDependencies | undefined {
  const mcpServers = (agent.mcpServers ?? [])
    .filter((spec): spec is string => typeof spec === "string")
    .map((spec) => spec.trim())
    .filter(Boolean);
  const skills = agent.skills ?? [];
  if (mcpServers.length === 0 && skills.length === 0) return undefined;
  return {
    ...(mcpServers.length > 0 ? { mcpServers } : {}),
    ...(skills.length > 0 ? { skills: [...skills] } : {}),
  };
}

function toUserAgentStateId(key: string): string {
  return createAgentStateId({ name: key, scope: "user", source: "user" });
}

/** Alignment key for built-in agent model override rows: state IDs prefixed with `built-in:` will not be the same as the user subagent's key. */
function toBuiltInOverrideKey(name: BuiltInSubagentName): string {
  return createAgentStateId({ name, scope: "built-in", source: "built-in" });
}

const BUILT_IN_OVERRIDE_KEYS = new Set(BUILT_IN_AGENT_NAMES.map(toBuiltInOverrideKey));

interface ResolvedBuiltInOverride {
  key: string;
  name: BuiltInSubagentName;
  modelSelection: ModelSelection;
  hash: string;
}

/** Only built-in agents with overrides set are entries; those that inherit the default are not listed and will not be pushed or cleared. */
function resolveBuiltInOverrides(
  overrides: BuiltInSubagentModelSelectionOverrides,
): Map<string, ResolvedBuiltInOverride> {
  const resolved = new Map<string, ResolvedBuiltInOverride>();
  for (const name of BUILT_IN_AGENT_NAMES) {
    const modelSelection = normalizeSubagentModelSelection(overrides[name]);
    if (!modelSelection) continue;
    const key = toBuiltInOverrideKey(name);
    resolved.set(key, {
      key,
      name,
      modelSelection,
      hash: createHash("sha256").update(stableStringify(modelSelection)).digest("hex"),
    });
  }
  return resolved;
}

function toModelOverrideSummary(selection: ModelSelection): DataSyncModelOverrideSummary {
  const reasoningLevel = selection.options?.reasoningLevel;
  return { modelId: selection.modelId, ...(reasoningLevel ? { reasoningLevel } : {}) };
}

/**
 * The local user sub-agent is aligned by converting the name to lower case. The root directory is resolved according to the storage.dir of the local config.json, and the two ends can be different.
 * Complete the local markdown migration first and then read the bytes: the migration only rewrites the old Provider identity, the unmigrated end and the migrated end
 * If the content is actually the same, it will be misjudged as "different content" if not migrated first. Keep the first file in the sort if it has the same name.
 */
async function resolveUserSubagents(): Promise<{
  root: string;
  agents: Map<string, ResolvedUserSubagent>;
}> {
  const root = await resolveUserSubagentRoot();
  const migration = await migrateUserSubagentMarkdown(root);
  for (const failure of migration.failures) {
    logger.warn(
      undefined,
      "User Subagent Markdown migration failed, calculated based on original file",
      failure,
    );
  }
  const agents = new Map<string, ResolvedUserSubagent>();
  for (const filePath of await collectAgentMarkdownPaths(root)) {
    const content = await readFile(filePath);
    const parsed = parseSubagentMarkdown({
      content: content.toString("utf-8"),
      path: filePath,
      scope: "user",
    }).agent;
    if (!parsed) continue;
    const key = toSubagentKey(parsed.name);
    if (agents.has(key)) continue;
    const model = parsed.modelSelection?.modelId;
    const dependencies = resolveDependencies(parsed);
    agents.set(key, {
      key,
      name: parsed.name,
      description: model ? `${model} · ${parsed.description}` : parsed.description,
      filePath,
      ...(dependencies ? { dependencies } : {}),
      content,
    });
  }
  return { root, agents };
}

/** Read-only display: When the status file is missing or damaged, it is considered to be fully enabled, with no built-in override. Write to updateJsonObjectFile. */
async function readSubagentState(): Promise<{
  disabled: Set<string>;
  builtInOverrides: Map<string, ResolvedBuiltInOverride>;
}> {
  const stateFile = await resolveSubagentStateFile();
  try {
    await migrateSubagentStateFile(stateFile);
    const parsed = JSON.parse(await readFile(stateFile, "utf-8")) as {
      disabledAgentIds?: unknown;
      builtInModelSelectionOverrides?: unknown;
    };
    return {
      disabled: new Set(
        Array.isArray(parsed.disabledAgentIds)
          ? parsed.disabledAgentIds.filter((id): id is string => typeof id === "string")
          : [],
      ),
      builtInOverrides: resolveBuiltInOverrides(
        normalizeBuiltInSelectionOverrides(parsed.builtInModelSelectionOverrides),
      ),
    };
  } catch {
    return { disabled: new Set(), builtInOverrides: new Map() };
  }
}

export function createSubagentDataSyncMethods(): IDataSyncCategoryService<SubagentDataSyncPayload> {
  async function importOne(
    item: DataSyncImportItem,
    payloadItem: SubagentDataSyncPayload["items"][number] | undefined,
    root: string,
    current: Map<string, ResolvedUserSubagent>,
  ): Promise<DataSyncImportResultItem & { createdPath?: string }> {
    const failed = (error: string) => ({ key: item.key, status: "failed" as const, error });
    if (!payloadItem) return failed("subagent is missing from the sync payload");
    if (!AGENT_FILE_NAME.test(payloadItem.fileName)) {
      return failed(`invalid subagent file name: ${payloadItem.fileName}`);
    }
    const content = Buffer.from(payloadItem.content);
    const parsed = parseSubagentMarkdown({
      content: content.toString("utf-8"),
      path: payloadItem.fileName,
      scope: "user",
    }).agent;
    if (!parsed || toSubagentKey(parsed.name) !== item.key) {
      return failed("subagent name does not match the sync key");
    }
    const existing = current.get(item.key);
    try {
      if (item.mode === "createOnly") {
        // After the list is loaded, a sub-agent with the same name appears on the target end: no writing, prompting to refresh and try again.
        if (existing) return { key: item.key, status: "conflict" };
        const targetPath = join(root, payloadItem.fileName);
        if (await pathExists(targetPath))
          return failed(`target path already exists: ${targetPath}`);
        await mkdir(root, { recursive: true });
        await writeFileAtomically(targetPath, content);
        return { key: item.key, status: "created", createdPath: targetPath };
      }
      if (!existing || !item.expectedTargetHash) return { key: item.key, status: "conflict" };
      if (hashContent(existing.content) !== item.expectedTargetHash) {
        return { key: item.key, status: "conflict" };
      }
      // Replace the actual file corresponding to the name on the target side (the file name may be different from the source) without creating a new file.
      const { mode } = await lstat(existing.filePath);
      await writeFileAtomically(existing.filePath, content, mode);
      return { key: item.key, status: "updated" };
    } catch (error) {
      return failed(errorMessage(error));
    }
  }

  return {
    async listSyncItems() {
      const [{ agents }, { disabled, builtInOverrides }] = await Promise.all([
        resolveUserSubagents(),
        readSubagentState(),
      ]);
      const userItems: DataSyncListItem[] = [...agents.values()].map((agent) => ({
        key: agent.key,
        name: agent.name,
        description: agent.description,
        signature: { fileCount: 1, totalBytes: agent.content.byteLength },
        // For a single markdown file, the bytes have been read during the list, and the hash is returned directly, and no separate request is required during comparison.
        contentHash: hashContent(agent.content),
        enabled: !disabled.has(toUserAgentStateId(agent.key)),
        ...(agent.dependencies ? { dependencies: agent.dependencies } : {}),
      }));
      // The model coverage of the built-in agent is placed in the same list as the user sub-agent (not grouped), and the hash is returned directly.
      const overrideItems: DataSyncListItem[] = [...builtInOverrides.values()].map((override) => ({
        key: override.key,
        name: override.name,
        contentHash: override.hash,
        enabled: true,
        builtInModelOverride: toModelOverrideSummary(override.modelSelection),
      }));
      return { items: [...userItems, ...overrideItems], homeDir: resolveUserHomeDir() };
    },

    async getSyncContentHashes(params) {
      const [{ agents }, { builtInOverrides }] = await Promise.all([
        resolveUserSubagents(),
        readSubagentState(),
      ]);
      const hashes: Record<string, string> = {};
      for (const key of params.keys) {
        const agent = agents.get(key);
        const hash = agent ? hashContent(agent.content) : builtInOverrides.get(key)?.hash;
        if (hash) hashes[key] = hash;
      }
      return { hashes };
    },

    async checkSyncWriteAccess() {
      return await checkRemoteSyncDirectoriesWriteAccess([
        await resolveUserSubagentRoot(),
        dirname(await resolveSubagentStateFile()),
      ]);
    },

    async exportSyncItems(params) {
      const [{ agents }, { disabled, builtInOverrides }] = await Promise.all([
        resolveUserSubagents(),
        readSubagentState(),
      ]);
      return {
        sourceHomeDir: resolveUserHomeDir(),
        builtInModelOverrides: params.keys
          .filter((key) => BUILT_IN_OVERRIDE_KEYS.has(key))
          .map((key) => {
            const override = builtInOverrides.get(key);
            if (!override) throw new Error(`subagent sync item not found: ${key}`);
            return { key, name: override.name, modelSelection: override.modelSelection };
          }),
        items: params.keys
          .filter((key) => !BUILT_IN_OVERRIDE_KEYS.has(key))
          .map((key) => {
            const agent = agents.get(key);
            if (!agent) throw new Error(`subagent sync item not found: ${key}`);
            return {
              key,
              name: agent.name,
              fileName: basename(agent.filePath),
              content: new Uint8Array(agent.content),
              enabled: !disabled.has(toUserAgentStateId(key)),
            };
          }),
      };
    },

    async importSyncItems(params) {
      // The target side also migrates first and then calculates the hash, which is consistent with the expectedTargetHash caliber given in the list.
      const { root, agents } = await resolveUserSubagents();
      const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
      const results: Array<DataSyncImportResultItem & { createdPath?: string }> = [];
      for (const item of params.items) {
        if (BUILT_IN_OVERRIDE_KEYS.has(item.key)) continue;
        results.push(await importOne(item, payloadByKey.get(item.key), root, agents));
      }
      await applyCreatedEnabledState(results, payloadByKey);
      const overrideResults = await importBuiltInModelOverrides(
        params.items.filter((item) => BUILT_IN_OVERRIDE_KEYS.has(item.key)),
        params.payload.builtInModelOverrides,
      );
      return {
        results: [
          ...results.map(({ createdPath: _createdPath, ...result }) => result),
          ...overrideResults,
        ],
      };
    },
  };
}

/**
 * Enabled state: the disabled state of the source in the new item (disabledAgentIds of `agents-state.json`, press name, no need to convert the path);
 * The update item is left unchanged and the target state is retained. The model coverage of the plug-in agent belongs to the local state and does not read or write; for the coverage of the built-in agent, see
 * importBuiltInModelOverrides.
 * When writing the status file fails (for example, the file is damaged), delete the new item that needs to be changed this time and mark it as failed to avoid sub-agents with incorrect status on the remote end.
 *
 * Fix: Originally, only new items disabled from the source were processed. Disabled IDs with the same name remaining on the target side (such as those left by previously deleted sub-agents) were not cleared.
 * New items enabled by the source are still disabled on the remote end; the list hash does not contain the enabled status and also displays "synchronized".
 * Now first read the current disabled collection on the target side, and only process new items whose source status is inconsistent with the target status (source disabled → added, source enabled → deleted),
 * Consistent with commandDataSync. Do not write to all new items: When the status file is damaged, press Enable All to read. New items with source enabled will not be written and will be created as usual.
 */
async function applyCreatedEnabledState(
  results: Array<DataSyncImportResultItem & { createdPath?: string }>,
  payloadByKey: Map<string, SubagentDataSyncPayload["items"][number]>,
): Promise<void> {
  const currentDisabled = (await readSubagentState()).disabled;
  const entries = results.flatMap((result) => {
    if (result.status !== "created" || !result.createdPath) return [];
    const id = toUserAgentStateId(result.key);
    const disabled = payloadByKey.get(result.key)?.enabled === false;
    return disabled === currentDisabled.has(id) ? [] : [{ result, id, disabled }];
  });
  if (entries.length === 0) return;
  const stateFile = await resolveSubagentStateFile();
  try {
    await migrateSubagentStateFile(stateFile);
    await updateJsonObjectFile(stateFile, (state) => {
      const disabledIds = new Set(
        Array.isArray(state.disabledAgentIds)
          ? state.disabledAgentIds.filter((id): id is string => typeof id === "string")
          : [],
      );
      for (const { id, disabled } of entries) {
        if (disabled) disabledIds.add(id);
        else disabledIds.delete(id);
      }
      return { ...state, disabledAgentIds: [...disabledIds].sort() };
    });
  } catch (error) {
    for (const { result } of entries) {
      await rm(result.createdPath!, { force: true });
      result.status = "failed";
      result.error = errorMessage(error);
    }
  }
}

interface BuiltInOverrideCandidate {
  item: DataSyncImportItem;
  name: BuiltInSubagentName;
  selection: ModelSelection;
}

/** Check the current value of the target end item by item on the status file content; changed is false when no item passes the check. */
function planBuiltInOverrideImport(
  state: Record<string, unknown>,
  candidates: readonly BuiltInOverrideCandidate[],
): { results: DataSyncImportResultItem[]; next: Record<string, unknown>; changed: boolean } {
  const current = resolveBuiltInOverrides(
    normalizeBuiltInSelectionOverrides(state.builtInModelSelectionOverrides),
  );
  const raw = state.builtInModelSelectionOverrides;
  const overrides: Record<string, unknown> =
    raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  const results = candidates.map(({ item, name, selection }): DataSyncImportResultItem => {
    const existing = current.get(item.key);
    const conflict =
      item.mode === "createOnly"
        ? Boolean(existing)
        : !existing || !item.expectedTargetHash || existing.hash !== item.expectedTargetHash;
    if (conflict) return { key: item.key, status: "conflict" };
    overrides[name] = selection;
    return { key: item.key, status: item.mode === "createOnly" ? "created" : "updated" };
  });
  return {
    results,
    next: { ...state, builtInModelSelectionOverrides: overrides },
    changed: results.some((result) => result.status !== "conflict"),
  };
}

/**
 * Import of built-in agent model coverage (docs/remote/data-sync.md "sub-agent"): Check the current values ​​of the target end item by item after migration,
 * Only items that pass the check are written; disabled status, plug-in overrides, and unknown fields are left intact. If no items pass the check, the file will not be written.
 * When createOnly is used, the target has been overwritten, and when overwrite is used, the target item hash is inconsistent with expectedTargetHash, and conflict is returned.
 * It does not check whether the target end has a corresponding Provider and model, which is consistent with the model of the user sub-agent frontmatter.
 * When the status file is damaged or fails to write, all of these items fail and the file remains unchanged.
 */
async function importBuiltInModelOverrides(
  items: DataSyncImportItem[],
  payload: SubagentDataSyncPayload["builtInModelOverrides"],
): Promise<DataSyncImportResultItem[]> {
  if (items.length === 0) return [];
  const payloadByKey = new Map(payload.map((item) => [item.key, item]));
  const results = new Map<string, DataSyncImportResultItem>();
  const candidates: BuiltInOverrideCandidate[] = [];
  for (const item of items) {
    const payloadItem = payloadByKey.get(item.key);
    const selection = modelSelectionSchema.safeParse(payloadItem?.modelSelection).data;
    if (
      !payloadItem ||
      !selection ||
      !BUILT_IN_AGENT_NAMES.includes(payloadItem.name) ||
      toBuiltInOverrideKey(payloadItem.name) !== item.key
    ) {
      results.set(item.key, {
        key: item.key,
        status: "failed",
        error: "built-in subagent model override is missing or invalid in the sync payload",
      });
      continue;
    }
    candidates.push({
      item,
      name: payloadItem.name,
      selection: normalizeSubagentModelSelection(selection)!,
    });
  }
  if (candidates.length > 0) {
    const stateFile = await resolveSubagentStateFile();
    try {
      await migrateSubagentStateFile(stateFile);
      // Repair: It turns out that the check is written in the callback of updateJsonObjectFile, but it will write the file regardless of what the callback returns.
      // When all items conflict, the remote status file will also be rewritten (the content remains unchanged, the bytes and mtime change), which violates "conflicts do not write".
      // The modification method is the same as hookDataSync: first try the calculation on the current content, and do not touch the file when there are no written items; when there are written items, recheck during read, modify, and write.
      let planned = planBuiltInOverrideImport(
        await readJsonObjectFileForUpdate(stateFile),
        candidates,
      );
      if (planned.changed) {
        await updateJsonObjectFile(stateFile, (state) => {
          planned = planBuiltInOverrideImport(state, candidates);
          return planned.next;
        });
      }
      for (const result of planned.results) results.set(result.key, result);
    } catch (error) {
      for (const { item } of candidates) {
        results.set(item.key, { key: item.key, status: "failed", error: errorMessage(error) });
      }
    }
  }
  return items.map((item) => results.get(item.key)!);
}
