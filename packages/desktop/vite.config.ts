import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolvePixCodeEndpointOrigin } from "@pixcode/shared/pixcodeEndpoint";
import { pdfJsCMapsPlugin } from "../ui/vite/pdfJsCMapsPlugin.js";
import { getBuildMetadata } from "./scripts/build-metadata.mjs";
import { resolveDesktopProductFlavor } from "./scripts/desktop-product-identity.mjs";

// Dynamically load the build tool of the warehouse root to avoid its import.meta.dirname being relocated to the desktop after configuration packaging.
// Optional capabilities during the build period (ARMS, event reporting, automatic updates), see docs/desktop/build-time-optional-capabilities.md
const { resolveBuildTimeConfig, createBuildTimeConfigDefines } = await import(
  pathToFileURL(resolve(__dirname, "../../scripts/build-time-config.mjs")).href
);
const buildTimeConfigDefines = createBuildTimeConfigDefines(
  await resolveBuildTimeConfig(process.env),
);

const buildMetadata = getBuildMetadata();
const desktopRequire = createRequire(import.meta.url);

interface IstanbulInstrumenter {
  instrumentSync(sourceCode: string, filename: string): string;
  lastFileCoverage(): unknown;
  lastSourceMap(): object | null;
}

interface IstanbulLibInstrument {
  createInstrumenter(options: {
    autoWrap: boolean;
    compact: boolean;
    coverageGlobalScope: string;
    coverageGlobalScopeFunc: boolean;
    esModules: boolean;
    parserPlugins: string[];
    preserveComments: boolean;
    produceSourceMap: boolean;
  }): IstanbulInstrumenter;
}

const { createInstrumenter } = desktopRequire("istanbul-lib-instrument") as IstanbulLibInstrument;

function resolveInstalledPackageRoot(packageName: string): string {
  return dirname(desktopRequire.resolve(`${packageName}/package.json`));
}

export const desktopRendererDependencyAliases = {
  // pnpm hoisted/package-local layout changes with installation configuration; hardcoded node_modules subpath
  // This will cause Rolldown to rely on optimization to parse entries such as react/jsx-runtime to non-existent locations.
  // Parse the real installation root directory through Node, which not only retains a single React runtime, but is also compatible with different node-linkers.
  react: resolveInstalledPackageRoot("react"),
  "react-dom": resolveInstalledPackageRoot("react-dom"),
  "lucide-react": resolveInstalledPackageRoot("lucide-react"),
} as const;

function resolvePixCodeEnv(value: string | undefined): "test" | "production" {
  return value?.trim().toLowerCase() === "production" ? "production" : "test";
}

function createE2EUIRendererCoveragePlugin(repoRoot: string): Plugin {
  const sourceRoots = [
    resolve(repoRoot, "packages/ui/src"),
    resolve(repoRoot, "packages/desktop/src/renderer"),
  ].map(normalizePathForVite);
  const instrumenter = createInstrumenter({
    autoWrap: true,
    compact: false,
    coverageGlobalScope: "globalThis",
    coverageGlobalScopeFunc: false,
    esModules: true,
    parserPlugins: ["typescript", "jsx"],
    preserveComments: true,
    produceSourceMap: true,
  });
  const baselineCoverage: Record<string, unknown> = {};
  const baselinePath = resolve(
    repoRoot,
    "packages/desktop/out/renderer/e2e-coverage-baseline.json",
  );

  return {
    name: "pixcode:e2e-ui-source-coverage",
    enforce: "pre",
    transform(sourceCode, id, options) {
      if (options?.ssr || id.startsWith("\0")) {
        return null;
      }
      const filename = stripViteRequestQuery(id);
      const absoluteFilename = isAbsolute(filename) ? filename : resolve(repoRoot, filename);
      const normalizedFilename = normalizePathForVite(absoluteFilename);
      if (!shouldInstrumentE2EUISource(normalizedFilename, sourceRoots)) {
        return null;
      }

      // post-transform instrumentation relies on the merged sourcemap of Vite/React/esbuild,
      // The generated JS coverage points will be back-projected onto TS source code lines such as import and interface.
      // Here, the original TS/TSX AST is instrumented first and then handed over to Vite for compilation to ensure that the coverage map only contains real runtime code.
      const code = instrumenter.instrumentSync(sourceCode, normalizedFilename);
      baselineCoverage[normalizedFilename] = JSON.parse(
        JSON.stringify(instrumenter.lastFileCoverage()),
      );
      return {
        code,
        map: instrumenter.lastSourceMap(),
      };
    },
    closeBundle() {
      // Just reading the page __coverage__ will make the never-loaded lazy chunks disappear, and the denominator is shrunk.
      // coverage build leaves the zero-hit map of the complete renderer graph to the suite reporter for merging.
      mkdirSync(dirname(baselinePath), { recursive: true });
      writeFileSync(baselinePath, `${JSON.stringify(baselineCoverage, null, 2)}\n`, "utf-8");
    },
  };
}

function shouldInstrumentE2EUISource(filename: string, sourceRoots: string[]) {
  return (
    isCoverageSourceFile(filename) &&
    !filename.includes("/node_modules/") &&
    !isDeclarationFile(filename) &&
    !isTestSourceFile(filename) &&
    sourceRoots.some((sourceRoot) => isInsidePath(filename, sourceRoot))
  );
}

function isCoverageSourceFile(filename: string) {
  return [".cts", ".cjs", ".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"].includes(extname(filename));
}

function isDeclarationFile(filename: string) {
  return /\.d\.[cm]?ts$/u.test(filename);
}

function isTestSourceFile(filename: string) {
  return /\.(?:spec|test)\.[cm]?[jt]sx?$/u.test(filename);
}

function isInsidePath(filename: string, directory: string) {
  return filename === directory || filename.startsWith(`${directory}/`);
}

function normalizePathForVite(path: string) {
  return path.replaceAll("\\", "/");
}

function stripViteRequestQuery(id: string) {
  return id.split("?")[0] ?? id;
}

function createReactScanDevPlugin(): Plugin {
  const scriptPath = normalizePathForVite(desktopRequire.resolve("react-scan/dist/auto.global.js"));
  return {
    name: "pixcode:react-scan",
    apply: "serve",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        if (context.path !== "/index.html") return [];
        // Scan must install the hook first and then load React; the ordinary head script ensures the order and avoids asynchronous import missing the first mount.
        return [{ tag: "script", attrs: { src: `/@fs/${scriptPath}` }, injectTo: "head-prepend" }];
      },
    },
  };
}

export default defineConfig(({ command, mode }) => {
  // `.env*` only provide link constants; the current production environment is injected with PIXCODE_ENV by the startup script or CI.
  const env = loadEnv(mode, "../..", "");
  const repoRoot = resolve(__dirname, "../..");
  const pixcodeEnv = resolvePixCodeEnv(env.PIXCODE_ENV);
  // The identity of the installation package is separate from the backend environment; the renderer uses it to decide whether to display the update entry.
  const pixcodeProductFlavor = resolveDesktopProductFlavor({
    ...process.env,
    ...env,
    PIXCODE_ENV: pixcodeEnv,
  });
  const e2eCoverageEnabled =
    env.PIXCODE_E2E_COVERAGE === "1" || process.env.PIXCODE_E2E_COVERAGE === "1";
  const e2eStoreBridgeEnabled =
    env.VITE_PIXCODE_E2E_STORE_BRIDGE === "1" || process.env.VITE_PIXCODE_E2E_STORE_BRIDGE === "1";
  const pixcodeEndpointOrigin = resolvePixCodeEndpointOrigin({
    env: pixcodeEnv,
    envBaseOrigin:
      env.PIXCODE_BASE_URL ??
      env.PIXCODE_ENDPOINT_ORIGIN ??
      (pixcodeEnv === "production" ? env.PIXCODE_PRODUCTION_BASE_URL : env.PIXCODE_TEST_BASE_URL),
  });
  const codingPlanWebviewOrigin =
    env.VITE_CODING_PLAN_WEBVIEW_ORIGIN ?? process.env.VITE_CODING_PLAN_WEBVIEW_ORIGIN ?? "";
  const plugins = [
    // Only development server assembly, all builds are not injected; backend PIXCODE_ENV does not determine whether to enable development tools.
    ...(command === "serve" && mode !== "production" && env.PIXCODE_REACT_SCAN !== "0"
      ? [createReactScanDevPlugin()]
      : []),
    ...(e2eCoverageEnabled ? [createE2EUIRendererCoveragePlugin(repoRoot)] : []),
    pdfJsCMapsPlugin(),
    react(),
    tailwindcss(),
  ];

  return {
    root: "src/renderer",
    plugins,
    resolve: {
      alias: {
        // Fix @ alias resolution failure in UI component library.
        // Cause of the problem: Desktop will directly package the source code of packages/ui, but the current Vite configuration does not know that @ should point to packages/ui/src.
        // As a result, all internal imports in components such as spinner and alert will fail during construction.
        // Completing the alias here on the consumer side is more stable than importing components one by one, and can also be consistent with the web side.
        "@": resolve(__dirname, "../ui/src"),
        ...desktopRendererDependencyAliases,
        // Recharts reads the Path export of d3-path through d3-shape; hoisted node_modules
        // There may be d3-shape/node_modules/d3-path@1.x left in it. Vite pre-build will hit the old package first and report Missing export.
        // Here, d3-path is fixed to the root 3.x entry to ensure that desktop dependency optimization and runtime resolution are consistent.
        "d3-path": resolve(__dirname, "../../node_modules/d3-path/src/index.js"),
      },
      dedupe: ["react", "react-dom", "lucide-react"],
    },
    server: { port: 5174, strictPort: true },
    define: {
      __PIXCODE_VERSION__: JSON.stringify(buildMetadata.appVersion),
      __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(buildMetadata.minCompatibleVersion),
      __PIXCODE_COMMIT__: JSON.stringify(buildMetadata.buildCommitId),
      __PIXCODE_BUILD_TIME__: JSON.stringify(buildMetadata.buildTime),
      __PIXCODE_ENV__: JSON.stringify(pixcodeEnv),
      __PIXCODE_PRODUCT_FLAVOR__: JSON.stringify(pixcodeProductFlavor),
      ...buildTimeConfigDefines,
      __PIXCODE_LOCAL_DEVELOPMENT_RUNTIME__: JSON.stringify(mode !== "production"),
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify(pixcodeEndpointOrigin),
      // Compatible with old renderer reading names; new codes uniformly read VITE_PIXCODE_BASE_URL.
      "import.meta.env.VITE_PIXCODE_ENDPOINT_ORIGIN": JSON.stringify(pixcodeEndpointOrigin),
      "import.meta.env.VITE_CODING_PLAN_WEBVIEW_ORIGIN": JSON.stringify(codingPlanWebviewOrigin),
      "import.meta.env.VITE_REWARDS_WEBVIEW_ORIGIN": JSON.stringify(
        env.VITE_REWARDS_WEBVIEW_ORIGIN ?? process.env.VITE_REWARDS_WEBVIEW_ORIGIN ?? "",
      ),
      // Bugfix: E2E store bridge can only be opened by WDIO special variables to avoid mistaking the PIXCODE_ENV=test product environment for the test running state.
      "import.meta.env.VITE_PIXCODE_E2E_STORE_BRIDGE": JSON.stringify(
        e2eStoreBridgeEnabled ? "1" : "",
      ),
    },
    // Electron uses the file:// protocol to load pages. The resource path must be a relative path, otherwise ERR_FILE_NOT_FOUND will occur.
    base: "./",
    worker: {
      rollupOptions: {
        // The worker entry of @pierre/diffs relies on importing and then registering the message listener.
        // Its missing package sideEffects declaration will cause the production worker sub-build to be shaken to 0B;
        // Only turn off tree shaking built by workers to avoid affecting the main package.
        treeshake: false,
      },
    },
    build: {
      outDir: "../../out/renderer",
      emptyOutDir: true,
      // Electron loads renderer chunks from local disk, not the web. Keep the
      // warning threshold aligned with the intentionally lazy office/diagram
      // chunks while still flagging unexpectedly huge always-loaded bundles.
      chunkSizeWarningLimit: 8000,
      reportCompressedSize: false,
      // If the production package directly exposes the sourceMappingURL, the attacker can restore the business source code on the client side.
      // Use hidden sourcemap in production: the local/release process retains .map and does not expose the mapping entry in the product.
      sourcemap: mode === "production" ? "hidden" : true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replaceAll("\\", "/");
            const localeMatch = normalizedId.match(/\/i18n\/locales\/([^/]+)\.ts$/);
            if (localeMatch) return `locale-${localeMatch[1].toLowerCase()}`;
            if (!normalizedId.includes("/node_modules/")) return undefined;
            // Exclude Shiki grammar/theme bundles from the eager highlight chunk so
            // dynamic language/theme imports stay split instead of emitting an 18+ MB chunk.
            if (
              normalizedId.includes("/shiki/dist/langs/") ||
              normalizedId.includes("/shiki/dist/themes/") ||
              normalizedId.includes("/@shikijs/langs/") ||
              normalizedId.includes("/@shikijs/themes/")
            ) {
              return undefined;
            }
            if (/\/(react|react-dom|scheduler)\//.test(normalizedId)) return "vendor-react";
            if (/\/(mermaid|cytoscape|katex|d3-|dagre|graphlib)/.test(normalizedId))
              return "vendor-diagrams";
            if (/\/(pdfjs-dist|@pdfme|pdf-lib)/.test(normalizedId)) return "vendor-pdf";
            if (/\/(xlsx|exceljs|pptxgenjs|docx|mammoth|office)/.test(normalizedId))
              return "vendor-office";
            if (/\/(shiki|@shikijs|highlight\.js|prismjs)/.test(normalizedId))
              return "vendor-highlight";
            if (/\/(recharts|d3-shape|d3-path|d3-scale|d3-array)/.test(normalizedId))
              return "vendor-charts";
            if (/\/@xterm\//.test(normalizedId)) return "vendor-terminal";
            if (/\/(lexical|@lexical)\//.test(normalizedId)) return "vendor-editor";
            if (/\/@modelcontextprotocol\//.test(normalizedId)) return "vendor-mcp";
            if (
              /\/(pinyin-pro|lucide-react|@dnd-kit|motion|motion-dom|framer-motion)\//.test(
                normalizedId,
              )
            )
              return "vendor-ui";
            return undefined;
          },
        },
        input: {
          index: resolve(__dirname, "src/renderer/index.html"),
          "resource-manager": resolve(__dirname, "src/renderer/resource-manager.html"),
          "cua-permission-panel": resolve(__dirname, "src/renderer/cua-permission-panel.html"),
          // A trusted shell for the plugin UI sandbox, provided via pixcode-sandbox://
          "plugin-sandbox": resolve(__dirname, "src/renderer/plugin-sandbox.html"),
        },
      },
    },
  };
});
