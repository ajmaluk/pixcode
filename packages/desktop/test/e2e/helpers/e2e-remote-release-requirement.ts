import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

import { SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME } from "@pixcode/shared";

/**
 * The only criterion for whether SSH remote release (mock-cdn/releases/<version>) is needed in this round: the scheduled spec
 * The following modules (relative to packages/desktop) are imported directly or indirectly. See specifications
 * docs/testing/conversation-session-automatic-e2e-ci.md "SSH remote assets automatic preparation".
 *
 * Reason: In the past, we only checked whether the runner was configured with SSH environment variables. CI's SSH credentials are project-level variables, only change the normal spec
 * The MR will also trigger the remote release to rebuild the whole platform; judging by the file name or list will miss the use case of indirect SSH connection through the helper.
 */
export const REMOTE_RELEASE_CONSUMER_MODULES = [
  // The only entry point for SSH target configuration, all use cases that connect to SSH pass through it.
  "test/e2e/helpers/ssh-remote-p0.ts",
  // The following helpers directly read this staged release.
  "test/e2e/helpers/remote-restart-stale-daemon.ts",
  "test/e2e/helpers/source-server-update-fixture.ts",
  "test/e2e/helpers/ssh-version-policy-fixture.ts",
] as const;

/** The directory distributed by runnerEnv after onPrepare stage remote release; the worker only recognizes it. */
export const REMOTE_RELEASE_DIR_ENV = "PIXCODE_E2E_REMOTE_RELEASE_DIR";

// Overrides `import x from`, `import type x from`, `export x from`, `import "x"` and `import("x")`.
// No distinction between types of imports: Too much preparation will not make mistakes, but too little preparation will cause the use case to fail at the bottom.
const IMPORT_SPECIFIER_PATTERN =
  /(?:\b(?:import|export)\b[^"'`;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/gu;

export async function listSpecsRequiringRemoteRelease({
  desktopDir,
  specFiles,
  readText = (path: string) => readFile(path, "utf8"),
}: {
  desktopDir: string;
  /** The spec path relative to desktopDir, which is the output of resolveE2EScheduledSpecFiles. */
  specFiles: string[];
  readText?: (path: string) => Promise<string>;
}): Promise<string[]> {
  const e2eRoot = resolve(desktopDir, "test/e2e");
  const consumers = new Set(
    REMOTE_RELEASE_CONSUMER_MODULES.map((path) => resolve(desktopDir, path)),
  );
  // First build the complete import graph, and then search in reverse from consumer. When awaiting recursively by module, the circular import will wait for itself
  // Hanging due to unfinished Promise; when multiple specs are traversed in parallel, recording "in progress" as false will cause misjudgment.
  const importsByFile = new Map<string, string[]>();
  let frontier = specFiles.map((spec) => resolve(desktopDir, spec));
  while (frontier.length > 0) {
    const pending = [...new Set(frontier)].filter((file) => !importsByFile.has(file));
    for (const file of pending) importsByFile.set(file, []);
    const parsed = await Promise.all(
      pending.map(async (file) => {
        // The consumer itself is the endpoint and does not need to be read.
        if (consumers.has(file)) return [];
        try {
          return [...(await readText(file)).matchAll(IMPORT_SPECIFIER_PATTERN)]
            .map((match) => resolveE2EModule(match[1]!, file, desktopDir, e2eRoot))
            .filter((target): target is string => target !== null);
        } catch {
          // Paths that cannot be parsed do not affect the determination; the actual missed determination is the worker's fault.
          return [];
        }
      }),
    );
    pending.forEach((file, index) => importsByFile.set(file, parsed[index]!));
    frontier = parsed.flat();
  }

  const importers = new Map<string, string[]>();
  for (const [file, targets] of importsByFile) {
    for (const target of targets) importers.set(target, [...(importers.get(target) ?? []), file]);
  }
  const reaching = new Set<string>();
  const queue = [...consumers];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (reaching.has(file)) continue;
    reaching.add(file);
    queue.push(...(importers.get(file) ?? []));
  }
  return specFiles.filter((spec) => reaching.has(resolve(desktopDir, spec)));
}

/** Only follow relative paths and #e2e/* aliases (package.json imports) within test/e2e; packages and #src do not affect the determination. */
function resolveE2EModule(
  specifier: string,
  fromFile: string,
  desktopDir: string,
  e2eRoot: string,
): string | null {
  let base: string;
  if (specifier.startsWith("#e2e/")) base = resolve(desktopDir, "test/e2e", specifier.slice(5));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null;
  if (relative(e2eRoot, base).startsWith("..")) return null;
  // Whether you write .js suffix or no suffix in the source code, the actual files are all .ts.
  return base.endsWith(".ts") ? base : `${base.replace(/\.js$/u, "")}.ts`;
}

/**
 * Bottom line: The SSH configuration entry is called after reading the configuration. When import determines that a use case is missing, onPrepare does not prepare for release.
 * Fail directly here to prevent use cases from running far away from the root cause with old or missing products.
 * Using existsSync: The caller read*SSHRuntimeConfig is a synchronous API and is called directly by more than 160 use cases.
 */
export function assertRemoteReleaseStaged(
  caseMarker: string,
  env: Record<string, string | undefined> = process.env,
): void {
  // Packaged applications use the release source configured with the package, do not read mock-cdn, and do not use onPrepare or stage.
  if (env.PIXCODE_E2E_PACKAGED_APP_PATH?.trim()) return;
  const releaseDir = env[REMOTE_RELEASE_DIR_ENV]?.trim();
  if (releaseDir && existsSync(join(releaseDir, SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME)))
    return;
  throw new Error(
    `${caseMarker}: This spec requires a remote release, but onPrepare did not prepare one (${REMOTE_RELEASE_DIR_ENV}=${releaseDir ?? ""}).` +
      `Check whether it imports one of ${REMOTE_RELEASE_CONSUMER_MODULES.join(", ")} (see e2e-remote-release-requirement.ts)`,
  );
}
