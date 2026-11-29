import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolveRuntimePixCodeEndpointOrigin } from "../shared/src/pixcodeEndpoint.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = resolve(HERE, "../..");
const { version } = JSON.parse(readFileSync(resolve(REPO_ROOT, "package.json"), "utf8"));

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, REPO_ROOT, ""), ...process.env };
  const pixcodeEnv = env.PIXCODE_ENV?.trim().toLowerCase() === "production" ? "production" : "test";
  const endpointEnv = { ...env, PIXCODE_ENV: pixcodeEnv };
  const endpointOrigin = resolveRuntimePixCodeEndpointOrigin(endpointEnv);

  return {
    root: resolve(HERE),
    base: "/cn/share/",
    // Share reuses Web material-icons, but does not copy the complete Web source code/dependencies.
    // In this way, both dev:web-share and Docker production builds read icons from the same public resource.
    publicDir: resolve(REPO_ROOT, "packages/web/public"),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [
        { find: "@", replacement: resolve(REPO_ROOT, "packages/ui/src") },
        // Docker only installs dependencies for web-share, and the reused Web/UI source files cannot find sibling dependency links.
        // The root entry must match exactly to avoid rewriting sub-paths such as shared/mcp-apps to index.ts/mcp-apps.
        {
          find: /^@pixcode\/shared$/,
          replacement: resolve(REPO_ROOT, "packages/shared/src/index.ts"),
        },
        // Bugfix: The file link menu of message.tsx statically references useWorkspaceServices/file-menu, and the two values ​​​​are imported.
        // @pixcode/rpc, shared the read-only timeline so brought rpc; the image did not install it and the Docker build failed to parse. rpc has no third-party dependencies,
        // When the shared page does not have services, it will not go to the branch, so it points directly to the source code (Dockerfile synchronously copies rpc/src).
        {
          find: /^@pixcode\/rpc$/,
          replacement: resolve(REPO_ROOT, "packages/rpc/src/index.ts"),
        },
        // Bugfix: the shared/app-control value is imported into the session-control contract; the image only copies the source code of the package (the only third-party dependency zod has been shared by
        // Installation), Docker build resolution fails when the alias is not registered.
        {
          find: /^@pixcode\/session-control\/contracts$/,
          replacement: resolve(REPO_ROOT, "packages/session-control/src/contract.ts"),
        },
        // Share images do not install @pixcode/ui (which brings in the services closure), and subpath imports must explicitly point to the source code.
        {
          find: "@pixcode/ui/useTheme",
          replacement: resolve(REPO_ROOT, "packages/ui/src/useTheme.ts"),
        },
        // The read-only timeline's protocol subpath is also an admission statement guarded by shareBuildBoundary.
        {
          find: "@pixcode/shared/pixcode-protocol-v4",
          replacement: resolve(REPO_ROOT, "packages/shared/src/pixcode-protocol-v4/index.ts"),
        },
        // Bugfix: After test-ids is changed to only import from subpaths, the share closures such as reasoning.tsx and ToolSummaryRow.tsx
        // The file refers to it; the image does not have a dependency link for packages/ui, and Docker build resolution fails when the alias is not registered.
        {
          find: "@pixcode/shared/test-ids",
          replacement: resolve(REPO_ROOT, "packages/shared/src/test-ids.ts"),
        },
        // Basic controls for sharing management page reuse; only rely on radix-ui / cva / lucide, all within the share-ui dependency closure.
        {
          find: "@pixcode/ui/button",
          replacement: resolve(REPO_ROOT, "packages/ui/src/components/ui/button.tsx"),
        },
        {
          find: "@pixcode/ui/dropdown-menu",
          replacement: resolve(REPO_ROOT, "packages/ui/src/components/ui/dropdown-menu.tsx"),
        },
        {
          find: "@pixcode/ui/alert-dialog",
          replacement: resolve(REPO_ROOT, "packages/ui/src/components/ui/alert-dialog.tsx"),
        },
        {
          find: "@pixcode/ui/conversation-share-readonly",
          replacement: resolve(REPO_ROOT, "packages/share-ui/src/index.ts"),
        },
        // The login card needs to use the provider icon; it only relies on shared/lucide/cn and does not introduce services/rpc.
        {
          find: "@pixcode/ui/oauth-provider-icon",
          replacement: resolve(REPO_ROOT, "packages/ui/src/lib/oauthProviderIcon.tsx"),
        },
      ],
    },
    define: {
      __PIXCODE_VERSION__: JSON.stringify(version),
      __PIXCODE_COMMIT__: JSON.stringify(env.PIXCODE_COMMIT || "unknown"),
      __PIXCODE_ENV__: JSON.stringify(pixcodeEnv),
      "import.meta.env.VITE_PIXCODE_BASE_URL": JSON.stringify(endpointOrigin),
      "import.meta.env.VITE_PIXCODE_ENDPOINT_ORIGIN": JSON.stringify(endpointOrigin),
    },
    build: {
      outDir: resolve(REPO_ROOT, "packages/web-share/dist"),
      emptyOutDir: true,
      sourcemap: mode === "production" ? "hidden" : true,
    },
  };
});
