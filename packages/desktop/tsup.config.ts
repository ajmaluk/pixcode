import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "tsup";
import { getBuildMetadata } from "./scripts/build-metadata.mjs";
import { resolveDesktopProductFlavor } from "./scripts/desktop-product-identity.mjs";
const { copyGenUiRuntimeAssets } = await import(
  pathToFileURL(resolve(import.meta.dirname, "scripts/gen-ui-runtime-assets.mjs")).href
);
// tsup will package the configuration file first; dynamically load the build tool to prevent its import.meta.dirname from being relocated to the desktop.
const { loadBuiltinProviderConfig } = await import(
  pathToFileURL(resolve(import.meta.dirname, "../../scripts/builtin-provider-config.mjs")).href
);
const { resolveBuildTimeConfig, createBuildTimeConfigDefines } = await import(
  pathToFileURL(resolve(import.meta.dirname, "../../scripts/build-time-config.mjs")).href
);
// Optional capabilities during the build period (ARMS, event reporting, automatic updates), see docs/desktop/build-time-optional-capabilities.md
const buildTimeConfigDefines = createBuildTimeConfigDefines(
  await resolveBuildTimeConfig(process.env),
);

const buildMetadata = getBuildMetadata();

function resolvePixCodeEnv(value: string | undefined): "test" | "production" {
  return value?.trim().toLowerCase() === "production" ? "production" : "test";
}

// Manually load .env files, tsup does not automatically read .env.* unlike Vite; these files only provide link constants.
function loadEnvFiles(): Record<string, string> {
  const vars: Record<string, string> = {};
  const files = ["../../.env"];
  if (process.env.NODE_ENV === "production") {
    files.push("../../.env.production");
  } else {
    files.push("../../.env.development", "../../.env.development.local");
  }
  for (const file of files) {
    if (existsSync(file)) {
      for (const line of readFileSync(file, "utf-8").split("\n")) {
        const match = line.match(/^(\w+)=(.*)$/);
        if (match) vars[match[1]] = match[2];
      }
    }
  }
  // Real environment variables have the highest priority
  if (process.env.PIXCODE_ENV) vars.PIXCODE_ENV = process.env.PIXCODE_ENV;
  if (process.env.PIXCODE_BASE_URL) vars.PIXCODE_BASE_URL = process.env.PIXCODE_BASE_URL;
  if (process.env.VITE_PIXCODE_BASE_URL)
    vars.VITE_PIXCODE_BASE_URL = process.env.VITE_PIXCODE_BASE_URL;
  // OAuth origin/client_id is read by the host runtime; the coverage entry is reserved here to facilitate observation of the unified env source during development and build.
  if (process.env.CDN_DOMAIN) vars.CDN_DOMAIN = process.env.CDN_DOMAIN;
  if (process.env.OSS_PATH_PREFIX) vars.OSS_PATH_PREFIX = process.env.OSS_PATH_PREFIX;
  return vars;
}

const env = loadEnvFiles();
const { environment: pixcodeEnv } = await loadBuiltinProviderConfig();
// Separate the installation package identity from the backend environment: PIXCODE_PREVIEW_IDENTITY=1 so that the production backend build is still packaged and run as PixCode Preview.
const pixcodeProductFlavor = resolveDesktopProductFlavor({
  ...process.env,
  PIXCODE_ENV: pixcodeEnv,
});
console.log(`[tsup] PIXCODE_ENV=${pixcodeEnv} PIXCODE_PRODUCT_FLAVOR=${pixcodeProductFlavor}`);

function parseCsvEnv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function resolveBuildRemoteCdnReleaseRoots(runtimeEnv: Record<string, string | undefined>) {
  const domains = parseCsvEnv(runtimeEnv.CDN_DOMAIN);
  const pathPrefixes = parseCsvEnv(runtimeEnv.OSS_PATH_PREFIX || "pixcode/releases");
  if (domains.length === 0) {
    return [];
  }
  if (pathPrefixes.length !== 1 && pathPrefixes.length !== domains.length) {
    throw new Error(
      `OSS_PATH_PREFIX must contain one value or match CDN_DOMAIN count (${domains.length}), got ${pathPrefixes.length}`,
    );
  }

  return domains.map((domain, index) => {
    const pathPrefix = pathPrefixes.length === 1 ? pathPrefixes[0] : pathPrefixes[index];
    return `https://${domain}/${pathPrefix}`.replace(/\/+$/, "");
  });
}

export function resolveBuildPackagedAgentTelemetryEnv(
  runtimeEnv: Record<string, string | undefined>,
): Record<string, string> {
  const endpoint = runtimeEnv.PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT?.trim();
  const headers = runtimeEnv.PIXCODE_PACKAGED_AGENT_OTEL_HEADERS?.trim();
  const serviceName =
    runtimeEnv.PIXCODE_PACKAGED_AGENT_OTEL_SERVICE_NAME?.trim() || "pixcode-cli-agent";

  if (!endpoint && !headers) {
    if (
      runtimeEnv.CI &&
      (runtimeEnv.CI_COMMIT_TAG || runtimeEnv.CI_COMMIT_BRANCH === "release/current")
    ) {
      throw new Error("Packaged Agent OTLP configuration is required for release builds");
    }
    return {};
  }
  if (!endpoint || !headers) {
    throw new Error(
      "PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT and PIXCODE_PACKAGED_AGENT_OTEL_HEADERS must be configured together",
    );
  }
  if (endpoint.length > 2_048) {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT exceeds 2048 characters");
  }
  if (headers.length > 8_192 || /[\r\n]/u.test(headers)) {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_HEADERS is invalid");
  }
  if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(serviceName)) {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_SERVICE_NAME is invalid");
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT must be a valid HTTP(S) URL");
  }
  if (
    !["http:", "https:"].includes(parsedEndpoint.protocol) ||
    parsedEndpoint.username ||
    parsedEndpoint.password
  ) {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT must be a valid HTTP(S) URL");
  }
  if (
    resolvePixCodeEnv(runtimeEnv.PIXCODE_ENV) === "production" &&
    parsedEndpoint.protocol !== "https:"
  ) {
    throw new Error("PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT must use HTTPS in production");
  }

  return {
    OTEL_EXPORTER_OTLP_ENDPOINT: parsedEndpoint.toString(),
    OTEL_EXPORTER_OTLP_HEADERS: headers,
    OTEL_SERVICE_NAME: serviceName,
    // Only Agents that have been included in the official Desktop installation package can be judged as packaged by the trustworthiness of the build chain;
    // source/development_bundle is not guessed at runtime and remains unknown when not explicitly injected.
    PIXCODE_TELEMETRY_RUNTIME_DISTRIBUTION: "packaged",
  };
}

export function resolveDesktopTsupBundleSecurityOptions(
  runtimeEnv: Record<string, string | undefined> = process.env,
) {
  const isProduction = runtimeEnv.NODE_ENV === "production";
  const isE2ECoverageBuild = runtimeEnv.PIXCODE_E2E_COVERAGE === "1";
  return {
    // The main/host/preload of the release package was not compressed with NODE_ENV=production before.
    // The product retains a large number of source code comments and formatted line breaks, increasing the risk of reverse engineering and internal implementation exposure.
    keepNames: isProduction && !isE2ECoverageBuild,
    minify: isProduction && !isE2ECoverageBuild,
    // The production package does not publish the sourcemap with the package, and continuing to generate sourceMappingURL will expose invalid mapping paths.
    // E2E coverage build will only enter the isolated app cache, and you need to retain the map to put the V8 bundle range
    // Revert to TypeScript source; normal release builds remain sourcemap-less.
    sourcemap: isE2ECoverageBuild || !isProduction,
  };
}

type DesktopTsupEsbuildOptions = {
  chunkNames?: string;
  legalComments?: "none" | "inline" | "eof" | "linked" | "external";
};

export function applyDesktopTsupEsbuildSecurityOptions(options: DesktopTsupEsbuildOptions) {
  // When producing compression, esbuild may retain license/legal comments by default.
  // Release packages should not leave source code comments or sourcemap entry comments in main/host/preload.
  options.legalComments = "none";
}

const desktopTsupBundleSecurityOptions = resolveDesktopTsupBundleSecurityOptions();

export function resolvePreinstalledToolsTestBuild(
  env: Record<string, string | undefined>,
): boolean {
  return env.VITE_PIXCODE_E2E_STORE_BRIDGE === "1";
}

function createSharedDefines() {
  return {
    __PIXCODE_PREINSTALL_TEST_BUILD__: JSON.stringify(
      resolvePreinstalledToolsTestBuild(process.env),
    ),
    __PIXCODE_VERSION__: JSON.stringify(buildMetadata.appVersion),
    __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(buildMetadata.minCompatibleVersion),
    __PIXCODE_COMMIT__: JSON.stringify(buildMetadata.buildCommitId),
    __PIXCODE_BUILD_TIME__: JSON.stringify(buildMetadata.buildTime),
    __PIXCODE_ENV__: JSON.stringify(pixcodeEnv),
    __PIXCODE_PRODUCT_FLAVOR__: JSON.stringify(pixcodeProductFlavor),
    ...buildTimeConfigDefines,
    // Computer Use Helper build identity — read by helperInstaller to determine which Helper bundle to download.
    // When missing, the installer throws "Packaged PixCode is missing its embedded Computer Use Helper build identity".
    // When CI is built, it is injected through PIXCODE_CUA_HELPER_BUILD_ID env; dev is an empty string to avoid downloading (the dev helper does not download).
    __PIXCODE_CUA_HELPER_BUILD_ID__: JSON.stringify(
      process.env.PIXCODE_CUA_HELPER_BUILD_ID?.trim() ?? "",
    ),
    // Bugfix: The remote runtime CDN root was previously hard-coded in the main bundle, and the code must be changed for OSS/CDN switching.
    // Here it is changed to be injected from CI's CDN_DOMAIN/OSS_PATH_PREFIX during the build period; if there is no configuration, the old default is retained.
    __PIXCODE_REMOTE_CDN_RELEASE_ROOTS__: JSON.stringify(resolveBuildRemoteCdnReleaseRoots(env)),
  };
}

function createMainDefines() {
  return {
    ...createSharedDefines(),
    // The official installation package cannot inherit the GitLab Runner or development terminal environment. Here only the low permissions provided by CI are written to the configuration
    // Compile into Desktop Main, and then pass it through the existing Main -> Host -> Agent security boundary direction.
    __PIXCODE_PACKAGED_AGENT_TELEMETRY_ENV__: JSON.stringify(
      resolveBuildPackagedAgentTelemetryEnv(process.env),
    ),
  };
}

const desktopNodeRuntimeExternals = [
  "electron",
  "node-pty",
  "@napi-rs/keyring",
  "ssh2",
  "undici",
  "@larksuiteoapi/node-sdk",
  "yaml",
  // node-forge Internal use dynamics require("crypto"), inline into ESM main/host bundle back Electron Report
  // Dynamic require of "crypto" is not supported. and undici are also reserved as runtime external dependencies.
  "node-forge",
  // The ZIP unpacker internally relies on CommonJS require("fs") and cannot be inlined into the ESM main/host product.
  "yauzl",
];

function createDevReadyMarkerHook(
  target: "main" | "host" | "preload" | "scheduler" | "extension-host",
): string {
  // CLI-level --onSuccess will be triggered separately for each sub-build in multi-config watch mode.
  // Previously, when preload succeeded, the ready mark was written in advance, and Electron would still start before main/host was completed.
  // Here, each config is changed to write its own independent marker after success, so that the dev startup script can accurately wait for all builds to be completed.
  return `node scripts/write-dev-ready-marker.mjs ${target}`;
}

export default defineConfig([
  {
    name: "main",
    entry: {
      "main/index": "src/main/index.ts",
      "preinstalled-tools/process": "src/preinstalled-tools/process.ts",
      "main/browserWebmRecorder": "src/main/browserView/electronBrowserWebmRecorder.ts",
      "main/pixcodeDataSizeWorker": "src/main/pixcodeDataSizeWorker.ts",
      // Scanning of the "Storage" tab of the resource manager Worker: main holds the StorageService and traverses it in an independent thread for new Worker (new URL()) to parse.
      "main/storageScanWorker": "src/main/storageScanWorker.ts",
    },
    outDir: "out",
    format: "esm",
    platform: "node",
    // node:sqlite only has built-in entries with prefixes; removing node: from tsup will incorrectly load the third-party sqlite package.
    removeNodeProtocol: false,
    target: "node22",
    // If undici is directly inlined by the main ESM bundle, the runtime will fall into CommonJS require("assert") inside it.
    // When Electron loads the main product, it will report that Dynamic require of "assert" is not supported.
    // desktop keeps undici as an external dependency, and the remote single file bundle is inlined separately.
    external: desktopNodeRuntimeExternals,
    noExternal: [
      "@pixcode/server",
      "@pixcode/shared",
      "@pixcode/rpc",
      "@pixcode/services",
      "@pixcode/client",
      // Provider Refactor's workspace package exports TypeScript source code; Electron production runtime does not
      // TS loader must be inlined with the Desktop bundle and cannot leave a bare package reference pointing to src/index.ts.
      "@pixcode/provider",
      "@pixcode/provider-node",
      // services has been inlined into main, but its producer import was retained as a bare package reference;
      // electron-builder will exclude node_modules/@pixcode, causing the installation package to start with ERR_MODULE_NOT_FOUND.
      // The producer's JS broker must be inlined along with the services, and the native addon still only exists in the independent Helper.
      "@pixcode/pixcode-cua",
    ],
    define: createMainDefines(),
    // Reason for repair: When main/host watch at the same time and share the out root directory, the default chunk names will overwrite each other.
    // It is possible to make the import of main point to the chunk just rewritten by the host, triggering the occasional startup error of "missing named export".
    // Here, chunks are output according to target directories to ensure product isolation under concurrent builds.
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
      options.chunkNames = "main/chunk-[hash]";
    },
    onSuccess: createDevReadyMarkerHook("main"),
    ...desktopTsupBundleSecurityOptions,
  },
  {
    name: "preload",
    entry: {
      "preload/embeddedBrowserJavaScriptDialog": "src/preload/embeddedBrowserJavaScriptDialog.ts",
      "preload/codingPlanWebview": "src/preload/codingPlanWebview.ts",
      "preload/rewardsWebview": "src/preload/rewardsWebview.ts",
      "preload/browserVideoRecorder": "src/preload/browserVideoRecorder.ts",
      "preload/index": "src/preload/index.ts",
      "preload/resourceManager": "src/preload/resourceManager.ts",
      "preload/cuaPermissionPanel": "src/preload/cuaPermissionPanel.ts",
      "preload/pluginSandbox": "src/preload/pluginSandbox/index.ts",
    },
    outDir: "out",
    format: "cjs",
    platform: "node",
    // node:sqlite only has built-in entries with prefixes; removing node: from tsup will incorrectly load the third-party sqlite package.
    removeNodeProtocol: false,
    target: "node22",
    external: ["electron"],
    noExternal: ["@pixcode/shared"],
    outExtension: () => ({ js: ".cjs" }),
    define: createSharedDefines(),
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
    },
    onSuccess: createDevReadyMarkerHook("preload"),
    ...desktopTsupBundleSecurityOptions,
  },
  {
    // window.pixcode / window.openai alias script inside plugin iframe (thin wrapper on official ext-apps `App`): IIFE, browser platform,
    // It is served by the same origin as pixcode-sandbox:// protocol handler.
    name: "plugin-sandbox-alias",
    loader: { ".css": "text" },
    entry: {
      "plugin-sandbox-alias": "src/renderer/src/plugin-sandbox/alias.ts",
      "gen-ui": "src/renderer/src/plugin-sandbox/genUi.ts",
    },
    // Cannot put out/renderer: vite renderer build emptyOutDir will clear the alias script that was placed first.
    outDir: "out/plugin-sandbox",
    onSuccess: () => copyGenUiRuntimeAssets(resolve("out/plugin-sandbox")),
    format: "iife",
    platform: "browser",
    target: "es2022",
    // Sandbox pages don't have node_modules: the SDK (ext-apps/client/core/zod) must all be typed into IIFE.
    noExternal: [/.*/],
    outExtension: () => ({ js: ".js" }),
    define: createSharedDefines(),
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
    },
    ...desktopTsupBundleSecurityOptions,
  },
  {
    name: "host",
    entry: {
      "host/index": "src/host/index.ts",
      "host/tasksStorageWorker": "src/host/database-startup/tasksStorageWorker.ts",
    },
    outDir: "out",
    format: "esm",
    platform: "node",
    // node:sqlite only has built-in entries with prefixes; removing node: from tsup will incorrectly load the third-party sqlite package.
    removeNodeProtocol: false,
    target: "node22",
    // host and main share the same set of services graph, and continuing to inline undici will trigger the same dynamic require crash in the Electron ESM runtime.
    // This is also retained as an external dependency to avoid failure to start the desktop development state and packaged host process.
    external: desktopNodeRuntimeExternals,
    noExternal: [
      "@pixcode/server",
      "@pixcode/shared",
      "@pixcode/rpc",
      "@pixcode/services",
      "@pixcode/client",
      "@pixcode/provider",
      "@pixcode/provider-node",
      "@pixcode/pixcode-cua",
    ],
    define: createSharedDefines(),
    // Maintain a consistent chunk isolation strategy with main to avoid host/main products from overwriting each other.
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
      options.chunkNames = "host/chunk-[hash]";
    },
    onSuccess: createDevReadyMarkerHook("host"),
    ...desktopTsupBundleSecurityOptions,
  },
  {
    name: "scheduler",
    entry: { "scheduler/index": "src/scheduler/index.ts" },
    outDir: "out",
    format: "esm",
    platform: "node",
    // node:sqlite only has built-in entries with prefixes; removing node: from tsup will incorrectly load the third-party sqlite package.
    removeNodeProtocol: false,
    target: "node22",
    // Isomorphic with host: resident cron scheduler process reuse @pixcode/services (tasks-index + cron),
    // Also retain undici and others as external dependencies to avoid the dynamic require crash of Electron ESM runtime.
    external: desktopNodeRuntimeExternals,
    noExternal: [
      "@pixcode/server",
      "@pixcode/shared",
      "@pixcode/rpc",
      "@pixcode/services",
      "@pixcode/client",
      "@pixcode/provider",
      "@pixcode/provider-node",
      "@pixcode/pixcode-cua",
    ],
    define: createSharedDefines(),
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
      options.chunkNames = "scheduler/chunk-[hash]";
    },
    onSuccess: createDevReadyMarkerHook("scheduler"),
    ...desktopTsupBundleSecurityOptions,
  },
  {
    // The only extension process in the entire App (docs/plugins/extension-host.md §12.1). Extension code runs by plugin path
    // Dynamic import does not enter this bundle; here only the host itself (rpc, shared) and the MCP SDK for extended views are packaged
    // (§8: In-process MCP Client and low-level Server written in method 1). The SDK is inlined into the product, and the installation package does not depend on the node_modules structure.
    name: "extension-host",
    entry: { "extension-host/index": "src/extension-host/index.ts" },
    outDir: "out",
    format: "esm",
    platform: "node",
    removeNodeProtocol: false,
    target: "node22",
    external: desktopNodeRuntimeExternals,
    noExternal: ["@pixcode/shared", "@pixcode/rpc", /^@modelcontextprotocol\//],
    define: createSharedDefines(),
    esbuildOptions(options) {
      applyDesktopTsupEsbuildSecurityOptions(options);
      options.chunkNames = "extension-host/chunk-[hash]";
    },
    onSuccess: createDevReadyMarkerHook("extension-host"),
    ...desktopTsupBundleSecurityOptions,
  },
]);
