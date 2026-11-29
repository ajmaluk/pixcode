import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// `@pixcode/dynamic-workflow/projections` is a pure projection bucket for the portfolio browser package
// (docs/chat/workflow-portfolio.md): The site recalculates the projection on-site on the frozen core.json, and the entire chain cannot
// Drag `typescript` (the compiler used when the analyzer casts core) into the front-end bundle. There is no need to rely on the packager error to find out——
// Directly statically traverse the ESM import closure of dist/projections.js (tsc has erased the type-only import,
// so dist Every remaining item in `from "…"` are all runtime dependencies), assert that there is no one in the reachable file import bare
// Specifier "typescript". Any time you connect the projection module to a module with a compiler such as causality-order.ts
// Changes will be posted here immediately, and leaked files will be listed.
//
// Depends on dist: turbo's test task dependsOn build; please run naked before running `pnpm test` in the package directory.
// `pnpm run build`, otherwise what is checked here is the product of the last build.
const distDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const ENTRY = join(distDir, "projections.js");

/** Each static import / re-export specifier (including `export … from`),side-effect import It counts. */
const SPECIFIER =
  /(?:^|\n)\s*(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']/g;

function specifiersOf(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const match of source.matchAll(SPECIFIER)) out.push((match[1] ?? match[2]) as string);
  return out;
}

/** Reachable dist files and bare (non-relative) specifiers appearing in them, sorted by found files. */
function walk(entry: string): { files: string[]; bare: Map<string, string[]> } {
  const files: string[] = [];
  const bare = new Map<string, string[]>();
  const queue = [entry];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const file = queue.shift() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    files.push(file);
    for (const spec of specifiersOf(file)) {
      if (spec.startsWith(".") || spec.startsWith("/")) {
        queue.push(resolve(dirname(file), spec));
      } else {
        const list = bare.get(spec) ?? [];
        list.push(file);
        bare.set(spec, list);
      }
    }
  }
  return { bare, files };
}

describe("projections barrel is browser-safe", () => {
  it("no reachable dist file imports typescript (or any other bare specifier)", () => {
    const { bare, files } = walk(ENTRY);
    // The bucket itself plus the projection module it exports - the closure cannot be reduced to just the entry file.
    expect(files.length).toBeGreaterThan(5);
    const leaks = [...bare.entries()].map(
      ([spec, importers]) => `${spec} <- ${importers.join(", ")}`,
    );
    expect(leaks, "bare imports reachable from the browser barrel").toEqual([]);
    expect(bare.has("typescript")).toBe(false);
    // Reverse verification: If you follow the same set of traversals, the root export must reach typescript - otherwise it means that the traversal itself is invalid.
    expect(walk(join(distDir, "index.js")).bare.has("typescript")).toBe(true);
  });

  it("does not reach the analyzer front-end modules", () => {
    const { files } = walk(ENTRY);
    const names = files.map((file) => file.slice(distDir.length + 1));
    for (const forbidden of [
      "analysis/causality-order.js",
      "analysis/analyze.js",
      "compiler/compile.js",
      "analysis/domain.js",
    ]) {
      expect(names, `${forbidden} must not be reachable`).not.toContain(forbidden);
    }
  });
});
