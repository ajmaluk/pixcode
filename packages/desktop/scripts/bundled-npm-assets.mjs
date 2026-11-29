// Packaged with npm: The desktop agent runs on Electron Node. When the user machine does not have Node installed, npm/npx of stdio MCP
// Fallback to this stage's npm (spec: apps/pixcode-cli/docs/design/v2/mcp-node-fallback.md).
//
// Why download registry tarball instead of adding pnpm dependency: the warehouse uses node-linker=hoisted, npm package
// npm/npx bin will be linked into the root node_modules/.bin, covering the developer's own npm (the new npm does not yet support warehouses
// Locked Node iteration). Here, the fixed version + registry sha512 is downloaded and cached, and the development tool chain is not affected.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import { downloadPrebuiltArchive } from "../../../scripts/prebuilt-binary-download.mjs";
import { extractPrebuiltArchive } from "../../../scripts/prebuilt-binary-extract.mjs";

// engines.node must accept the Node that comes with Electron (Electron 44 = Node 24.21); the summary will be updated synchronously when upgrading.
export const BUNDLED_NPM_VERSION = "12.2.0";
export const BUNDLED_NPM_INTEGRITY =
  "sha512-ZsJjKpTnlmSXOLLXiU1xDCzC4Wlok4IwZmh/aw2KUuXytU7q6qMv/cUT7MoeSf95Slwuw/lRXYefGzGCspHPNQ==";
/** The location relative to the glm directory (the directory where pixcode.cjs is located); the same convention as bootstrap mcp-node-fallback.ts. */
export const BUNDLED_NPM_STAGED_SEGMENTS = ["node-runtime", "npm"];
const NPM_REGISTRY_TARBALL_BASE = "https://registry.npmjs.org/npm/-/";
const NPM_TARBALL_PACKAGE_DIR = "package";
const NPM_REQUIRED_ENTRIES = ["bin/npm-cli.js", "bin/npx-cli.js"];
const NPM_RUN_SCRIPT_SPAWN_ARGS = [
  "node_modules",
  "@npmcli",
  "run-script",
  "lib",
  "make-spawn-args.js",
];
const NPM_RUN_SCRIPT_SPAWN_OPTIONS = `  const spawnOpts = {
    env: spawnEnv,
    stdioString,
    stdio,
    cwd: path,
    shell: scriptShell,
  }`;
const NPM_RUN_SCRIPT_HIDDEN_SPAWN_OPTIONS = `  const spawnOpts = {
    env: spawnEnv,
    stdioString,
    stdio,
    cwd: path,
    shell: scriptShell,
    // PixCode modification: The outer hidden parameters are not recursive; the npm sub-shell of Electron Node needs to hide the blank window separately.
    windowsHide: process.platform === 'win32' && process.versions.electron !== undefined,
  }`;
// npm help is not supported; removing documentation and man pages saves about 3MB.
const EXCLUDED_TOP_LEVEL_ENTRIES = new Set(["docs", "man"]);
const SHA512_PREFIX = "sha512-";

export function bundledNpmTarballUrl(version) {
  return `${NPM_REGISTRY_TARBALL_BASE}npm-${version}.tgz`;
}

/**
 * Verify and cache the tarball, unpack it and copy it into `<glmDir>/node-runtime/npm`. Return to the npm root directory after stage.
 * download/extract can be injected, no network required for testing.
 */
export async function stageBundledNpm({
  cacheDir,
  download = downloadPrebuiltArchive,
  extract = extractPrebuiltArchive,
  glmDir,
  integrity = BUNDLED_NPM_INTEGRITY,
  version = BUNDLED_NPM_VERSION,
}) {
  const tarballPath = await ensureVerifiedTarball({ cacheDir, download, integrity, version });
  const workDir = await mkdtemp(join(tmpdir(), "pixcode-bundled-npm-"));
  try {
    extract({ archiveExt: "tgz", archivePath: tarballPath, cwd: workDir, extractDir: workDir });
    const packageRoot = join(workDir, NPM_TARBALL_PACKAGE_DIR);
    await assertNpmEntries(packageRoot);
    await patchNpmRunScriptWindowsHide(packageRoot);
    const targetRoot = join(glmDir, ...BUNDLED_NPM_STAGED_SEGMENTS);
    await rm(targetRoot, { force: true, recursive: true });
    await cp(packageRoot, targetRoot, {
      filter: (source) => !isExcludedTopLevelEntry(packageRoot, source),
      recursive: true,
    });
    return targetRoot;
  } finally {
    await rm(workDir, { force: true, recursive: true });
  }
}

async function ensureVerifiedTarball({ cacheDir, download, integrity, version }) {
  const tarballPath = join(cacheDir, `npm-${version}.tgz`);
  if (await isTarballValid(tarballPath, integrity)) return tarballPath;

  await mkdir(cacheDir, { recursive: true });
  const temporaryPath = `${tarballPath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await download(bundledNpmTarballUrl(version), temporaryPath);
    if (!(await isTarballValid(temporaryPath, integrity))) {
      throw new Error(`[bundled-npm] sha512 mismatch for npm@${version}`);
    }
    await rename(temporaryPath, tarballPath);
    return tarballPath;
  } finally {
    await rm(temporaryPath, { force: true });
  }
}

async function isTarballValid(tarballPath, integrity) {
  try {
    return (await sha512Integrity(tarballPath)) === integrity;
  } catch {
    return false;
  }
}

function sha512Integrity(path) {
  return new Promise((resolvePromise, rejectPromise) => {
    const hash = createHash("sha512");
    createReadStream(path)
      .on("error", rejectPromise)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => resolvePromise(`${SHA512_PREFIX}${hash.digest("base64")}`));
  });
}

async function assertNpmEntries(packageRoot) {
  for (const entry of NPM_REQUIRED_ENTRIES) {
    const entryPath = join(packageRoot, ...entry.split("/"));
    try {
      await access(entryPath);
    } catch (error) {
      throw new Error(`[bundled-npm] missing npm entry ${entry} in ${packageRoot}`, {
        cause: error,
      });
    }
  }
}

async function patchNpmRunScriptWindowsHide(packageRoot) {
  const sourcePath = join(packageRoot, ...NPM_RUN_SCRIPT_SPAWN_ARGS);
  const source = await readFile(sourcePath, "utf8");
  if (source.split(NPM_RUN_SCRIPT_SPAWN_OPTIONS).length !== 2) {
    throw new Error(
      "[bundled-npm] expected one run-script spawn-options block; review the npm patch",
    );
  }
  await writeFile(
    sourcePath,
    source.replace(NPM_RUN_SCRIPT_SPAWN_OPTIONS, NPM_RUN_SCRIPT_HIDDEN_SPAWN_OPTIONS),
  );
}

function isExcludedTopLevelEntry(packageRoot, source) {
  const relativePath = relative(packageRoot, source);
  return !relativePath.includes(sep) && EXCLUDED_TOP_LEVEL_ENTRIES.has(basename(source));
}
