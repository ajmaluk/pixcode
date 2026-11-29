import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));

function normalizePath(value: string): string {
  return value.replaceAll("\\", "/");
}

// This dependency boundary guard originally resided in browser-use-plugin/test/bundle-boundary.test.ts (entry is
// browser-use src/mcp/server.ts). After the node_repl host extracts the cost package, the entry will be moved accordingly, and the guards must follow.
// Move: Leaving it on the browser-use side will point to the deleted src/mcp/, and this package is the product of plugin host import.
// The relative path depth remains unchanged (both packages are apps/pixcode-cli/packages/*), so the following ../contracts,
// Prefixes such as ../../../../packages/shared are valid as-is.
describe("node_repl MCP bundle boundary", () => {
  it("Only relies on the core REPL engine and does not bring in agents, tools or workflow compilers.", async () => {
    const result = await build({
      absWorkingDir: packageRoot,
      bundle: true,
      entryPoints: ["src/server.ts"],
      format: "esm",
      legalComments: "none",
      metafile: true,
      platform: "node",
      target: "node24",
      write: false,
    });
    const inputs = Object.keys(result.metafile.inputs).map((path) =>
      normalizePath(resolve(packageRoot, path)),
    );
    const coreRoot = `${normalizePath(resolve(packageRoot, "../core/dist"))}/`;
    const coreInputs = inputs.filter((path) => path.startsWith(coreRoot));
    expect(coreInputs.length).toBeGreaterThan(0);
    // Reason for the bug: Only taking NodeReplSession from the main entrance will also bring in the entire set of business dependencies due to top-level side effects.
    // Check dependency boundaries instead of fixed package sizes, allowing the REPL itself to add implementation files.
    expect(coreInputs.find((path) => !path.startsWith(`${coreRoot}repl/`))).toBeUndefined();
    expect(
      inputs.find((path) => /(?:^|\/)(?:dynamic-workflow|typescript)\//u.test(path)),
    ).toBeUndefined();

    const contractRoot = `${normalizePath(resolve(packageRoot, "../contracts/dist"))}/`;
    const contractInputs = inputs
      .filter((path) => path.startsWith(contractRoot))
      .map((path) => path.slice(contractRoot.length));
    expect(contractInputs.sort()).toEqual([
      "interfaces/mcp.port.js",
      "tools/json-schema.js",
      "tools/node-repl.js",
    ]);

    const sharedRoot = `${normalizePath(resolve(packageRoot, "../../../../packages/shared/src"))}/`;
    const sharedInputs = inputs.filter((path) => path.startsWith(sharedRoot));
    expect(sharedInputs.length).toBeGreaterThan(0);
    // Even if the same general entry only takes a constant, schema in other fields will be initialized; the Worker will bear this overhead repeatedly.
    expect(
      sharedInputs.find((path) => !path.startsWith(`${sharedRoot}browser-use/`)),
    ).toBeUndefined();
  });
});
