# office-runtime

The viewing panels of built-in document plug-ins (documents, pdf, presentations, spreadsheets) share this runtime. Each plug-in uses the `office` field to declare the panel title and format in its own package.json, and point the `build` script to `scripts/build.mjs` of this package; build a parser and viewer that only retains the format of the plug-in, and output it to `dist/` in the root directory of the plug-in. See [src/CONTRACT.md](src/CONTRACT.md) for panel, MCP tool and anchor syntax.

Invariants:

- The plug-in name is taken from the plug-in's `.pixcode-plugin/plugin.json`, which is also the MCP service name, panel surface id and `ui://<name>/` resource prefix; it cannot be deduced from the directory name (the directory name has the `-plugin` suffix).
- Build must produce `OFFICE_RUNTIME_OUTPUTS` in `contract.ts`. The official plug-in definition, SEA list, desktop packaging and remote assets all list them as required assets. When changing the product path, these must be changed together.
- The product is self-contained: `dist/server.mjs` and panel scripts are packaged with all dependencies by esbuild, and `node_modules` is not read during runtime; third-party permissions are written into `dist/THIRD_PARTY_NOTICES.txt` with the product.
- Viewer read-only: panels and tools never write to workspace files.
