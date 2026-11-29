import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type {
  CommandDataSyncPayload,
  DataSyncImportItem,
  DataSyncImportResultItem,
  DataSyncListItem,
} from "@pixcode/shared";
import { CommandFileParser } from "#src/commands/commandFileParser.js";
import {
  readCommandEnabledOverridesFromUserConfig,
  setUserCommandEnabledOverrides,
} from "#src/commands/commandsService.js";
import { pathExists, writeFileAtomically } from "#src/fs/atomicFileUtils.js";
import { checkRemoteSyncDirectoriesWriteAccess } from "#src/remote-sync/remoteSyncWriteAccess.js";
import { resolveUserHomeDir } from "#src/subagents/subagentStorage.js";
import type { IDataSyncCategoryService } from "./contract.js";
import { errorMessage } from "./syncUtils.js";

const COMMAND_EXTENSION = /\.md$/iu;

type CommandRootSource = "pixcode" | "agents";

interface ResolvedUserCommand {
  key: string;
  name: string;
  description?: string;
  /** Path relative to the command root directory, separated by `/`, case-preserving. */
  relativePath: string;
  filePath: string;
  source: CommandRootSource;
  isSymlink: boolean;
  content: Buffer;
}

function commandsRoot(source: CommandRootSource): string {
  return join(resolveUserHomeDir(), source === "pixcode" ? ".pixcode" : ".agents", "commands");
}

function hashContent(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

/** Alignment key: Remove the relative path of `.md` and convert it to lower case (when CLI is running, the command name is deduplicated in lower case, and the same command is the same if the case is different). */
function toCommandKey(relativePath: string): string {
  return `/${relativePath.replace(COMMAND_EXTENSION, "")}`.toLowerCase();
}

/** Collect `.md` files recursively, skipping entries starting with `.`; use lstat and do not enter the soft link directory (consistent with the scanning rules of setting up services). */
async function collectCommandFiles(
  dir: string,
): Promise<Array<{ path: string; isSymlink: boolean }>> {
  let entries: string[];
  try {
    entries = (await readdir(dir)).sort();
  } catch {
    return [];
  }
  const files: Array<{ path: string; isSymlink: boolean }> = [];
  for (const entry of entries) {
    if (entry.startsWith(".")) continue;
    const path = join(dir, entry);
    let stat;
    try {
      stat = await lstat(path);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      files.push(...(await collectCommandFiles(path)));
    } else if (COMMAND_EXTENSION.test(entry)) {
      files.push({ path, isSymlink: stat.isSymbolicLink() });
    }
  }
  return files;
}

/**
 * Local user commands: `~/.pixcode/commands` and `~/.agents/commands` are merged, consistent with the CLI runtime,
 * When the keys are the same, `.pixcode` takes precedence (the one that scans first wins).
 */
async function resolveUserCommands(): Promise<Map<string, ResolvedUserCommand>> {
  const commands = new Map<string, ResolvedUserCommand>();
  for (const source of ["pixcode", "agents"] as const) {
    const root = commandsRoot(source);
    for (const file of await collectCommandFiles(root)) {
      const relativePath = relative(root, file.path)
        .split(/[\\/]+/u)
        .join("/");
      const key = toCommandKey(relativePath);
      if (commands.has(key)) continue;
      let content: Buffer;
      try {
        content = await readFile(file.path);
      } catch {
        continue; // Dangling soft link or no permission: skip
      }
      const parsed = CommandFileParser.parseCommandFile(content.toString("utf-8"), file.path);
      if (!parsed) continue;
      commands.set(key, {
        key,
        name: `/${relativePath.replace(COMMAND_EXTENSION, "")}`,
        ...(parsed.description ? { description: parsed.description } : {}),
        relativePath,
        filePath: file.path,
        source,
        isSymlink: file.isSymlink,
        content,
      });
    }
  }
  return commands;
}

/** Verify relative paths from the peer: only normal fragments, ending with `.md`, and consistent with key are allowed. */
function resolvePayloadSegments(relativePath: string, key: string): string[] | null {
  const segments = relativePath.split("/");
  if (segments.some((segment) => !segment || segment.startsWith(".") || /[\\:]/u.test(segment))) {
    return null;
  }
  if (!COMMAND_EXTENSION.test(relativePath) || toCommandKey(relativePath) !== key) return null;
  return segments;
}

type ImportResult = DataSyncImportResultItem & { createdPath?: string };

async function importOne(
  item: DataSyncImportItem,
  payloadItem: CommandDataSyncPayload["items"][number] | undefined,
  current: Map<string, ResolvedUserCommand>,
): Promise<ImportResult> {
  const failed = (error: string) => ({ key: item.key, status: "failed" as const, error });
  if (!payloadItem) return failed("command is missing from the sync payload");
  const segments = resolvePayloadSegments(payloadItem.relativePath, item.key);
  if (!segments) return failed(`invalid command path: ${payloadItem.relativePath}`);
  const content = Buffer.from(payloadItem.content);
  const existing = current.get(item.key);
  try {
    if (item.mode === "createOnly") {
      // After the list is loaded, the same key command appears on the target end (any directory): no writing, prompting to refresh and try again.
      if (existing) return { key: item.key, status: "conflict" };
      const targetPath = join(commandsRoot("pixcode"), ...segments);
      if (await pathExists(targetPath)) return failed(`target path already exists: ${targetPath}`);
      await mkdir(dirname(targetPath), { recursive: true });
      await writeFileAtomically(targetPath, content);
      return { key: item.key, status: "created", createdPath: targetPath };
    }
    if (!existing || !item.expectedTargetHash) return { key: item.key, status: "conflict" };
    // Server-side guarantee: Compatible directories and soft link targets are not covered (the list has been marked as unsynchronizable).
    if (existing.source === "agents") {
      return failed(`target command is in ~/.agents/commands: ${existing.filePath}`);
    }
    if (existing.isSymlink) return failed(`target command is a symlink: ${existing.filePath}`);
    if (hashContent(existing.content) !== item.expectedTargetHash) {
      return { key: item.key, status: "conflict" };
    }
    const { mode } = await lstat(existing.filePath);
    await writeFileAtomically(existing.filePath, content, mode);
    return { key: item.key, status: "updated" };
  } catch (error) {
    return failed(errorMessage(error));
  }
}

/**
 * Enable override: `command[<absolute file path>]` in `config.json`. A new entry writes the source's enabled state under the target path
 * (The remaining disabled coverage on the same path on the target side is also corrected according to the source status); the update item does not move and the target status is retained.
 * When writing fails (for example, config.json is damaged), the newly created file will be deleted and marked as failed to avoid commands with incorrect status on the remote end.
 */
async function applyCreatedEnabledState(
  results: ImportResult[],
  payloadByKey: Map<string, CommandDataSyncPayload["items"][number]>,
): Promise<void> {
  const overrides = await readCommandEnabledOverridesFromUserConfig();
  const entries = results.flatMap((result) => {
    if (result.status !== "created" || !result.createdPath) return [];
    const enabled = payloadByKey.get(result.key)?.enabled !== false;
    const current = overrides.get(result.createdPath) ?? true;
    return enabled === current ? [] : [{ result, filePath: result.createdPath, enabled }];
  });
  if (entries.length === 0) return;
  try {
    await setUserCommandEnabledOverrides(entries);
  } catch (error) {
    for (const { result, filePath } of entries) {
      await rm(filePath, { force: true });
      result.status = "failed";
      result.error = errorMessage(error);
    }
  }
}

export function createCommandDataSyncMethods(): IDataSyncCategoryService<CommandDataSyncPayload> {
  return {
    async listSyncItems() {
      const [commands, overrides] = await Promise.all([
        resolveUserCommands(),
        readCommandEnabledOverridesFromUserConfig(),
      ]);
      const items: DataSyncListItem[] = [...commands.values()].map((command) => ({
        key: command.key,
        name: command.name,
        ...(command.description ? { description: command.description } : {}),
        signature: { fileCount: 1, totalBytes: command.content.byteLength },
        // For a single file, the bytes have been read in the list, and the hash is returned directly.
        contentHash: hashContent(command.content),
        enabled: overrides.get(command.filePath) ?? true,
        // When used as a target: the same key command is located in a compatible directory or soft link and will not be overwritten. Only affects this item and does not disable the entire category.
        ...(command.source === "agents"
          ? { overwriteBlockedReason: "compat-directory" as const }
          : command.isSymlink
            ? { overwriteBlockedReason: "target-symlink" as const }
            : {}),
      }));
      return { items, homeDir: resolveUserHomeDir() };
    },

    async getSyncContentHashes(params) {
      const commands = await resolveUserCommands();
      const hashes: Record<string, string> = {};
      for (const key of params.keys) {
        const command = commands.get(key);
        if (command) hashes[key] = hashContent(command.content);
      }
      return { hashes };
    },

    async checkSyncWriteAccess() {
      return await checkRemoteSyncDirectoriesWriteAccess([
        commandsRoot("pixcode"),
        join(resolveUserHomeDir(), ".pixcode", "cli"),
      ]);
    },

    async exportSyncItems(params) {
      const [commands, overrides] = await Promise.all([
        resolveUserCommands(),
        readCommandEnabledOverridesFromUserConfig(),
      ]);
      return {
        sourceHomeDir: resolveUserHomeDir(),
        items: params.keys.map((key) => {
          const command = commands.get(key);
          if (!command) throw new Error(`command sync item not found: ${key}`);
          return {
            key,
            name: command.name,
            relativePath: command.relativePath,
            content: new Uint8Array(command.content),
            enabled: overrides.get(command.filePath) ?? true,
          };
        }),
      };
    },

    async importSyncItems(params) {
      const current = await resolveUserCommands();
      const payloadByKey = new Map(params.payload.items.map((item) => [item.key, item]));
      const results: ImportResult[] = [];
      for (const item of params.items) {
        results.push(await importOne(item, payloadByKey.get(item.key), current));
      }
      await applyCreatedEnabledState(results, payloadByKey);
      return { results: results.map(({ createdPath: _createdPath, ...result }) => result) };
    },
  };
}
