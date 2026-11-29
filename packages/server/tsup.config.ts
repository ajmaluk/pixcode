import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "tsup";
// tsup config itself is bundled, so build helpers must keep their original file location instead of being inlined and relocated.
const { loadBuiltinProviderConfig } = await import(
  pathToFileURL(resolve(import.meta.dirname, "../../scripts/builtin-provider-config.mjs")).href
);
const { stageThirdPartyNotices } = await import(
  pathToFileURL(resolve(import.meta.dirname, "../../scripts/third-party-notices.mjs")).href
);

// tsup config may be loaded from different cwds; resolve the repo root package.json relative to this config file's directory.
const rootPackageJsonPath = resolve(import.meta.dirname, "../../package.json");
const { version, pixcodeCompatibility } = JSON.parse(
  readFileSync(rootPackageJsonPath, "utf-8"),
) as {
  version: string;
  pixcodeCompatibility?: { minCompatibleVersion?: string };
};
const minCompatibleVersion = pixcodeCompatibility?.minCompatibleVersion ?? version;

const { environment: pixcodeEnv, content: pixcodeBuiltinProviderConfigJson } =
  await loadBuiltinProviderConfig();

export const SERVER_HTTP_DEFINES = {
  __PIXCODE_VERSION__: JSON.stringify(version),
  __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(minCompatibleVersion),
  __PIXCODE_ENV__: JSON.stringify(pixcodeEnv),
  __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__: JSON.stringify(pixcodeBuiltinProviderConfigJson),
};

function createSharedDefines() {
  return SERVER_HTTP_DEFINES;
}

export const SERVER_HTTP_EXTERNAL_DEPENDENCIES = [
  "ssh2",
  "node-pty",
  "@napi-rs/keyring",
  "undici",
  "axios",
  "form-data",
  "combined-stream",
  "proxy-from-env",
  "follow-redirects",
  "yazl",
  // Bugfix: node-forge uses dynamic require("crypto") internally, which throws
  // "Dynamic require of \"crypto\" is not supported" when inlined into the server ESM bundle; keep it external like desktop main/host builds.
  "node-forge",
  "yaml",
  // services' feedback log compression pulls in CJS package yazl; if inlined into the ESM bundle,
  // runtime hits dynamic require("fs") and crashes entry-http on startup; keep external for Node native loading.
  "yazl",
  // Bugfix: node-forge (appCaCert self-signed CA path) uses dynamic require("crypto") internally;
  // consistent with desktop tsup.config, it must be externalized for Node native loading.
  "node-forge",
  // Fix: cloud-content ZIP extraction (services/cloud-content) pulls in CJS package yauzl; if inlined into the ESM bundle,
  // entry-http.js fails on load with "Dynamic require of \"fs\" is not supported"; externalize like desktop for Node native loading.
  "yauzl",
];

export default defineConfig({
  // HTTP server output externalizes and inlines third-party code; dist must include full notices (Web/unified dist packages copy dist directly).
  onSuccess: async () => {
    await stageThirdPartyNotices(resolve(import.meta.dirname, "dist"));
  },
  entry: { "entry-http": "src/entry-http.ts" },
  outDir: "dist",
  format: "esm",
  platform: "node",
  // node:sqlite only has a prefixed builtin entry; stripping node: in tsup would mistakenly load a third-party sqlite package.
  removeNodeProtocol: false,
  target: "node22",
  // Workspace package exports point to .ts source, which Node cannot load directly at runtime, so bundle them.
  noExternal: [
    "@pixcode/shared",
    "@pixcode/rpc",
    "@pixcode/services",
    "@pixcode/services/node",
    "@pixcode/client",
  ],
  // ssh2 / node-pty contain .node native addons and cannot be processed by esbuild.
  // Inlining CJS dependencies like undici / axios into an ESM bundle triggers dynamic requires such as
  // require("assert") / require("util") / require("url"), which throw "Dynamic require not supported" under Node's ESM wrapper.
  // Keep them external for the HTTP server so Node loads them natively; build-remote.ts still inlines them into the single-file remote bundle.
  external: SERVER_HTTP_EXTERNAL_DEPENDENCIES,
  define: createSharedDefines(),
  // esbuild does not recognize es2025 in tsconfig.json; use a dedicated tsconfig.build.json to suppress the warning.
  tsconfig: "tsconfig.build.json",
});
