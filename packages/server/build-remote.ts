import { readFileSync } from "node:fs";
import { build, type Plugin } from "esbuild";
import {
  REMOTE_SERVER_NATIVE_EXTERNALS,
  validateRemoteServerBundle,
} from "./buildRemoteValidation.js";
import { loadBuiltinProviderConfig } from "../../scripts/builtin-provider-config.mjs";
import { stageThirdPartyNotices } from "../../scripts/third-party-notices.mjs";

const { version, pixcodeCompatibility } = JSON.parse(
  readFileSync("../../package.json", "utf-8"),
) as {
  version: string;
  pixcodeCompatibility?: { minCompatibleVersion?: string };
};
const minCompatibleVersion = pixcodeCompatibility?.minCompatibleVersion ?? version;
const { content: pixcodeBuiltinProviderConfigJson } = await loadBuiltinProviderConfig();

/**
 * Let esbuild bundle node-pty's JS code normally, but keep .node native
 * addon files as external requires. node-pty's loadNativeModule() searches
 * for `./build/Release/pty.node` relative to itself, which matches our
 * deploy layout on the remote.
 *
 * CJS format rather than ESM: node-pty uses __dirname extensively, which does
 * not exist in ESM; CJS output supports it natively without polyfills.
 */
const nativeAddonPlugin: Plugin = {
  name: "native-addon",
  setup(build) {
    // Mark all .node files as external — they can't be bundled
    build.onResolve({ filter: /\.node$/ }, (args) => ({
      path: args.path,
      external: true,
    }));
  },
};

const buildResult = await build({
  entryPoints: ["src/entry-stdio.ts"],
  bundle: true,
  outfile: "dist/remote/pixcode-server.cjs",
  platform: "node",
  format: "cjs",
  target: "node22",
  plugins: [nativeAddonPlugin],
  external: REMOTE_SERVER_NATIVE_EXTERNALS,
  // CJS has no import.meta.url; inject equivalent variables via banner and replace
  // them globally with define so source files remain format-agnostic.
  banner: {
    js: 'var __import_meta_url = require("url").pathToFileURL(__filename).href; var __import_meta_dirname = __dirname;',
  },
  define: {
    "import.meta.url": "__import_meta_url",
    "import.meta.dirname": "__import_meta_dirname",
    __PIXCODE_VERSION__: JSON.stringify(version),
    __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(minCompatibleVersion),
    __PIXCODE_BUILTIN_PROVIDER_CONFIG_JSON__: JSON.stringify(pixcodeBuiltinProviderConfigJson),
  },
  metafile: true,
});

const remoteBundleSource = readFileSync("dist/remote/pixcode-server.cjs", "utf-8");
const bundledInputs = Object.keys(buildResult.metafile.inputs);
validateRemoteServerBundle({ bundledInputs, source: remoteBundleSource });
// Fix: the single-file remote bundle inlines third-party code, so dist/remote must include full notices.
await stageThirdPartyNotices("dist/remote");

console.log("Built dist/remote/pixcode-server.cjs");
