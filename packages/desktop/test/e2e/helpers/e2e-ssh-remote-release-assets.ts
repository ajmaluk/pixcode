import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME,
  SOURCE_SERVER_RELEASE_TARGETS,
  sourceServerReleaseDescriptorSchema,
} from "@pixcode/shared";

/**
 * The scope of remote resource readiness judgment.
 * - `all`: Default (server queue, local machine), the descriptor must be registered for four platforms and the corresponding archives exist. If missing, the all-platform entrance will be called.
 * - `linux`: CI and local Docker runner declare "only Linux targets are needed this time", and the descriptor must register two Linux targets.
 *   And the corresponding archive exists. If it is missing, `PIXCODE_ENV=test pnpm prepare:remote-assets:linux` will be called, and the full platform entrance will never be called.
 */
export type SshRemoteReleaseScope = "all" | "linux";

/** The native Docker runner declares scoped environment variables to wdio. */
export const SSH_REMOTE_RELEASE_SCOPE_ENV = "PIXCODE_E2E_REMOTE_RELEASE_SCOPE";

export interface SshRemoteReleasePrepareRequest {
  /** The script name of the root package.json. */
  script: "prepare:remote-assets" | "prepare:remote-assets:linux";
  /** Variables superimposed to the child process environment. */
  env: Record<string, string>;
  /** Parameters appended to the script; `--skip-agent-build` is included only when the agent has actually been built in this round. */
  args: string[];
}

export interface EnsureSshRemoteReleaseAssetsOptions {
  /**
   * The release directory used by SSH remote runtime (packages/desktop/mock-cdn/releases/<version>).
   */
  releaseDir: string;
  /** Readiness judgment range, default `all`. */
  scope?: SshRemoteReleaseScope;
  /** The CI installation package must come from the current submission; it is not uploaded when the local runner is managed by source code fingerprint. */
  buildRevision?: string;
  /**
   * Whether the agent bundle is actually built in this round of onPrepare. Only when true, the packager will skip the agent construction of the first target;
   * Just checking for entry existence (PIXCODE_E2E_SKIP_AGENT_BUILD=1) does not count, the bundles in the workspace at that time may be from old builds.
   */
  agentBundleBuiltThisRun?: boolean;
  /**
   * Execute the callback of the prepare script (→ @pixcode/server-cli stage:remote-assets) of the root package.json,
   * Injected by wdio.conf.ts to reuse runPnpmWorkspaceCommand (handling CI HOME/NODE_OPTION/
   * Windows shell). The script name and environment are determined by this helper on a scope basis.
   */
  prepareReleaseAssets: (request: SshRemoteReleasePrepareRequest) => void | Promise<void>;
  /** File existence check, default fs/promises access; test injection fake implementation. */
  exists?: (path: string) => boolean | Promise<boolean>;
  /** Read descriptor text, default fs/promises readFile; test injection fake implementation. */
  readText?: (path: string) => Promise<string>;
  /** Write the build receipt, and only record the submission after the product is all ready. */
  writeText?: (path: string, text: string) => Promise<void>;
  /** Log output, default console.log; test injection spy. */
  onInfo?: (message: string) => void;
}

const LINUX_RELEASE_TARGETS = SOURCE_SERVER_RELEASE_TARGETS.filter((target) =>
  target.startsWith("linux-"),
);

const PREPARE_REQUESTS: Record<
  SshRemoteReleaseScope,
  Omit<SshRemoteReleasePrepareRequest, "args">
> = {
  all: { script: "prepare:remote-assets", env: {} },
  // The E2E desktop side fixes PIXCODE_ENV=test; the remote server compiles PIXCODE_ENV when building, and both ends must be consistent.
  linux: { script: "prepare:remote-assets:linux", env: { PIXCODE_ENV: "test" } },
};

export function resolveSshRemoteReleaseScope(env: NodeJS.ProcessEnv): SshRemoteReleaseScope {
  const value = env[SSH_REMOTE_RELEASE_SCOPE_ENV]?.trim();
  if (!value) return "all";
  if (value === "linux") return "linux";
  throw new Error(
    `[e2e] ${SSH_REMOTE_RELEASE_SCOPE_ENV} only allows linux or an empty value; got ${value}`,
  );
}

async function defaultExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

const RELEASE_TARGETS_BY_SCOPE: Record<SshRemoteReleaseScope, readonly string[]> = {
  all: SOURCE_SERVER_RELEASE_TARGETS,
  linux: LINUX_RELEASE_TARGETS,
};

// Bug root cause: The release product has been switched to descriptor + archive structure (stage:remote-assets →
// remoteAssetRelease.ts collectSourceServerRemoteReleaseArchives), old manifest-<platform>.json
// It is no longer produced; continuing to use it as a sentinel will make the new layout permanently "incomplete". Here we directly reuse the target and @pixcode/shared
// descriptor file name constant to avoid drifting again.
// Bug root cause (!3777 review CR-02): The whole platform judgment originally only looked at the file existence. Linux range rebuild replaces only two Linux
// The target and descriptor only register them, and the old darwin archive remains in the directory; when switching back to all, it will be treated as complete and reused.
// The remote darwin installation cannot find the target according to the descriptor and fails in the connection phase. The two ranges are uniformly judged by descriptor:
// Each target within the scope must be registered in the descriptor and the corresponding archive exists.
async function listMissingReleaseAssets(
  releaseDir: string,
  targets: readonly string[],
  exists: (path: string) => boolean | Promise<boolean>,
  readText: (path: string) => Promise<string>,
): Promise<string[]> {
  const descriptorPath = join(releaseDir, SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME);
  let listed: Set<string>;
  try {
    const parsed = sourceServerReleaseDescriptorSchema.parse(
      JSON.parse(await readText(descriptorPath)),
    );
    listed = new Set(parsed.archives.map((archive) => archive.target));
  } catch {
    return [SOURCE_SERVER_RELEASE_DESCRIPTOR_FILE_NAME];
  }
  const missing: string[] = [];
  for (const target of targets) {
    const fileName = `pixcode-server-${target}.tar.gz`;
    if (!listed.has(target)) missing.push(`${target} (not listed in descriptor)`);
    else if (!(await exists(join(releaseDir, fileName)))) missing.push(fileName);
  }
  return missing;
}

/**
 * Bug root cause: CI only build:remote:assets job will produce mock-cdn/releases/<version>, and run in
 * The work slot of the general macos runner; conversation e2e runs in the dedicated e2e runner, mock-cdn workspace
 * The persistent directories are not connected to each other, and the directories are named according to version numbers - the dedicated runner will inevitably lack a new version after each version bump.
 * release, onPrepare is directly fatal (2026-09-11 MR 2606 3.12.0 missing directory is the problem).
 *
 * Change to: When the SSH environment is ready but the product is incomplete, prepare is automatically executed first; CI must also check the current submission receipt,
 * Different source codes of the same version cannot be reused. The fail-closed error will be thrown if it is still incomplete after prepare.
 *
 * The idempotent criterion uses descriptor + target archive instead of directory existence:
 * beginSourceServerRemoteReleaseGeneration delete descriptor and archive at the beginning of generation
 * It is written back atomically after all is collected, so the existence of the descriptor means that the current generation is complete; the prepare is canceled or timed out midway.
 * The semi-finished product directory will be persisted across jobs (the directory is named according to the version), and the old "skip if the directory exists" criterion will make subsequent runs of the same version
 * Self-healing is always skipped, and e2e fails with symptoms far away from the root cause such as the remote server bundle is missing, and requires manual deletion of the directory to recover.
 *
 * @returns Whether automatic prepare is executed (false means release has been completed and reused directly).
 */
export async function ensureSshRemoteReleaseAssets(
  options: EnsureSshRemoteReleaseAssetsOptions,
): Promise<boolean> {
  const { prepareReleaseAssets, releaseDir } = options;
  const scope = options.scope ?? "all";
  const exists = options.exists ?? defaultExists;
  const readText = options.readText ?? ((path: string) => readFile(path, "utf8"));
  const writeText =
    options.writeText ?? ((path: string, text: string) => writeFile(path, text, "utf8"));
  const buildRevision = options.buildRevision?.trim();
  const receiptPath = join(releaseDir, ".e2e-build-revision");
  const onInfo = options.onInfo ?? ((message: string) => console.log(message));
  const listMissing = () =>
    listMissingReleaseAssets(releaseDir, RELEASE_TARGETS_BY_SCOPE[scope], exists, readText);
  // Bug root cause (!3777 review CR-01 round 2): The packager used to always skip agent builds in E2E. Skip agent build
  // Running (Windows sharding child, etc.) only checks the existence of the entry. The old bundle will be entered into the archive and the current submission receipt will be written.
  // Afterwards, the same submission run kept reusing the wrong version of the package. Only the agent that has been actually built in this round will be reused; otherwise, the first target will be rebuilt as usual.
  const request: SshRemoteReleasePrepareRequest = {
    ...PREPARE_REQUESTS[scope],
    args: options.agentBundleBuiltThisRun === true ? ["--skip-agent-build"] : [],
  };

  const missing = await listMissing();
  // CI retains the same version of the installation package across jobs; only if the files are complete, the old package that lacks the execution bit before repair will continue to be uploaded.
  const revisionMatches =
    !buildRevision || (await readText(receiptPath).catch(() => "")).trim() === buildRevision;
  if (missing.length === 0 && revisionMatches) {
    return false;
  }

  onInfo(
    `[e2e] SSH remote assets missing, incomplete or stale (scope=${scope}): ${releaseDir} ` +
      `(missing: ${missing.join(", ")}; expected revision: ${buildRevision ?? "local"}); auto-running pnpm ${request.script}`,
  );
  // Invalidate old receipts first to avoid prepare failing midway but leaving complete old files, which will be mistaken for this build by the next run.
  if (buildRevision && (await exists(receiptPath))) await writeText(receiptPath, "");
  await prepareReleaseAssets(request);

  const stillMissing = await listMissing();
  if (stillMissing.length > 0) {
    throw new Error(
      `[e2e] ${request.script} completed but release still incomplete: ${releaseDir} ` +
        `(missing: ${stillMissing.join(", ")})`,
    );
  }

  if (buildRevision) await writeText(receiptPath, buildRevision);

  return true;
}
