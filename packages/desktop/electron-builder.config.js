/* eslint-disable max-lines -- Electron Builder config keeps related packaging hooks together so build order stays explicit. */
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { HELPER_APP_NAME } from "@pixcode/pixcode-cua/broker/helperConstants";
import { runCommand, runCommandAndReadStdout } from "../../scripts/spawn-command.mjs";
import { loadBuiltinProviderConfig } from "../../scripts/builtin-provider-config.mjs";
import { noticesFileName, stageElectronNotices } from "../../scripts/third-party-notices.mjs";
import { resolveNativeSearchReleasePlan } from "../../scripts/native-search-tools-config.mjs";
import { getBuildMetadata } from "./scripts/build-metadata.mjs";
import { collectRuntimeModuleClosureEntries } from "./scripts/runtime-dependency-closure.mjs";
import {
  resolvePackagedNodePtyPrebuildPath,
  restoreTargetNodePtyPrebuild,
} from "./scripts/node-pty-package-assets.mjs";
import { cleanupPackagedSourcemaps } from "./scripts/packaged-sourcemap-cleanup.mjs";
import { pruneIncompatiblePlatformPackages } from "./scripts/packaged-platform-dependency-prune.mjs";
import { getTargetPlatform } from "./scripts/target-platform.mjs";
import {
  pixcodeBrand,
  resolveDesktopArtifactSuffix,
  resolveDesktopProductIdentity,
} from "./scripts/desktop-product-identity.mjs";
import { createWindowsPowerShellSecurityArgs } from "./scripts/powershell-command.mjs";
import { writeWindowsUpdatePublisher } from "./scripts/windows-update-publisher.mjs";
import {
  isSharpRequiredByComputerUse,
  verifyStagedSharp,
} from "./scripts/sharp-package-assets.mjs";
import { isRealComputerUseProducerInstalled } from "./scripts/computer-use-producer.mjs";
import {
  MAC_ELECTRON_LANGUAGES,
  findMissingMacElectronLocales,
  resolveMacElectronFrameworkResourcesDir,
} from "./scripts/mac-electron-locales.mjs";
import { verifyStagedKoffi } from "./scripts/koffi-package-assets.mjs";
import {
  finalizePackagedWindowsCuaHelper,
  resolveElectronBuilderWindowsTarget,
} from "./scripts/windows-cua-helper-assets.mjs";
import {
  findDesktopNativePackageViolations,
  createDesktopNativePackagePrunePatterns,
  parseAsarListWithPackState,
} from "./scripts/desktop-native-package-policy.mjs";
import { replaceAppAsarFromStaging } from "./scripts/app-asar-repack.mjs";
import {
  patchNsisInstallSectionFile,
  patchNsisInstallUtilFile,
  restoreNsisInstallSectionFileSync,
} from "./scripts/patch-nsis-install-section.mjs";

const buildMetadata = getBuildMetadata();
const targetPlatform = getTargetPlatform();
// Reason for fix: The Windows Chrome import portal has been temporarily hidden, and the default installation package should no longer carry, sign or verify native helpers.
// The code and full supply chain are retained behind an explicit opt-in, allowing for future restoration without impacting the current release process.
const shouldPackageWindowsBrowserImportHelper =
  targetPlatform.os === "win32" && process.env.PIXCODE_ENABLE_WINDOWS_BROWSER_IMPORT === "1";
const builtinProviderConfig = await loadBuiltinProviderConfig();
const desktopProductIdentity = resolveDesktopProductIdentity({
  ...process.env,
  PIXCODE_ENV: builtinProviderConfig.environment,
});
const nativeSearchReleasePlan = resolveNativeSearchReleasePlan({
  platform: targetPlatform.os,
  arch: targetPlatform.arch,
});
const rawMacSigningIdentity = process.env.APPLE_SIGNING_IDENTITY || process.env.CSC_NAME;
const macSigningIdentity =
  rawMacSigningIdentity?.replace(/^Developer ID Application:\s*/, "") ?? null;
const shouldEnableMacSigning =
  process.env.PIXCODE_ENABLE_MAC_SIGN === "1" && Boolean(macSigningIdentity);
const workspaceRoot = resolve(import.meta.dirname, "../..");
const desktopPackageRoot = import.meta.dirname;
// Computer Use Helper (macOS .app, Windows runtime) is only packaged with the real producer; the open source placeholder package skips package resources and verification.
const shouldPackageComputerUseHelper = isRealComputerUseProducerInstalled({ desktopPackageRoot });
const HELPER_FILENAME = "pixcode-browser-import-helper.exe";
// The Windows entry shim of the pre-installed tool will be copied to the user's pre-installed bin directory and run directly by the Agent. It must have the same signature as the App.
const PREINSTALLED_ENTRY_SHIM = "preinstalled-entry-shim/pixcode-preinstalled-entry-shim.exe";
const BROWSER_IMPORT_HELPER = `browser-import/${HELPER_FILENAME}`;
const runtimeModuleLookupRoots = [
  desktopPackageRoot,
  workspaceRoot,
  resolve(desktopPackageRoot, "node_modules", ".pnpm", "node_modules"),
  resolve(workspaceRoot, "node_modules", ".pnpm", "node_modules"),
];
const desktopDistDir = process.env.PIXCODE_DESKTOP_DIST_DIR || "dist";
const bundledCuaHelperSource = resolve(
  desktopPackageRoot,
  "bundled-cua-helper",
  targetPlatform.arch,
  HELPER_APP_NAME,
);
const DEFAULT_ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/";
// `pnpm exec asar` depends on `.bin/asar`, but @electron/asar is only a passing dependency of electron-builder.
// Linux CI (pnpm hoisted) often cannot parse the binary, and `asar list` does not run, that is, exit 1.
// Explicitly rely on @electron/asar and use Node to directly execute the CLI to avoid inconsistent shims across platforms.
const requireFromConfig = createRequire(import.meta.url);
let nsisInstallSectionPatched = false;
let nsisInstallSectionOriginalSource = null;
let nsisInstallSectionPath = null;
const desktopElectronVersion = requireFromConfig("./package.json").devDependencies.electron;
const asarCliPath = resolve(
  dirname(requireFromConfig.resolve("@electron/asar/package.json")),
  "bin",
  "asar.js",
);
const REQUIRED_ASAR_RUNTIME_MODULES = [
  "module-details-from-path",
  "@opentelemetry/api-logs",
  // Bugfix: telemetry's OTLP exporter will load sdk-metrics during the startup phase. pnpm development status is available from
  // The workspace root directory is resolved, but electron-builder will not stably copy this hoisted dependency, causing the installation package to crash upon startup.
  // Inject sdk-metrics as the closure root while recursively bringing along its OpenTelemetry runtime dependencies.
  "@opentelemetry/sdk-metrics",
  // Bugfix: Local TTFT/renderer action tracking exporter for main process uses OTLP proto export chain. Under pnpm hoisted layout
  // electron-builder will type otlp-transformer into app.asar, but misses copying its transitive dependency protobufjs, and the installed application will report when it is started.
  // Cannot find module protobufjs/minimal (reproduced by actual measurement on the open source side 3.14.0 arm64 DMG). With two proto exporters
  // As a closure root injection, it recursively brings together the entire chain of otlp-transformer, protobufjs and @protobufjs/*.
  "@opentelemetry/exporter-trace-otlp-proto",
  "@opentelemetry/exporter-metrics-otlp-proto",
  "pngjs",
  // Bugfix: @arms/rum-core declares @babel/runtime as peerDependency, which can be parsed by peer during pnpm installation.
  // However, when electron-builder re-uploads app.asar, it will not stably bring the peer runtime with it because the @arms/rum-electron ontology is included in the package.
  // The error message "Cannot find module '@babel/runtime/helpers/interopRequireDefault'" has appeared online when the installation package is started.
  // Here @babel/runtime is explicitly injected as the closure root to ensure that the buried link of the ARMS main process can be resolved in the production package.
  "@babel/runtime",
  // Bugfix: The proxy connectivity detection of @pixcode/services will dynamically require("undici") to get the ProxyAgent.
  // Although tsup merges the services code into the main/host product, it does not inline the runtime require package.
  // The electron-builder product may miss the hoisted undici, and eventually the mac installation package will report Cannot find module "undici" when it is started.
  // Here, undici is forcibly injected into app.asar like other covert dependencies to prevent users from directly crashing the main process in installed applications.
  "undici",
  // node-forge has always been only written in the verification list of bundle.mjs, relying on electron-builder to enter app.asar;
  // This is the same kind of hidden danger as yauzl leaking pend - the modules required by the verification must be completed by someone. node-forge has no child dependencies,
  // The afterPack scan will skip it when it is already in the product, leaving the existing packaging results unchanged.
  "node-forge",
  // Main statically relies on PKIjs; collect its complete closure and verify the product to avoid packet leakage after pnpm deduplication.
  "pkijs",
  // Starting from 2.7.0, services adds a feedback log compression link and introduces yazl; 2.6.0 does not have this startup dependency.
  // Under the pnpm hoisted layout, yazl may be included in app.asar, but the sub-dependency buffer-crc32 has not been included in the product with the package;
  // Here, yazl is explicitly injected as the closure root, allowing the recursive dependency collection to complete all the dependencies required for the ZIP packaging link.
  "yazl",
  // After yauzl becomes a direct production dependency of desktop/services, pnpm list --prod will
  // Remove duplication into an empty node with no sub-dependencies; the pnpm collector of electron-builder will be based on the empty node registered first.
  // Skip the one with the complete subtree at the end, so app.asar contains yauzl but does not have its runtime dependency pend.
  // It is not until the bundle verification stage that "missing runtime dependency pend" is reported. Here, yauzl is injected as the closure root,
  // Be consistent with the verification list of bundle.mjs and let the recursive dependency collection add pend to the product.
  "yauzl",
  // Bugfix: After Feishu SDK is externalized to desktop main/host, the installation package must be able to parse it from app.asar when running.
  // The scoped package is explicitly injected here to avoid Cannot find module being reported when the development state is normal and the production package is started.
  "@larksuiteoapi/node-sdk",
  // Although ssh2 is entered into app.asar in production mode, its dependency chain is occasionally missed by electron-builder.
  // The online error "Cannot find module 'asn1' (Require stack: ssh2 keyParser)" has appeared.
  // Here, the ssh2 key dependency chain is injected together to prevent remote SSH connections from directly failing due to missing packages in installed applications.
  "asn1",
  "bcrypt-pbkdf",
  "tweetnacl",
  // The pnpm collector in 26.17.0 may still miss deduped transitive dependencies. Expand the complete closure with the updater entry,
  // Works with existing afterPack completion and end-product validation to prevent MODULE_NOT_FOUND from being exposed until after installation.
  "electron-updater",
  // electron-updater → builder-util-runtime → debug runtime require("ms").
  // pnpm hoisted Under layout electron-builder Occasionally, the copy of this leaf dependency is missed;3.4.0(ci/cua-v0.3.17 Take a taxi)
  // When the installation package is triggered online, it reports Cannot find module 'ms' (Require stack: debug/src/common.js).
  // The automatic update link crashes directly. ms is a leaf package. Explicit injection allows debug to be stably parsed in app.asar.
  "ms",
];
// The pacman dependency must use the package name in the official Arch repository. The default history collection of electron-builder contains
// libappindicator-gtk3/http-parser has been removed and lacks the runtime libraries actually required by Electron; explicit
// Maintain minimal runtime closures to avoid pacman -U failing to resolve dependencies or exposing missing libraries at startup.
const PACMAN_RUNTIME_DEPENDENCIES = [
  "gtk3",
  "nss",
  "libxss",
  "libxtst",
  "libnotify",
  "alsa-lib",
  "mesa",
  "xdg-utils",
];

const WINDOWS_INSTALL_MANIFEST_NAME = ".pixcode-install-manifest";

async function writeWindowsInstallManifest(context) {
  if (context.electronPlatformName !== "win32") return;

  const root = context.appOutDir;
  const files = [];
  const visit = async (directory, relativeDirectory = "") => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      const absolutePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(absolutePath, relativePath);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        files.push(relativePath.replaceAll("/", "\\"));
      }
    }
  };

  await visit(root);
  files.sort();
  await writeFile(join(root, WINDOWS_INSTALL_MANIFEST_NAME), `${files.join("\r\n")}\r\n`, "utf8");
}

function resolveElectronDownloadMirror(env = process.env) {
  const existingMirror =
    env.PIXCODE_ELECTRON_RUNTIME_MIRROR ||
    env.NPM_CONFIG_ELECTRON_MIRROR ||
    env.npm_config_electron_mirror ||
    env.npm_package_config_electron_mirror ||
    env.ELECTRON_MIRROR;
  if (existingMirror?.trim()) {
    return existingMirror.trim();
  }

  return DEFAULT_ELECTRON_MIRROR;
}

function assertPackagedMacElectronLocales(context) {
  if (context.electronPlatformName !== "darwin") return;
  // The .app name is based on the productFilename of electron-builder and has the same origin as the asar path of the same file.
  const resourcesDir = resolveMacElectronFrameworkResourcesDir(
    join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`),
  );
  const missing = findMissingMacElectronLocales(resourcesDir);
  if (missing.length > 0) {
    // When the language package name does not match, electron-builder will silently delete all lprojs, and 3.16.2 lost the video menu copy as a result.
    throw new Error(
      `Packaged PixCode is missing Electron locales: ${missing.map((l) => `${l}.lproj`).join(", ")} in ${resourcesDir}`,
    );
  }
}

function assertPackagedCuaHelper(context) {
  if (targetPlatform.os !== "darwin" || !shouldPackageComputerUseHelper) return;
  const appPath = join(
    context.appOutDir,
    `${desktopProductIdentity.productName}.app`,
    "Contents",
    "Resources",
    "cua-helper",
    HELPER_APP_NAME,
  );
  if (!existsSync(appPath)) {
    throw new Error(`Packaged PixCode is missing bundled Computer Use Helper: ${appPath}`);
  }
}
const shouldEnableWindowsVsign =
  process.platform === "win32" && process.env.PIXCODE_ENABLE_WINDOWS_SIGN === "1";
const commandStdoutMaxBuffer = 64 * 1024 * 1024;
// The product suffix only marks the backend environment (_TEST); the identity is distinguished by productName, and the Preview package of the production backend has no suffix.
const desktopArtifactEnvSuffix = resolveDesktopArtifactSuffix(process.env);

// Preview is an internally signed test package. CI explicitly turning on macOS signing without identity must fail before generating an unsigned package,
// Avoid "product existence" being mistaken for having gone through the same signature link as the production version.
if (
  desktopProductIdentity.flavor === "preview" &&
  process.env.PIXCODE_ENABLE_MAC_SIGN === "1" &&
  !macSigningIdentity
) {
  throw new Error(
    "PixCode Preview macOS packaging requires APPLE_SIGNING_IDENTITY or CSC_NAME when PIXCODE_ENABLE_MAC_SIGN=1",
  );
}

const PACKAGING_PRUNE_PATTERNS = [
  "!**/*.map",
  "!**/*.pdb",
  "!**/__tests__/**",
  "!**/test/**",
  "!**/tests/**",
  "!**/example/**",
  "!**/examples/**",
  "!**/README*",
  "!**/CHANGELOG*",
  "!**/CONTRIBUTING*",
  "!**/CODE_OF_CONDUCT*",
  "!**/SECURITY*",
  // The pnpm collector of 26.17 collects packages according to the lockfile all-platform map, and will bring pure build-time dependencies into app.asar
  // (2026-10-26 package-by-package reconciliation with 26.8.1 product asar +24MB uncompressed). The following are verified zero runtime references:
  // - shadcn is the component scaffolding CLI of @pixcode/ui mistakenly declared in production, along with @ts-morph/ts-morph,
  //   @babel ecology and caniuse-lite/browserslist/baseline-browser-mapping data package;
  // - node-gyp/node-addon-api is the CUA native module building tool chain;
  // - cpu-features/nan is an optional native acceleration for ssh2, ssh2 will automatically downgrade when missing.
  // @babel/runtime may be required when the package library is run, followed by the entire directory being excluded and then re-included.
  "!node_modules/shadcn/**",
  "!node_modules/@ts-morph/**",
  "!node_modules/ts-morph/**",
  "!node_modules/@babel/**",
  "node_modules/@babel/runtime/**",
  "!node_modules/caniuse-lite/**",
  "!node_modules/browserslist/**",
  "!node_modules/baseline-browser-mapping/**",
  "!node_modules/node-gyp/**",
  "!node_modules/node-addon-api/**",
  "!node_modules/cpu-features/**",
  "!node_modules/nan/**",
];

function buildDesktopArtifactName(platformName, extension = "${ext}") {
  // The test environment product must be distinguished from the official installation package file name to avoid mixing them when uploading, downloading or manual acceptance.
  return `\${productName}-\${version}-${platformName}-\${arch}${desktopArtifactEnvSuffix}.${extension}`;
}

function runAsarCommand(args) {
  runCommand(process.execPath, [asarCliPath, ...args], {
    cwd: import.meta.dirname,
    env: process.env,
  });
}

function runAsarCommandAndReadStdout(args) {
  return runCommandAndReadStdout(process.execPath, [asarCliPath, ...args], {
    cwd: import.meta.dirname,
    env: process.env,
    // The size of app.asar in the current desktop package is large, and the asar list output may exceed the default buffer and trigger ENOBUFS.
    // Here, the buffer is explicitly enlarged to avoid misjudging the packaging process to failure "in order to determine whether injection is needed".
    maxBuffer: commandStdoutMaxBuffer,
    stdio: ["ignore", "pipe", "inherit"],
  });
}

function runTimedSync(label, fn) {
  const startMs = Date.now();
  console.log(`[ci][timer] ${label} start`);
  try {
    return fn();
  } finally {
    console.log(`[ci][timer] ${label} end duration_ms=${Date.now() - startMs}`);
  }
}

async function runTimedAsync(label, fn) {
  const startMs = Date.now();
  console.log(`[ci][timer] ${label} start`);
  try {
    return await fn();
  } finally {
    console.log(`[ci][timer] ${label} end duration_ms=${Date.now() - startMs}`);
  }
}

function resolveAppAsarPath(context) {
  if (context.electronPlatformName === "darwin") {
    const appName = `${context.packager?.appInfo?.productFilename ?? "PixCode"}.app`;
    return resolve(context.appOutDir, appName, "Contents", "Resources", "app.asar");
  }

  return resolve(context.appOutDir, "resources", "app.asar");
}

function resolvePackagedResourcesDir(context) {
  if (context.electronPlatformName === "darwin") {
    const appName = `${context.packager?.appInfo?.productFilename ?? "PixCode"}.app`;
    return resolve(context.appOutDir, appName, "Contents", "Resources");
  }

  return resolve(context.appOutDir, "resources");
}

function normalizeAsarEntry(entry) {
  return entry.trim().replaceAll("\\", "/");
}

function resolveMissingRuntimeModules(appAsarPath) {
  const asarEntries = runAsarCommandAndReadStdout(["list", appAsarPath])
    .split("\n")
    .map(normalizeAsarEntry)
    .filter(Boolean);
  const asarEntrySet = new Set(asarEntries);

  const runtimeModules = collectRuntimeModuleClosureEntries(
    REQUIRED_ASAR_RUNTIME_MODULES,
    runtimeModuleLookupRoots,
  );
  const resolvableRuntimeModules = runtimeModules.filter((entry) => {
    if (!entry.sourceModulePath) {
      // Under different platforms/installation layouts, some runtime dependencies may be cut or not included in this packaging workspace.
      // Previously, throwing an error directly in the copy stage would interrupt the entire platform's packet output; instead, an alarm is logged and the module is skipped.
      // Let afterPack only process dependencies that are indeed resolvable by the current environment to prevent CI from failing entirely due to the lack of a single optional dependency.
      console.warn(
        `[afterPack] runtime module not found, skip injection: ${entry.moduleName}; searched=${runtimeModuleLookupRoots
          .map((lookupRoot) => resolve(lookupRoot, "node_modules", entry.moduleName))
          .join(", ")}`,
      );
      return false;
    }
    return true;
  });
  return resolvableRuntimeModules.filter((entry) => {
    const { moduleName } = entry;
    const moduleRoot = `/node_modules/${moduleName}`;
    if (asarEntrySet.has(moduleRoot)) {
      return false;
    }
    for (const entry of asarEntrySet) {
      if (entry.startsWith(`${moduleRoot}/`)) {
        return false;
      }
    }
    return true;
  });
}

async function injectHoistedRuntimeModulesIntoAsar(context) {
  const appAsarPath = resolveAppAsarPath(context);
  if (!existsSync(appAsarPath)) {
    throw new Error(`The packaged product is missing app.asar: ${appAsarPath}`);
  }

  const missingRuntimeModules = runTimedSync("afterPack:scan-missing-runtime-modules", () =>
    resolveMissingRuntimeModules(appAsarPath),
  );
  if (missingRuntimeModules.length === 0) {
    // Previously, afterPack completed extract/pack app.asar every time, and it would be rewritten repeatedly even if the runtime dependencies were complete.
    // This will lengthen each package by a dozen to tens of seconds. Do a missing scan first, and only perform the rewriting process if there are truly missing packages.
    console.log("[afterPack] runtime modules already complete, skip app.asar rewrite");
    return;
  }
  console.log(`[afterPack] missing runtime modules count=${missingRuntimeModules.length}`);

  // CI will point TMPDIR to the .tmp in the project, and GitLab get_sources/clean may clear this directory before the script starts.
  // Rewriting app.asar in afterPack also relies on mkdtempSync. You must create the parent directory yourself to avoid only seeing .app disappear during the subsequent signing phase.
  mkdirSync(tmpdir(), { recursive: true });
  const stagingDir = mkdtempSync(resolve(tmpdir(), "pixcode-app-asar-"));
  try {
    runTimedSync("afterPack:asar-extract", () =>
      runAsarCommand(["extract", appAsarPath, stagingDir]),
    );

    const stagingNodeModulesDir = resolve(stagingDir, "node_modules");
    mkdirSync(stagingNodeModulesDir, { recursive: true });

    runTimedSync("afterPack:copy-runtime-modules", () => {
      for (const runtimeModule of missingRuntimeModules) {
        const { moduleName, sourceModulePath } = runtimeModule;
        const targetModulePath = resolve(stagingNodeModulesDir, moduleName);

        if (!sourceModulePath) {
          throw new Error(
            `Runtime dependency ${moduleName} not found, searched for: ${runtimeModuleLookupRoots
              .map((lookupRoot) => resolve(lookupRoot, "node_modules", moduleName))
              .join(", ")}`,
          );
        }

        // Under the pnpm hoisted layout, electron-builder may type the main package into app.asar.
        // But it misses the runtime dependencies that need to be found in the root node_modules when parsing.
        // Previously require-in-the-middle missed module-details-from-path, this time @fiahfy/icns missed pngjs again,
        // Eventually, Cannot find module will be triggered in the installed application and the main process will crash immediately upon startup.
        // Here, dependency closures are recursively filled according to package.json to avoid only filling in one missing package at a time and exposing the next sub-dependency after going online.
        // Only the explicit dependency of package.json, the node_modules image of this package, and files include did not make it stable in asar.
        // Therefore, app.asar is directly rewritten in the afterPack stage, and these runtime packages are first added, and then handed over to subsequent signing and packaging.
        mkdirSync(dirname(targetModulePath), { recursive: true });
        rmSync(targetModulePath, { force: true, recursive: true });
        cpSync(sourceModulePath, targetModulePath, { recursive: true });
      }
    });

    await runTimedAsync("afterPack:asar-pack", () =>
      replaceAppAsarFromStaging({
        sourceDir: stagingDir,
        appAsarPath,
        targetPlatformKey: targetPlatform.key,
        runAsarCommand,
      }),
    );
  } finally {
    rmSync(stagingDir, { force: true, recursive: true });
  }
}

async function stripPackagedSourcemapReferences(context) {
  // The files rule of electron-builder can exclude .map files, but cannot delete the end of JS/CSS
  // Annotations pointing to sourcemap; afterPack may also re-introduce third-party sourceMappingURL after injecting runtime dependencies.
  // Here, app.asar and unpacked/extraResources are cleaned up uniformly to ensure that the final release package does not expose the sourcemap path entry.
  await cleanupPackagedSourcemaps({
    appAsarPath: resolveAppAsarPath(context),
    resourcesDir: resolvePackagedResourcesDir(context),
    runAsarCommand,
    runTimedSync,
    runTimedAsync,
    replaceAppAsarFromStaging: ({ sourceDir, appAsarPath }) =>
      replaceAppAsarFromStaging({
        sourceDir,
        appAsarPath,
        targetPlatformKey: targetPlatform.key,
        runAsarCommand,
      }),
    pruneStagingDirectory:
      targetPlatform.key === "win32-x64" &&
      process.env.PIXCODE_PRUNE_PACKAGED_PLATFORM_DEPENDENCIES === "1"
        ? (stagingDir) => pruneIncompatiblePlatformPackages(stagingDir, targetPlatform)
        : null,
  });
}

function assertPackagedNativeResourcePolicy(context) {
  const appAsarPath = resolveAppAsarPath(context);
  const entries = parseAsarListWithPackState(
    runAsarCommandAndReadStdout(["list", "--is-pack", appAsarPath]),
  );
  const violations = findDesktopNativePackageViolations(entries, targetPlatform.key);
  if (violations.length > 0) {
    // supportedArchitectures allows the workspace to prepare multi-platform dependencies, but the installation package can only carry target platform resources.
    // Previously, other platform natives of Canvas and node-pty were written into asar/unpacked at the same time, and the package body was enlarged by hundreds of MiB.
    throw new Error(
      `Desktop native resource boundary verification failed:\n- ${violations.join("\n- ")}`,
    );
  }
}

function assertPackagedNodePtyPrebuild(context) {
  const targetBinaryPath = resolvePackagedNodePtyPrebuildPath({
    resourcesDir: resolvePackagedResourcesDir(context),
    platformKey: targetPlatform.key,
  });
  if (!existsSync(targetBinaryPath))
    throw new Error(`node-pty precompiled product is missing: ${targetBinaryPath}`);
}

function assertPackagedCuaSharp(context) {
  if (!isSharpRequiredByComputerUse({ desktopPackageRoot })) return;
  const problems = [
    [
      "packages/browser-use-plugin",
      verifyStagedSharp({
        resourcesDir: resolvePackagedResourcesDir(context),
        targetPlatform,
        pluginRelativePath: "packages/browser-use-plugin",
      }),
    ],
    [
      "packages/pixcode-cua-plugin",
      verifyStagedSharp({
        resourcesDir: resolvePackagedResourcesDir(context),
        targetPlatform,
        pluginRelativePath: "packages/pixcode-cua-plugin",
      }),
    ],
  ].flatMap(([pluginPath, pluginProblems]) =>
    pluginProblems.map((problem) => `${pluginPath}: ${problem}`),
  );
  if (problems.length > 0) {
    throw new Error(
      `node_repl sharp runtime is incomplete in the packaged app:\n- ${problems.join("\n- ")}`,
    );
  }
}

function assertPackagedCuaKoffi(context) {
  const problems = verifyStagedKoffi({
    resourcesDir: resolvePackagedResourcesDir(context),
    targetPlatform,
  });
  if (problems.length > 0) {
    throw new Error(
      `CUA plugin koffi runtime is incomplete in the packaged app:\n- ${problems.join("\n- ")}`,
    );
  }
}

function assertSignedWindowsHelper(context, relativeHelperPath) {
  if (context.electronPlatformName !== "win32" || !shouldEnableWindowsVsign) return;
  const helperPath = resolve(context.appOutDir, "resources", relativeHelperPath);
  const appExecutablePath = resolve(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.exe`,
  );
  const script = [
    "$helper=Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath $pixcodeArg0;",
    "$app=Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath $pixcodeArg1;",
    "if($helper.Status -ne 'Valid' -or $app.Status -ne 'Valid'){",
    "[Console]::Error.WriteLine(('Authenticode status invalid: helper={0} ({1}); app={2} ({3})' -f $helper.Status,$helper.StatusMessage,$app.Status,$app.StatusMessage));",
    "exit 23};",
    "if($null -eq $helper.SignerCertificate -or $null -eq $app.SignerCertificate){",
    "[Console]::Error.WriteLine('Authenticode signer certificate missing');exit 24};",
    "if($helper.SignerCertificate.Thumbprint -ne $app.SignerCertificate.Thumbprint){",
    "[Console]::Error.WriteLine(('Authenticode signer mismatch: helper={0}; app={1}' -f $helper.SignerCertificate.Thumbprint,$app.SignerCertificate.Thumbprint));",
    "exit 25};",
  ].join("");
  // Bugfix reason: Whether the EXE under extraResources enters electron-builder's default signature traversal will change with the version;
  // Also Windows PowerShell's `-Command` does not put trailing paths into `$args`, so the old checksum fixed false positive exit 23.
  // Use EncodedCommand in the release state, and explicitly load the system Security module from PSHOME to avoid pwsh inherited
  // PSModulePath causes Windows PowerShell 5.1 to incorrectly load incompatible modules.
  runCommand(
    "powershell.exe",
    createWindowsPowerShellSecurityArgs(script, [helperPath, appExecutablePath]),
  );
}

function signWindowsHelper(context, relativeHelperPath) {
  if (context.electronPlatformName !== "win32" || !shouldEnableWindowsVsign) return;
  const helperPath = resolve(context.appOutDir, "resources", relativeHelperPath);
  runCommand("powershell.exe", [
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    resolve(workspaceRoot, "scripts/sign-windows.ps1"),
    "-FilePath",
    helperPath,
  ]);
}

// CR-01 Repair reason: Ordinary NSIS build only provides APP_64/APP_ARM64 (compressed package path), without APP_DIR_*;
// installer.nsh cannot deduce helper sources on its own. afterPack is executed before makensis, here the actual
// The helper under appOutDir is written as a generated define file named according to the architecture, and is included according to the architecture when NSIS is compiled.
export function installerProcessHelperDefineLine(appOutDir) {
  const helperPath = join(
    appOutDir,
    "resources",
    "tools",
    "runtime-host",
    "pixcode-installer-process-helper.exe",
  );
  // NSIS's File command only recognizes backslash absolute paths; $ and " in quoted strings need to be escaped, which is a defensive process.
  const escaped = helperPath.replaceAll("$", "$$").replaceAll('"', '$\\"');
  return `!define PIXCODE_INSTALLER_PROCESS_HELPER "${escaped}"\n`;
}

async function writeInstallerProcessHelperDefine(context, archName) {
  const helperPath = resolve(
    context.appOutDir,
    "resources",
    "tools",
    "runtime-host",
    "pixcode-installer-process-helper.exe",
  );
  if (!existsSync(helperPath)) {
    throw new Error(`Installer process helper missing after pack: ${helperPath}`);
  }
  mkdirSync(join(desktopPackageRoot, "build", "generated"), { recursive: true });
  await writeFile(
    join(desktopPackageRoot, "build", "generated", `pixcode-process-helper-${archName}.nsh`),
    installerProcessHelperDefineLine(context.appOutDir),
    "utf8",
  );
}

/** @type {import("electron-builder").Configuration} */
export default {
  appId: desktopProductIdentity.appId,
  // Linux deb packaging (fpm) will verify homepage, author.email, and maintainer in package metadata.
  // In a CI environment, if these fields are missing, the product phase will fail directly. Here, the build configuration is unified and completed to avoid relying on external injection.
  extraMetadata: {
    version: buildMetadata.appVersion,
    pixcodeProductFlavor: desktopProductIdentity.flavor,
    homepage: pixcodeBrand.homepage,
    author: {
      name: pixcodeBrand.name,
      email: pixcodeBrand.supportEmail,
    },
  },
  // The macOS signing phase will codesign each language package under the Electron Framework one by one.
  // The default full language will generate a large number of locale.pak signature calls, which will significantly lengthen the packaging time.
  // Only the languages ​​necessary for the current product are retained here, reducing the number of signature files and shortening the total CI time.
  // Builder matches exactly by language pack file name: locales/en-US.pak for Windows/Linux, see mac.electronLanguages ​​for macOS.
  electronLanguages: ["en-US", "zh-CN"],
  // The builder's dependency tree derivation is unstable; explicitly read package.json to avoid bifurcation of development and installation package versions.
  electronVersion: desktopElectronVersion,
  // Old Windows protocol registrations may inject --inspect-brk before applying JS to rewrite the registry.
  // Turn off native Inspector parameters before signing, overriding first startup after upgrade; retain RunAsNode required by Agent.
  ...(targetPlatform.os === "win32"
    ? { electronFuses: { enableNodeCliInspectArguments: false } }
    : {}),
  electronDownload: {
    // ELECTRON_MIRROR is a global environment variable of @electron/get, which will cover dmg-builder, etc.
    // The mirrorOptions passed in by the generic artifact itself caused the builder auxiliary package to be incorrectly spelled into the Electron runtime mirror directory.
    // The special configuration of electron-builder is used instead, which only affects the download of Electron runtime zip.
    mirror: resolveElectronDownloadMirror(),
  },
  productName: desktopProductIdentity.productName,
  directories: {
    // macOS arm64/x64 CI may share the same checkout parallel packaging.
    // The output root directory allows for isolation by architecture, preventing one job from deleting the .app being signed by another job while it cleans the dist.
    output: desktopDistDir,
    buildResources: "build",
  },
  files: [
    "out/**/*",
    "package.json",
    // app.asar will include the desktop runtime node_modules and rely on the .map / README that comes with the package.
    // By default, the installation package will be entered as is. Here we make a unified cut on the main package layer, only remove the non-runtime files, and keep the LICENSE.
    ...PACKAGING_PRUNE_PATTERNS,
    ...createDesktopNativePackagePrunePatterns(targetPlatform.key),
    "!node_modules/@pixcode/**",
    "!node_modules/react/**",
    "!node_modules/react-dom/**",
  ],
  asarUnpack: [
    "node_modules/@napi-rs/keyring-*/**/*.node",
    // The target prebuild of node-pty also includes auxiliary executable files such as spawn-helper / winpty-agent.exe.
    // The entire target directory must be unpacked; other platform directories have been pruned by the files rule.
    `node_modules/node-pty/prebuilds/${targetPlatform.key}/**`,
  ],
  beforePack: async (context) => {
    runTimedSync("beforePack:restoreTargetNodePtyPrebuild", () =>
      restoreTargetNodePtyPrebuild({ desktopPackageRoot, targetPlatform }),
    );
    if (context.electronPlatformName !== "win32" || nsisInstallSectionPatched) {
      return;
    }

    nsisInstallSectionPath = resolve(
      dirname(requireFromConfig.resolve("app-builder-lib/package.json")),
      "templates",
      "nsis",
      "installSection.nsh",
    );
    const patchResult = await runTimedAsync("beforePack:patchNsisInstallSection", () =>
      patchNsisInstallSectionFile(nsisInstallSectionPath),
    );
    nsisInstallSectionOriginalSource = patchResult.originalSource;
    if (patchResult.changed) {
      // electron-builder will then compile NSIS in the current process; node_modules will be restored after the entire build process exits.
      // The upstream template in the package avoids leaving once-packaged customized content permanently in development dependencies.
      process.once("exit", () => {
        restoreNsisInstallSectionFileSync({
          filePath: nsisInstallSectionPath,
          originalSource: nsisInstallSectionOriginalSource,
        });
      });
    }
    const installUtilPath = resolve(dirname(nsisInstallSectionPath), "include", "installUtil.nsh");
    const utilPatch = await patchNsisInstallUtilFile(installUtilPath);
    if (utilPatch.changed) {
      process.once("exit", () => {
        restoreNsisInstallSectionFileSync({
          filePath: installUtilPath,
          originalSource: utilPatch.originalSource,
        });
      });
    }
    nsisInstallSectionPatched = true;
  },
  afterExtract: async (context) => {
    // Fix: macOS rename phase removes archive top-level license, target platform original text must be preserved in afterExtract.
    const framework = context.packager.info.framework;
    const resources =
      context.electronPlatformName === "darwin"
        ? resolve(context.appOutDir, framework.distMacOsAppName, "Contents", "Resources")
        : resolve(context.appOutDir, "resources");
    // 26.17.0 Moved macOS LICENSE/Chromium declarations to app Resources before afterExtract;
    // Windows/Linux still keep the license file in the appOutDir root directory. The source directory must follow the Builder's platform layout,
    // Otherwise macOS will continue to read the moved LICENSE.electron.txt and fail before signing.
    const extractedLicenseRoot =
      context.electronPlatformName === "darwin" ? resources : context.appOutDir;
    await stageElectronNotices(extractedLicenseRoot, resources, framework.version);
  },
  afterPack: async (context) => {
    const actualWindowsTarget =
      context.electronPlatformName === "win32"
        ? resolveElectronBuilderWindowsTarget({
            electronPlatformName: context.electronPlatformName,
            arch: context.arch,
            configuredTargetPlatform: targetPlatform,
          })
        : null;
    await runTimedAsync("afterPack:injectHoistedRuntimeModulesIntoAsar", () =>
      injectHoistedRuntimeModulesIntoAsar(context),
    );
    await runTimedAsync("afterPack:stripPackagedSourcemapReferences", () =>
      stripPackagedSourcemapReferences(context),
    );
    runTimedSync("afterPack:assertPackagedNativeResourcePolicy", () =>
      assertPackagedNativeResourcePolicy(context),
    );
    runTimedSync("afterPack:assertPackagedNodePtyPrebuild", () =>
      assertPackagedNodePtyPrebuild(context),
    );
    runTimedSync("afterPack:assertPackagedCuaSharp", () => assertPackagedCuaSharp(context));
    runTimedSync("afterPack:assertPackagedCuaKoffi", () => assertPackagedCuaKoffi(context));
    runTimedSync("afterPack:assertPackagedCuaHelper", () => assertPackagedCuaHelper(context));
    runTimedSync("afterPack:assertPackagedMacElectronLocales", () =>
      assertPackagedMacElectronLocales(context),
    );
    if (actualWindowsTarget && shouldPackageComputerUseHelper) {
      await runTimedAsync("afterPack:finalizePackagedWindowsCuaHelper", () =>
        finalizePackagedWindowsCuaHelper({
          resourcesDir: resolvePackagedResourcesDir(context),
          targetPlatform: actualWindowsTarget,
          electronVersion: desktopElectronVersion,
        }),
      );
      await runTimedAsync("afterPack:writeWindowsInstallManifest", () =>
        writeWindowsInstallManifest(context),
      );
    }
    if (context.electronPlatformName === "win32") {
      // Ordinary packaging does not have APP_DIR_* macros; before makensis is installed, it is based on the helper define of the architecture (see function comments).
      await writeInstallerProcessHelperDefine(
        context,
        actualWindowsTarget?.arch ?? targetPlatform.arch,
      );
      signWindowsHelper(context, "tools/runtime-host/pixcode-runtime-host.exe");
      signWindowsHelper(context, "tools/runtime-host/pixcode-installer-process-helper.exe");
    }
    if (shouldPackageWindowsBrowserImportHelper) {
      runTimedSync("afterPack:signWindowsBrowserImportHelper", () =>
        signWindowsHelper(context, BROWSER_IMPORT_HELPER),
      );
    }
    if (targetPlatform.os === "win32") {
      // When extraResources lacks source files, electron-builder does not report an error; without shim, all Windows pre-installed entries cannot be written.
      const shimPath = resolve(context.appOutDir, "resources", PREINSTALLED_ENTRY_SHIM);
      if (!existsSync(shimPath)) {
        throw new Error(`Preinstalled entry shim is missing in the packaged app: ${shimPath}`);
      }
      runTimedSync("afterPack:signPreinstalledEntryShim", () =>
        signWindowsHelper(context, PREINSTALLED_ENTRY_SHIM),
      );
    }
  },
  afterSign: async (context) => {
    if (context.electronPlatformName === "win32") {
      assertSignedWindowsHelper(context, "tools/runtime-host/pixcode-runtime-host.exe");
      assertSignedWindowsHelper(context, "tools/runtime-host/pixcode-installer-process-helper.exe");
      runTimedSync("afterSign:assertSignedPreinstalledEntryShim", () =>
        assertSignedWindowsHelper(context, PREINSTALLED_ENTRY_SHIM),
      );
    }
    if (shouldPackageWindowsBrowserImportHelper) {
      runTimedSync("afterSign:assertSignedWindowsBrowserImportHelper", () =>
        assertSignedWindowsHelper(context, BROWSER_IMPORT_HELPER),
      );
    }
    if (context.electronPlatformName === "win32" && shouldEnableWindowsVsign) {
      await runTimedAsync("afterSign:writeWindowsUpdatePublisher", () =>
        writeWindowsUpdatePublisher({
          appOutDir: context.appOutDir,
          executableName: context.packager.appInfo.productFilename,
        }),
      );
    }
  },
  extraResources: [
    ...(targetPlatform.os === "win32"
      ? [
          {
            from: `bundled-tools/${targetPlatform.key}/runtime-host/pixcode-runtime-host.exe`,
            to: "tools/runtime-host/pixcode-runtime-host.exe",
          },
          {
            from: `bundled-tools/${targetPlatform.key}/runtime-host/pixcode-installer-process-helper.exe`,
            to: "tools/runtime-host/pixcode-installer-process-helper.exe",
          },
        ]
      : []),
    { from: resolve(workspaceRoot, noticesFileName), to: noticesFileName },
    ...(targetPlatform.os === "darwin"
      ? [
          ...(shouldPackageComputerUseHelper
            ? [
                {
                  from: bundledCuaHelperSource,
                  to: `cua-helper/${HELPER_APP_NAME}`,
                },
              ]
            : []),
          {
            // CUA permission floating window's adsorption data source (CGWindowListCopyWindowInfo, does not require any TCC permission).
            // The main process is parsed according to process.resourcesPath; when it is missing, watcher fail-open, and the floating window is still available.
            // It just doesn't adsorb, so no existence assertion is made here.
            from: "resources/macos-window-bounds/pixcode-window-bounds",
            to: "macos-window-bounds/pixcode-window-bounds",
          },
        ]
      : []),
    {
      // Formal packages cannot rely on the warehouse directory to read community, feedback and other built-in back-up configurations.
      // Explicitly put into resources/config, consistent with the process.resourcesPath resolution of the main process.
      from: resolve(workspaceRoot, "config/default.json"),
      to: "config/default.json",
    },
    {
      // The Provider Registry's PixCode Built-in Config is the only built-in source of static Provider/Model facts.
      // Explicitly released with the package to avoid the official Host falling back to the old Catalog/Preset hardcode.
      from: builtinProviderConfig.sourcePath,
      to: "config/provider/pixcode-builtin.json",
    },
    {
      // Application icon: After packaging, place it in the resources directory, and the main process loads it through process.resourcesPath
      from: "build/icon.png",
      to: "icon.png",
    },
    ...(targetPlatform.os === "darwin"
      ? [
          {
            // macOS Dock override uses the 824/1024 safe-area art so PixCode matches other app icons in size.
            from: "build/icon_dock.png",
            to: "icon_dock.png",
          },
        ]
      : []),
    ...(targetPlatform.os === "linux"
      ? [
          {
            // AppImage user-level hicolor icon installation uses real 512x512 resources to avoid directory nominal size and PNG IHDR inconsistencies.
            from: "build/icons/512x512.png",
            to: "icon_512x512.png",
          },
        ]
      : []),
    {
      // Windows independent icons: Both the development state and packaging state use the same set of taskbar/window icon resources.
      from: "build/icon_windows.png",
      to: "icon_windows.png",
    },
    ...(targetPlatform.os === "win32"
      ? [
          {
            // Windows tray icon: Tray can only stably read independent resources under resources in the packaged state.
            // The window PNG is not reused here to prevent the notification area from degenerating into a blurry zoom image under high DPI.
            from: "build/icon.ico",
            to: "tray_icon.ico",
          },
        ]
      : []),
    ...(targetPlatform.os === "win32"
      ? [
          {
            // Preinstallation tool entrance shim; Main is parsed according to process.resourcesPath and handed to the preinstallation process.
            from: `bundled-tools/${targetPlatform.key}/preinstalled-entry-shim/pixcode-preinstalled-entry-shim.exe`,
            to: PREINSTALLED_ENTRY_SHIM,
          },
        ]
      : []),
    ...(targetPlatform.os === "win32" && shouldPackageComputerUseHelper
      ? [
          {
            // Root cause: electron-builder will skip node_modules in the from root directory; the main tree and dependency tree must be mapped separately.
            // Otherwise, the installation package has manifest/entry, but express/Sharp will be missing when the Helper is started.
            from: `bundled-tools/${targetPlatform.key}/cua-helper`,
            to: "tools/cua-helper",
            filter: ["**/*", "!node_modules{,/**/*}"],
          },
          {
            from: `bundled-tools/${targetPlatform.key}/cua-helper/node_modules`,
            to: "tools/cua-helper/node_modules",
            filter: ["**/*", "!**/*.map"],
          },
        ]
      : []),
    {
      // Agent runtime assets, packaged into resources/glm.
      // The desktop side is built-in with the agent’s JS bundle (glm/pixcode.cjs, generated by prepare:agent-bundle).
      // The Host process uses the Electron Node runtime (ELECTRON_RUN_AS_NODE) ​​that comes with the app to execute `pixcode.cjs app-server --stdio`,
      // There is no longer a standalone Node binary built into the package. Remote SSH/WSL still uses native binary (no Electron).
      from: `bundled-agents/${targetPlatform.key}/glm`,
      to: "glm",
      filter: ["**/*", "!**/*.map"],
    },
    {
      // The agent shell previously relied entirely on the host system PATH, and the rg installed by the user was often not available when the GUI was started.
      // Here, ripgrep is entered as the built-in runtime tool on the desktop into resources/tools.
      // Subsequently, host/server will append the directory to PATH; the user version will take precedence, and if it is missing, the package rg will take care of it.
      from: `bundled-tools/${targetPlatform.key}/ripgrep`,
      to: "tools/ripgrep",
      filter: ["**/*"],
    },
    ...nativeSearchReleasePlan.extraResourceToolIds.map((toolId) => ({
      from: `bundled-tools/${targetPlatform.key}/${toolId}`,
      to: `tools/${toolId}`,
      filter: ["**/*"],
    })),
  ],
  // When the pnpm dependency graph is incomplete, it is forbidden to only log warnings and continue to generate installation packages; afterPack can only complete resolvable dependencies.
  // The collector has confirmed that missing production dependencies must be stopped during the packaging phase.
  allowMissingDependencies: false,
  // postinstall will first reuse the Windows precompiled products that come with node-pty, and then electron-rebuild on demand for other platforms.
  // In the packaging phase, the native files prepared during installation are uniformly reused to prevent electron-builder from triggering another round of uncontrolled local compilation.
  npmRebuild: false,
  // OAuth deep link protocol registration (after macOS packaging, CFBundleURLTypes needs to be declared in Info.plist)
  protocols: [
    {
      // The display name of the protocol processor previously used lowercase scheme, and the protocol description in the packaged product cannot reflect the product name.
      // The display name follows the package identity; the scheme remains pixcode, so the last registered in both applications becomes the default handler.
      name: desktopProductIdentity.productName,
      schemes: ["pixcode"],
    },
  ],
  mac: {
    minimumSystemVersion: "13.0.0",
    target: ["dmg", "zip"],
    category: "public.app-category.developer-tools",
    artifactName: buildDesktopArtifactName("mac"),
    // The macOS language package is en.lproj / zh_CN.lproj. If the top-level "en-US" is used, none of them will match and all will be deleted.
    // Chromium's own text was lost (the video control menu only has icons and the playback speed submenu is blank).
    electronLanguages: MAC_ELECTRON_LANGUAGES,
    extendInfo: {
      NSAppleEventsUsageDescription: `${desktopProductIdentity.productName} needs Apple Events access to coordinate local automation workflows with user-approved desktop apps.`,
      // When the key is missing, macOS will silently refuse CoreBluetooth enumeration, and the built-in browser Web Bluetooth
      // The device selector list is always empty (actually tested, it is normal if Chrome has Bluetooth privacy permissions).
      NSBluetoothAlwaysUsageDescription: `${desktopProductIdentity.productName} needs Bluetooth access to list nearby devices when a website you open in the embedded browser requests one.`,
      // Voice input (docs/chat/composer-voice-input.md): askForMediaAccess fails directly when the key is missing.
      NSMicrophoneUsageDescription: `${desktopProductIdentity.productName} needs microphone access to turn your speech into text when you use voice input.`,
    },
    // The pre-signed script uses native codesign and requires a complete "Developer ID Application: ..." identity string;
    // However, electron-builder's mac.identity will reject names with this prefix under 26.x.
    // Here only the prefix normalization is done on the electron-builder side to avoid the local pre-signature and the final .app signature from fighting with each other.
    // z-code previously only had local unsigned packaging configuration, even if CI injected the certificate variable,
    // electron-builder It will not automatically switch to hardened runtime / entitlement This set of release parameters.
    // The environment switch is explicitly included here to ensure that local development is not tied to the signature configuration and can be turned on as needed when CI is released.
    identity: shouldEnableMacSigning ? macSigningIdentity : null,
    // macOS products adopt a two-stage pipeline of "build phase signature + independent notarization phase".
    // If you do not explicitly turn off electron-builder's built-in notarize here, it will directly try to notarize after reading Apple credentials during the build phase.
    // APPLE_APP_SPECIFIC_PASSWORD is also mandatory, causing the build to fail early before DMG is produced.
    notarize: false,
    hardenedRuntime: shouldEnableMacSigning,
    gatekeeperAssess: false,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.inherit.plist",
    // The runtime executable is signed in a separate pre-signing stage before packaging.
    // If electron-builder continues to deeply scan these directories when signing the main app, it will significantly lengthen the macOS codesign time.
    // Here, match the absolute path by "any prefix + Contents/Resources" to avoid ^Contents/... failing to hit in CI.
    // Hit to skip repeated signing/traversal of pre-signed directories while retaining main app and framework signatures.
    // CUA Helper has completed Developer ID signing and notarization staple in a standalone job;
    // If electron-builder signs the nested Helper again, it will change CDHash, making the staple in the end-user package invalid.
    signIgnore: [
      "[/\\\\]Contents[/\\\\]Resources[/\\\\]cua-helper([/\\\\]|$)",
      "[/\\\\]Contents[/\\\\]Resources[/\\\\]glm([/\\\\]|$)",
      "[/\\\\]Contents[/\\\\]Resources[/\\\\]tools([/\\\\]|$)",
    ],
  },
  win: {
    target: ["nsis"],
    artifactName: buildDesktopArtifactName("win"),
    verifyUpdateCodeSignature: true,
    signExts: [".node", ".dll"],
    // Bugfix: Windows CI previously relied entirely on electron-builder’s built-in signtool.exe.
    // Once the runner's certificate link requires changing to vsigntool, the packaging phase will get stuck in the built-in signature process.
    // Here, all Windows executable files are cut to the vsigntool package in the warehouse through a custom sign hook.
    // It not only retains the signing timing of electron-builder, but also remains consistent with the signing infrastructure on the CI machine.
    ...(shouldEnableWindowsVsign
      ? {
          signtoolOptions: {
            sign: "./scripts/sign-windows-hook.cjs",
          },
        }
      : {}),
  },
  linux: {
    target: ["AppImage", "deb", "rpm", "pacman"],
    artifactName: buildDesktopArtifactName("linux"),
    // The desktop package name is scoped package (@pixcode/desktop). By default, electron-builder will
    // Linux executable/Icon is pushed into the scoped desktop package name. Some desktop environments cannot be hit by this icon name.
    // hicolor icon, eventually falling back to system gear. Fixed here to a stable lowercase name, let Icon=pixcode
    // Consistent with /usr/share/icons/hicolor/*/apps/pixcode.png.
    executableName: desktopProductIdentity.linuxExecutableName,
    category: "Development",
    maintainer: `${pixcodeBrand.name} <${pixcodeBrand.supportEmail}>`,
  },
  deb: {
    // The production version and Preview must be two dpkg packages; changing only the executable name will still cause the installer to replace the other version as an upgrade.
    packageName: desktopProductIdentity.linuxPackageName,
  },
  pacman: {
    // Maintain the same flavor isolation as deb/rpm to prevent Preview/Production from being overwritten by pacman as the same package.
    packageName: desktopProductIdentity.linuxPackageName,
    // Explicitly list the Electron runtime dependencies that can be resolved by the Arch official warehouse, replacing electron-builder
    // Stale default collection to prevent the installation phase from directly failing due to removed package names.
    depends: PACMAN_RUNTIME_DEPENDENCIES,
    // Electron Builder names the pacman target as .pacman by default; the standard extension of Arch native packages is .pkg.tar.zst.
    artifactName: buildDesktopArtifactName("linux", "pkg.tar.zst"),
  },
  rpm: {
    // The same constraint as deb: the production version and Preview must be two independent rpm packages, otherwise dnf will replace the other flavor as an upgrade.
    // rpm is distributed for RHEL 8+ (glibc 2.28); the lower limit of the entire glibc package is raised to 2.28 by node-pty prebuild and bfs/ugrep.
    // The Electron 41 main binary is only referenced up to 2.25, not higher. fpm's production of rpm requires the build machine to provide rpmbuild and xz.
    packageName: desktopProductIdentity.linuxPackageName,
    // The default Requires of electron-builder's rpm (gtk3/nss/libXtst, etc.) do not contain the actual Electron ELF
    // DT_NEEDED's mesa-libgbm and alsa-lib; rockylinux:8 minimum container startup report after actual test installation
    // libgbm.so.1 is missing. Here, use fpm to append -d (accumulated after the default Requires), and you cannot use depends——
    // depends completely replaces the default Requires set.
    fpm: ["-d", "mesa-libgbm", "-d", "alsa-lib"],
  },
  dmg: {
    // The runtime resources (especially agent node_modules) carried by the current installation package have exceeded the default DMG estimate.
    // When relying on automatic capacity before, the generated DMG mounted volume was only about 1.9Gi, and the space would be exhausted during the copying of .app.
    // The main binary of Electron Framework is missing. After installation, it will directly report DYLD Library missing when started.
    // Explicitly enlarge the DMG capacity to avoid "the Framework directory exists but the core files are missing" caused by copy truncation.
    size: "3200m",
    // Use a custom installation background image.
    background: "build/dmg_background.png",
    window: { x: 200, y: 200, width: 540, height: 380 },
    iconSize: 128,
    // The installation disk icons use installation-specific materials to avoid insufficient installation recognition caused by reusing application icons.
    icon: "build/icon_installer.icns",
    contents: [
      // dmgbuild for dmg-builder@1.2.5 will execute ditto <path> for each type:"file" entry,
      // path is parsed as if it were a real source file. .background.tiff / .VolumeIcon.icns is dmgbuild
      // Hidden files that are self-generated within the image, not source files; list them in contents in the old dmgbuild
      // is tolerated, directly ditto report "Cannot get the real path" on the new dmgbuild (2026-10-23
      // CI x64 DMG live). Hidden file coordinates are placed by dmgbuild by default and are no longer explicitly listed.
      { x: 130, y: 220 },
      { x: 410, y: 220, type: "link", path: "/Applications" },
    ],
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    // The Windows installation process uses independent installation icons and is decoupled from application runtime icons.
    installerIcon: "build/icon_installer.ico",
    uninstallerIcon: "build/icon_installer.ico",
    installerHeaderIcon: "build/icon_installer.ico",
  },
  detectUpdateChannel: false,
  publish: {
    provider: "generic",
    // Currently, OSS/CDN returns 206 for multiple Range requests, but the Content-Type is still application/x-msdownload.
    // electron-updater will directly fall back to downloading the entire package due to the lack of multipart/byteranges. After turning off multiple range, the difference is still used.
    // Just pull the difference blocks in single Range order to avoid the degradation of the full package from about 15MB to 300MB+ when Windows users update.
    useMultipleRangeRequest: false,
    // The new client uses the server manifest provider when running; only the ones required by electron-builder are kept here
    // generic publish placeholder to prevent packaged products from continuing to carry the configurable old stable feed.
    url: "http://localhost:8081",
  },
};
