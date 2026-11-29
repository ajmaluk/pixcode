import { createHash, randomBytes } from "node:crypto";
import { constants, existsSync, readdirSync, statSync } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

import { stageE2EAppOutput } from "./e2e-app-output-stage.js";

/*
 * Reuse the shared read-only snapshot during the build (docs/testing/conversation-session-automatic-e2e-ci.md "Reuse the shared snapshot during the build").
 *
 * Reason for repair: Each WDIO process copies a desktop product according to runId and re-seedes an official plug-in cache template.
 * macOS copy-on-write takes almost no time, Windows has no copy-on-write: copy out (~6700 files, 157MB,
 * Among them, the renderer (6650) takes 11s, the seed plug-in cache takes 8–16s, and each batch of the test pool and CI sub-shard
 * Have to pay again. When reusing the build (PIXCODE_E2E_SKIP_BUILD=1), the product and CLI remain unchanged throughout the round and are signed according to the content.
 * Only make it once and use it directly for subsequent batches. After the snapshot is created, it is read-only; once the signature changes, it will be created again. The isolation effect is the same as copying by runId.
 */

const COMPLETE_MARKER = ".pixcode-e2e-snapshot-complete";
const KEEP_SNAPSHOTS = 3;

/** Directory content signature: relative path + size + modification time. Without reading the file content, it takes about 0.3s for 6700 files on Windows */
export function directorySignature(dir: string): string {
  const hash = createHash("sha256");
  const walk = (current: string) => {
    const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        hash.update(`d:${relative(dir, full)}\n`);
        walk(full);
      } else {
        const info = statSync(full);
        hash.update(`f:${relative(dir, full)}:${info.size}:${Math.trunc(info.mtimeMs)}\n`);
      }
    }
  };
  walk(dir);
  return hash.digest("hex").slice(0, 16);
}

/** Signature of a single file (size + modification time). Use this for CLI entry: CLI will not be rebuilt in the same round */
export function fileSignature(file: string): string | null {
  if (!existsSync(file)) return null;
  const info = statSync(file);
  return createHash("sha256")
    .update(`${file}:${info.size}:${Math.trunc(info.mtimeMs)}`)
    .digest("hex")
    .slice(0, 16);
}

/**
 * Take the snapshot under cacheRoot/key; if not, use build to create it in the temporary directory, and then rename it atomically.
 * When multiple processes are created at the same time, only one can be renamed successfully, and the others will lose their temporary directories and use the existing ones.
 * After creation, clear the oldest snapshots, leaving only the most recent ones; skip those that are being used by other operations and cannot be deleted.
 */
export async function ensureSharedSnapshot(input: {
  cacheRoot: string;
  key: string;
  build: (dir: string) => Promise<void>;
  keep?: number;
}): Promise<string> {
  const finalDir = join(input.cacheRoot, input.key);
  if (existsSync(join(finalDir, COMPLETE_MARKER))) return finalDir;
  await mkdir(input.cacheRoot, { recursive: true });
  const tmp = join(input.cacheRoot, `.tmp-${process.pid}-${randomBytes(4).toString("hex")}`);
  try {
    await input.build(tmp);
    await writeFile(join(tmp, COMPLETE_MARKER), new Date().toISOString());
    if (existsSync(finalDir) && !existsSync(join(finalDir, COMPLETE_MARKER))) {
      // Remains of the last build that was interrupted halfway through: no completion mark and cannot be used
      await rm(finalDir, { force: true, recursive: true, maxRetries: 3 });
    }
    try {
      await rename(tmp, finalDir);
    } catch (error) {
      if (!existsSync(join(finalDir, COMPLETE_MARKER))) throw error;
    }
  } finally {
    await rm(tmp, { force: true, recursive: true, maxRetries: 3 }).catch(() => undefined);
  }
  await pruneSnapshots(input.cacheRoot, input.key, input.keep ?? KEEP_SNAPSHOTS);
  return finalDir;
}

async function pruneSnapshots(cacheRoot: string, current: string, keep: number) {
  const entries = (await readdir(cacheRoot, { withFileTypes: true })).filter(
    (e) => e.isDirectory() && !e.name.startsWith(".tmp-"),
  );
  const aged = await Promise.all(
    entries.map(async (e) => ({
      name: e.name,
      mtime: (await stat(join(cacheRoot, e.name))).mtimeMs,
    })),
  );
  aged.sort((a, b) => b.mtime - a.mtime);
  for (const old of aged.slice(keep)) {
    if (old.name === current) continue;
    await rm(join(cacheRoot, old.name), { force: true, recursive: true }).catch(() => undefined);
  }
}

/**
 * Prepare the application directory according to runId, and use the shared snapshot for renderer: the other small directories are copied as usual (the use case will write the startup file into main),
 * The renderer directory puts a link to the shared snapshot (junction for Windows, no administrator rights required).
 * Recursively deleting the running directory only deletes the link itself and does not delete the shared snapshot.
 */
export async function stageE2EAppOutputWithSharedRenderer(input: {
  sourceDir: string;
  destinationDir: string;
  cacheRoot: string;
  linkType?: "junction" | "dir";
}): Promise<{ renderer: string; reused: boolean }> {
  await mkdir(input.destinationDir, { recursive: true });
  const entries = await readdir(input.sourceDir, { withFileTypes: true });
  await Promise.all(
    entries
      .filter((entry) => entry.name !== "renderer")
      .map(async (entry) => {
        const from = join(input.sourceDir, entry.name);
        const to = join(input.destinationDir, entry.name);
        if (entry.isDirectory()) return stageE2EAppOutput(from, to);
        if (!entry.isFile()) throw new Error(`Unsupported E2E app output entry: ${from}`);
        return copyFile(from, to, constants.COPYFILE_FICLONE);
      }),
  );
  const rendererSource = join(input.sourceDir, "renderer");
  if (!existsSync(rendererSource)) return { renderer: "", reused: false };
  const key = directorySignature(rendererSource);
  const existed = existsSync(join(input.cacheRoot, key, COMPLETE_MARKER));
  const renderer = await ensureSharedSnapshot({
    cacheRoot: input.cacheRoot,
    key,
    build: (dir) => stageE2EAppOutput(rendererSource, dir),
  });
  await rm(join(input.destinationDir, "renderer"), { force: true, recursive: true });
  await symlink(
    renderer,
    join(input.destinationDir, "renderer"),
    input.linkType ?? (process.platform === "win32" ? "junction" : "dir"),
  );
  return { renderer, reused: existed };
}
