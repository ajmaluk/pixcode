/**
 * architecture:adopt — Register a directory as a managed module.
 *
 * Design purpose: The unmanaged-new-file rule requires new code to live inside a managed module,
 * so "registering a module" must be cheaper than "bypassing the rule". This command does in one shot:
 *   1. Infer `requires` from actual imports (can be merged with --requires)
 *   2. Generate missing four-piece scaffolding (module.ts / contract.ts / contract.example.ts / CONTRACT.md)
 *   3. Register in architecture-policy.yaml (preserving comments; if already present, set managed: true without duplicating)
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";

import {
  discoverFiles,
  importsOf,
  loadPolicy,
  moduleForFile,
  posix,
  resolveImport,
} from "./policy.mjs";
import { loadWorkspace } from "./resolver.mjs";

const ARTIFACTS = ["module.ts", "contract.ts", "contract.example.ts", "CONTRACT.md"];

function camel(id) {
  return id.replace(/[-_](\w)/g, (_, c) => c.toUpperCase());
}

function templates({ id, requires, layer }) {
  const name = camel(id);
  return {
    "module.ts": `/**
 * ${id} module manifest (architecture-governance managed module).
 * Layer: ${layer}. Keep architecture-policy.yaml in sync when modifying requires (verified by checker).
 */
export const ${name}Module = {
  id: "${id}",
  requires: [${requires.map((item) => `"${item}"`).join(", ")}],
  provides: ["${id}"],
  publicEntrypoints: ["index.ts", "contract.ts"],
} as const;
`,
    "contract.ts": `/**
 * ${id} public contract: everything callers need to know to call this module correctly; everything else is hidden.
 * Document pre/postconditions, idempotency, emitted events, and whether persistence is awaited on each method.
 */
export type ${name[0].toUpperCase() + name.slice(1)}Id = string & { readonly __brand: "${name[0].toUpperCase() + name.slice(1)}Id" };

export interface ${name[0].toUpperCase() + name.slice(1)}Contract {
  // TODO(${id}): One method per intent, no more than 8.
}
`,
    "contract.example.ts": `/**
 * ${id} standard usage example: agents write code by imitation; this is the reference to imitate.
 */
import type { ${name[0].toUpperCase() + name.slice(1)}Contract } from "./contract.js";

export function example${name[0].toUpperCase() + name.slice(1)}(_contract: ${name[0].toUpperCase() + name.slice(1)}Contract): void {
  // TODO(${id}): Show the most common end-to-end call.
}
`,
    "CONTRACT.md": `# ${id}

Keep within one page. Only write the three things types and tests cannot express: module intent, invariants, and which hook points handle intersections with other modules.

Invariants:

- TODO
`,
  };
}

export async function adoptModule({
  cwd = process.cwd(),
  id,
  roots,
  layer = "adapters",
  owner = null,
  requires = [],
  publicEntrypoints = null,
}) {
  if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`Invalid module id: ${id}`);
  if (!Array.isArray(roots) || roots.length === 0)
    throw new Error("At least one --root must be provided");
  const absoluteRoots = roots.map((root) => path.resolve(cwd, root));
  for (const root of absoluteRoots) {
    const stat = await fs.stat(root).catch(() => null);
    if (!stat?.isDirectory()) throw new Error(`root is not a directory: ${root}`);
  }

  const policyPath = path.join(cwd, "architecture-policy.yaml");
  const doc = parseDocument(await fs.readFile(policyPath, "utf8"));
  const modules = doc.get("modules");
  if (!modules || typeof modules.items === "undefined")
    throw new Error("architecture-policy.yaml is missing the modules sequence");
  const existing = modules.items.find((item) => item.get?.("id") === id);
  const primaryRoot = posix(path.relative(cwd, absoluteRoots[0]));
  const entrypoints = publicEntrypoints ?? [
    `${primaryRoot}/index.ts`,
    `${primaryRoot}/contract.ts`,
  ];

  // Infer requires using a "hypothetically registered" policy view first, so files in the new module are not attributed to their containing legacy module.
  const currentPolicy = await loadPolicy(cwd);
  const virtualModule = {
    id,
    roots: absoluteRoots,
    managed: true,
    requires: [],
    publicEntrypoints: entrypoints,
    layers: { [layer]: "." },
    layerOrder: [layer],
    owner,
  };
  const virtualPolicy = {
    ...currentPolicy,
    modules: [...currentPolicy.modules.filter((module) => module.id !== id), virtualModule],
  };
  const workspace = await loadWorkspace(cwd);
  const files = await discoverFiles(virtualPolicy);
  const knownFiles = new Set(files);
  const inferred = new Set(requires);
  for (const file of files) {
    if (moduleForFile(file, virtualPolicy)?.id !== id) continue;
    const source = await fs.readFile(file, "utf8");
    for (const specifier of importsOf(file, source)) {
      const target = resolveImport(file, specifier, knownFiles, workspace);
      const targetModule = target && moduleForFile(target, virtualPolicy);
      if (targetModule && targetModule.id !== id) inferred.add(targetModule.id);
    }
  }
  const finalRequires = [...inferred].sort();

  const created = [];
  const rendered = templates({ id, requires: finalRequires, layer });
  for (const artifact of ARTIFACTS) {
    const target = path.join(absoluteRoots[0], artifact);
    const exists = await fs.stat(target).catch(() => null);
    if (exists) continue;
    await fs.writeFile(target, rendered[artifact]);
    created.push(posix(path.relative(cwd, target)));
  }

  let registered = false;
  if (existing) {
    existing.set("managed", true);
    if (!existing.has("requires")) existing.set("requires", finalRequires);
    if (!existing.has("publicEntrypoints")) existing.set("publicEntrypoints", entrypoints);
    if (!existing.has("layers")) existing.set("layers", { [layer]: "." });
    if (owner && !existing.has("owner")) existing.set("owner", owner);
  } else {
    const node = doc.createNode({
      id,
      roots: absoluteRoots.map((root) => posix(path.relative(cwd, root))),
      managed: true,
      requires: finalRequires,
      publicEntrypoints: entrypoints,
      layers: { [layer]: "." },
      ...(owner ? { owner } : {}),
    });
    node.commentBefore = ` ${id}: registered by architecture:adopt`;
    modules.add(node);
    registered = true;
  }
  await fs.writeFile(policyPath, doc.toString({ lineWidth: 0 }));
  await loadPolicy(cwd);
  return {
    id,
    roots: absoluteRoots.map((root) => posix(path.relative(cwd, root))),
    requires: finalRequires,
    created,
    registered,
  };
}
