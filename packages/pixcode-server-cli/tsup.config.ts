import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const rootPackageJson = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../package.json"), "utf8"),
) as { version: string; pixcodeCompatibility?: { minCompatibleVersion?: string } };
const minCompatibleVersion =
  rootPackageJson.pixcodeCompatibility?.minCompatibleVersion ?? rootPackageJson.version;

// tsup config itself gets bundled; the build tool must preserve its original file location and cannot be inlined and relocated.
const { loadBuiltinProviderConfig } = await import(
  pathToFileURL(resolve(import.meta.dirname, "../../scripts/builtin-provider-config.mjs")).href
);

const { content: pixcodeBuiltinProviderConfigJson } = await loadBuiltinProviderConfig();

export const SERVER_CLI_DEFINES = {
  __PIXCODE_VERSION__: JSON.stringify(rootPackageJson.version),
  __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(minCompatibleVersion),
  __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__: JSON.stringify(pixcodeBuiltinProviderConfigJson),
};

export default defineConfig({
  entry: {
    "server-cli": "src/main.ts",
    "server-core": "src/server-core/entry.ts",
  },
  outDir: "dist",
  format: ["esm"],
  platform: "node",
  // node:sqlite only has a prefixed built-in entry; stripping `node:` in tsup would mistakenly load a third-party sqlite package.
  removeNodeProtocol: false,
  target: "node22",
  sourcemap: true,
  splitting: false,
  banner: {
    js: 'import { fileURLToPath as __pixcodeFileURLToPath } from "node:url"; import { dirname as __pixcodeDirname } from "node:path"; const __filename = __pixcodeFileURLToPath(import.meta.url); const __dirname = __pixcodeDirname(__filename);',
  },
  noExternal: ["@pixcode/shared", "@pixcode/rpc", "@pixcode/services"],
  define: SERVER_CLI_DEFINES,
  external: [
    "node-pty",
    "@napi-rs/keyring",
    "ssh2",
    "yaml",
    // Bug reason: services log archiving still indirectly uses yazl; when inlined into ESM, require("fs") crashes at startup.
    // Keep it external so staging collects the production dependency closure and Node loads it as CJS.
    "yazl",
    // Bug reason: after inlining the Feishu SDK into ESM, its CJS dependencies (qs -> object-inspect, etc.) require Node built-in modules,
    // throwing Dynamic require on the first persistent connection; esbuild lazy init only runs once, so retries get a half-initialized module,
    // causing remote bots to report "Lark.EventDispatcher is not a constructor". Keep it external like Desktop Host
    // so Node loads the CJS implementation and staging collects the same-origin SDK from workspace based on bare imports in the bundle.
    "@larksuiteoapi/node-sdk",
    "node-forge",
    "undici",
    "axios",
    "form-data",
    "combined-stream",
    "proxy-from-env",
    "follow-redirects",
    "@lydell/node-pty-darwin-arm64",
    "@lydell/node-pty-darwin-x64",
    "@lydell/node-pty-linux-arm64",
    "@lydell/node-pty-linux-x64",
  ],
});
