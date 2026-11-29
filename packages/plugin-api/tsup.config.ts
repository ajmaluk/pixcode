import { defineConfig } from "tsup";

// Declaration package for external plugin authors (docs/plugins/extension-host.md §17.9):
// tsup's dts uses rollup-plugin-dts internally to inline protocol modules and session-control declarations into dist, leaving only zod as an external dependency.
// Inlined sources resolve using each package's own conventions: shared's `#src/*` and session-control's `#session-control/*` are mapped here,
// otherwise rollup leaves them as external modules in the output, which cannot be resolved outside the repo.
export default defineConfig({
  entry: {
    index: "src/contract.ts",
    manifest: "src/manifest.ts",
    sessions: "src/sessions.ts",
    "protocol-v4": "src/protocol-v4.ts",
  },
  format: ["esm"],
  outDir: "dist",
  clean: true,
  dts: {
    only: true,
    resolve: [/^@pixcode\//, /^#/],
    compilerOptions: {
      // tsup sets baseUrl internally, which TypeScript 6 flags as deprecated.
      ignoreDeprecations: "6.0",
      composite: false,
      declarationMap: false,
      // Inlined sources live across packages/, so set rootDir to the repository root.
      rootDir: "../..",
      // Inlined v4 protocol source contains runtime code using DOM and Node global types; the output retains only exported declarations.
      lib: ["es2024", "dom"],
      types: ["node"],
      paths: {
        "@pixcode/shared/extension-host": ["../shared/src/extension-host/index.ts"],
        "@pixcode/shared/pixcode-protocol-v4": ["../shared/src/pixcode-protocol-v4/index.ts"],
        "@pixcode/session-control/contracts": ["../session-control/src/contract.ts"],
        "#src/*": ["../shared/src/*"],
        "#session-control/*": ["../session-control/src/*"],
      },
    },
  },
});
