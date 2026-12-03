import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const rootPackage = JSON.parse(
  readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"),
) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: {
    __PIXCODE_RELEASE_VERSION__: JSON.stringify(rootPackage.version),
  },
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0 },
});
