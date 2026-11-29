import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { pdfJsCMapsPlugin } from "../ui/vite/pdfJsCMapsPlugin.js";
import { thirdPartyNoticesVitePlugin } from "../../scripts/third-party-notices.mjs";
import { resolveRemoteFrontendVersion } from "./vite/remoteFrontendVersion.mjs";
// Bugfix: Vite config executes during Node load time and cannot import the @pixcode/shared root entry.
// The root entry contains NodeNext-style source re-exports, so Node looks for real .js files and fails during bootstrap.
import { resolveRuntimePixCodeEndpointOrigin } from "@pixcode/shared/pixcodeEndpoint";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const { version, pixcodeCompatibility } = JSON.parse(
  readFileSync(resolve(REPO_ROOT, "package.json"), "utf-8"),
) as { version: string; pixcodeCompatibility?: { minCompatibleVersion?: string } };
const minCompatibleVersion = pixcodeCompatibility?.minCompatibleVersion ?? version;

function resolvePixCodeEnv(value: string | undefined): "test" | "production" {
  return value?.trim().toLowerCase() === "production" ? "production" : "test";
}

export default defineConfig(({ mode }) => {
  // `.env*` only provides URL constants; the active product environment is injected as PIXCODE_ENV by launch scripts or CI.
  // Launch scripts explicitly select test/production via process.env, which must take precedence over .env files,
  // otherwise share:test could be misresolved to the wrong endpoint by stale mode config.
  const env = { ...loadEnv(mode, REPO_ROOT, ""), ...process.env };
  const pixcodeEnv = resolvePixCodeEnv(env.PIXCODE_ENV);
  const endpointEnv = {
    ...env,
    PIXCODE_ENV: pixcodeEnv,
  };
  const pixcodeEndpointOrigin = resolveRuntimePixCodeEndpointOrigin(endpointEnv);

  return {
    plugins: [pdfJsCMapsPlugin(), react(), tailwindcss(), thirdPartyNoticesVitePlugin()],
    resolve: {
      alias: [
        // Fix @ alias resolution failure in the UI component library.
        // Cause: packages/ui source is bundled directly by the web app via Vite, but web did not declare @ -> packages/ui/src,
        // so imports like "@/components/lib/utils" fail with module-not-found during build.
        // Adding the alias in the consumer Vite config keeps existing component source untouched with minimal impact.
        { find: "@", replacement: resolve(__dirname, "../ui/src") },
        // Recharts depends on d3-shape@3.x, which requires the Path export from d3-path.
        // Hoisted node_modules may expose an older d3-path@1.x next to d3-shape to Vite pre-bundling,
        // causing both desktop/Web dev to fail during dependency optimization; point explicitly to the root 3.x entry.
        {
          find: "d3-path",
          replacement: resolve(__dirname, "../../node_modules/d3-path/src/index.js"),
        },
        // Bugfix: pdf.js default builds call URL.parse (Chrome 126) and Promise.withResolvers (Chrome 119)
        // directly in the main thread and Worker. On Chrome/Edge 111–125, opening a string-URL PDF throws
        // TypeError in getUrlProp() and crashes the session area; Worker has an isolated global so main.tsx polyfills cannot reach it.
        // Switch only Web to the same-version legacy build, whose main thread and Worker files each bundle core-js polyfills.
        // Must use exact regex matching: a string key matches by prefix and would rewrite worker subpaths incorrectly.
        { find: /^pdfjs-dist$/, replacement: "pdfjs-dist/legacy/build/pdf.mjs" },
        {
          find: /^pdfjs-dist\/build\/pdf\.worker\.min\.mjs(?=$|\?)/,
          replacement: "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        },
      ],
    },
    server: {
      port: 5173,
      proxy: {
        // During local Web login debugging, OAuth token exchange must hit the online same-origin endpoint first.
        // Place this dedicated proxy before the `/api` wildcard proxy so it is not forwarded to the local server (404).
        "/api/v1/oauth": {
          target: pixcodeEndpointOrigin,
          changeOrigin: true,
          secure: true,
        },
        "/api/v1/remote": {
          target: pixcodeEndpointOrigin,
          changeOrigin: true,
          secure: true,
          ws: true,
        },
        // Proxy /ws and /api requests to the server (default port 3030)
        "/ws": { target: "ws://localhost:3030", ws: true },
        "/api": { target: "http://localhost:3030" },
      },
    },
    optimizeDeps: {
      // Fix: explicitly include react entries during dependency pre-bundling to avoid rolldown returning
      // extensionless paths when resolving `react/jsx-runtime` / `react/jsx-dev-runtime` (UNLOADABLE_DEPENDENCY).
      include: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
      // pdfjs-dist is pure ESM and does not need pre-bundling. The alias above causes dev dependency scanning
      // to treat ?url workers as pre-bundled dependencies and crash, causing 504 on pdf-viewer dynamic import; exclude to serve as source.
      exclude: ["pdfjs-dist"],
    },
    worker: {
      rollupOptions: {
        // @pierre/diffs worker entry relies on side effects of import to register message listeners.
        // Its missing package sideEffects declaration causes production worker sub-builds to be tree-shaken to 0B;
        // disable tree-shaking only for worker builds to avoid affecting the main bundle.
        treeshake: false,
      },
    },
    define: {
      __PIXCODE_VERSION__: JSON.stringify(
        resolveRemoteFrontendVersion(version, process.env.WEB_REMOTE_FRONTEND_VERSION),
      ),
      __PIXCODE_MIN_COMPATIBLE_VERSION__: JSON.stringify(minCompatibleVersion),
      __PIXCODE_COMMIT__: JSON.stringify(env.PIXCODE_COMMIT || "unknown"),
      __PIXCODE_ENV__: JSON.stringify(pixcodeEnv),
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify(pixcodeEndpointOrigin),
      // Legacy Web runtime env name compatibility; new code uniformly reads VITE_PIXCODE_BASE_URL.
      "import.meta.env.VITE_PIXCODE_ENDPOINT_ORIGIN": JSON.stringify(pixcodeEndpointOrigin),
    },
    build: {
      // Do not expose sourceMappingURL in production browser artifacts to avoid client-side source recovery.
      sourcemap: mode === "production" ? "hidden" : true,
    },
  };
});
