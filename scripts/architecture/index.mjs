import { promises as fs } from "node:fs";
import path from "node:path";

import {
  countPublicMethods,
  discoverFiles,
  importDeclarationsOf,
  isException,
  layerForFile,
  loadPolicy,
  manifestRequires,
  moduleForFile,
  posix,
  publicEntrypointMatches,
  resolveImport,
} from "./policy.mjs";
import { loadWorkspace } from "./resolver.mjs";
import { cycleViolations, unmanagedNewFileViolations, violation } from "./violations.mjs";

async function readBaseline(cwd) {
  try {
    return JSON.parse(await fs.readFile(path.join(cwd, ".architecture-baseline.json"), "utf8"));
  } catch {
    return { version: 1, violations: [] };
  }
}

export async function checkArchitecture({
  cwd = process.cwd(),
  changedFiles = null,
  addedFiles = null,
} = {}) {
  const policy = await loadPolicy(cwd);
  const workspace = await loadWorkspace(cwd);
  const files = await discoverFiles(policy);
  const knownFiles = new Set(files);
  const modulesByFile = new Map(files.map((file) => [file, moduleForFile(file, policy)]));
  const edges = new Map(files.map((file) => [file, []]));
  const violations = [];
  const manifestRequiresByModule = new Map();
  const moduleIds = new Set(policy.modules.map((module) => module.id));

  const today = new Date().toISOString().slice(0, 10);
  for (const exception of policy.exceptions) {
    if (exception.expires && exception.expires < today) {
      violations.push(
        violation({
          cwd,
          rule: "expired-exception",
          file: path.join(cwd, "architecture-policy.yaml"),
          detail: exception.id ?? exception.rule,
          message: `Exception ${exception.id ?? exception.rule} expired on ${exception.expires}`,
          global: true,
        }),
      );
    }
  }

  for (const module of policy.modules.filter((item) => item.managed)) {
    const moduleFiles = files.filter((file) => modulesByFile.get(file)?.id === module.id);
    const manifest = moduleFiles.find((file) => path.basename(file) === "module.ts");
    if (manifest) {
      const declared = manifestRequires(await fs.readFile(manifest, "utf8"));
      if (declared) {
        manifestRequiresByModule.set(module.id, declared);
        // manifest-policy-mismatch: docs state "policy and module manifest must cross-validate"; the first version only read module.ts first.
        const unknown = declared.filter((id) => !moduleIds.has(id));
        const onlyInManifest = declared.filter((id) => !module.requires.includes(id));
        const onlyInPolicy = module.requires.filter((id) => !declared.includes(id));
        if (unknown.length || onlyInManifest.length || onlyInPolicy.length) {
          const parts = [];
          if (unknown.length) parts.push(`unknown module(s) ${unknown.join(", ")}`);
          if (onlyInManifest.length) parts.push(`only in module.ts: ${onlyInManifest.join(", ")}`);
          if (onlyInPolicy.length) parts.push(`only in policy: ${onlyInPolicy.join(", ")}`);
          violations.push(
            violation({
              cwd,
              rule: "manifest-policy-mismatch",
              file: manifest,
              detail: parts.join("; "),
              module,
              message: `requires mismatch between module.ts and architecture-policy.yaml: ${parts.join("; ")}`,
            }),
          );
        }
      }
    }
    // App unit tests are retired; module boundaries rely on contracts, examples, and docs rather than enforcing test scaffolding.
    const required = ["module.ts", "contract.ts", "contract.example.ts", "CONTRACT.md"];
    for (const artifact of required) {
      // Fix reason: discoverFiles only collects source extensions, so CONTRACT.md is never in moduleFiles;
      // the first version falsely reported missing CONTRACT.md for every managed module (hidden under --changed by scope filtering).
      const present = (
        await Promise.all(
          module.roots.map((root) =>
            fs.stat(path.join(root, artifact)).then(
              () => true,
              () => false,
            ),
          ),
        )
      ).some(Boolean);
      if (!present) {
        violations.push(
          violation({
            cwd,
            rule: "missing-module-artifact",
            file: module.roots[0],
            detail: artifact,
            module,
            message: `Module ${module.id} is missing ${artifact}`,
          }),
        );
      }
    }
  }

  for (const file of files) {
    // CONTRACT.md only participates in artifact existence checks; examples in docs must not be treated as source dependencies or line counts.
    if (path.extname(file) === ".md") continue;
    const module = modulesByFile.get(file);
    if (!module) continue;
    const source = await fs.readFile(file, "utf8");
    const declarations = importDeclarationsOf(file, source);
    // Build edges for all files (including unmanaged), otherwise --changed reverse closure and cycle detection would miss edges; rules only apply to managed modules.
    for (const { specifier } of declarations) {
      const target = resolveImport(file, specifier, knownFiles, workspace);
      if (target) edges.get(file).push(target);
    }
    if (policy.global.managedOnly && !module.managed) continue;

    const lines = source.split(/\r?\n/).length;
    if (lines > policy.global.maxFileLines && !isException(policy, "max-file-lines", file, cwd)) {
      violations.push(
        violation({
          cwd,
          rule: "max-file-lines",
          file,
          detail: String(lines),
          module,
          message: `File has ${lines} lines, exceeding limit of ${policy.global.maxFileLines} lines`,
        }),
      );
    }
    if (path.basename(file).startsWith("contract.") && lines > policy.global.maxContractLines) {
      violations.push(
        violation({
          cwd,
          rule: "max-contract-lines",
          file,
          detail: String(lines),
          module,
          message: `Contract has ${lines} lines, exceeding limit of ${policy.global.maxContractLines} lines`,
        }),
      );
    }
    const disableCount = source
      .split(/\r?\n/)
      .filter((line) => /(?:oxlint|eslint)-disable/.test(line)).length;
    if (disableCount > 0 && !isException(policy, "disable-count", file, cwd)) {
      violations.push(
        violation({
          cwd,
          rule: "disable-count",
          file,
          detail: String(disableCount),
          module,
          message: `File contains ${disableCount} lint disable directive(s)`,
        }),
      );
    }
    if (
      path.basename(file) === "contract.ts" &&
      countPublicMethods(source) > policy.global.maxPublicMethods
    ) {
      violations.push(
        violation({
          cwd,
          rule: "max-public-methods",
          file,
          detail: String(countPublicMethods(source)),
          module,
          message: `Contract public methods exceed limit of ${policy.global.maxPublicMethods}`,
        }),
      );
    }
    const importerLayer = layerForFile(file, module);
    const layerOrder = module.layerOrder ?? [];
    for (const { specifier, typeOnly } of declarations) {
      if (
        importerLayer === "domain" &&
        !typeOnly &&
        /^(node:|fs$|path$|http$|https$|net$|child_process$|timers$|electron$|electron\/)/.test(
          specifier,
        )
      ) {
        violations.push(
          violation({
            cwd,
            rule: "domain-io",
            file,
            detail: specifier,
            module,
            message: "domain layer cannot depend on IO, process, network, timers, or electron",
          }),
        );
      }
      const target = resolveImport(file, specifier, knownFiles, workspace);
      if (!target) continue;
      const targetModule = modulesByFile.get(target);
      if (targetModule?.id === module.id) {
        const targetLayer = layerForFile(target, module);
        if (
          importerLayer &&
          targetLayer &&
          layerOrder.includes(importerLayer) &&
          layerOrder.includes(targetLayer) &&
          layerOrder.indexOf(importerLayer) < layerOrder.indexOf(targetLayer)
        ) {
          violations.push(
            violation({
              cwd,
              rule: "layer-direction",
              file,
              detail: target,
              module,
              message: `Layer ${importerLayer} cannot depend on higher layer ${targetLayer}`,
            }),
          );
        }
      }
      // Fix reason: the first version triggered on module.id === "ui", but ui is an unmanaged module so the rule never ran; trigger by layer instead.
      if (
        (importerLayer === "ui" || module.id === "ui") &&
        /(?:^|\/)(repo|repos|repository|runtime|services?)(?:\/|$)/i.test(
          posix(path.relative(cwd, target)),
        )
      ) {
        violations.push(
          violation({
            cwd,
            rule: "ui-implementation-import",
            file,
            detail: target,
            module,
            message:
              "UI layer cannot directly depend on Repo, Runtime, or Service implementations; access through this module's contract/port",
          }),
        );
      }
      if (!targetModule || targetModule.id === module.id) continue;
      const declaredRequires = manifestRequiresByModule.get(module.id) ?? module.requires;
      if (!declaredRequires.includes(targetModule.id)) {
        violations.push(
          violation({
            cwd,
            rule: "module-dependency",
            file,
            detail: target,
            module,
            message: `Module ${module.id} has undeclared dependency on ${targetModule.id} (import "${specifier}")`,
          }),
        );
      }
      if (policy.global.forbidDeepImports && targetModule.publicEntrypoints.length > 0) {
        if (!publicEntrypointMatches(target, targetModule, cwd)) {
          violations.push(
            violation({
              cwd,
              rule: "deep-import",
              file,
              detail: target,
              module,
              message: `Cross-module access to ${posix(path.relative(cwd, target))} must use a public entrypoint (import "${specifier}")`,
            }),
          );
        }
      }
    }
    if (importerLayer === "domain" && /\b(fetch|setTimeout|setInterval)\s*\(/.test(source)) {
      violations.push(
        violation({
          cwd,
          rule: "domain-io",
          file,
          detail: "runtime-call",
          module,
          message: "domain layer cannot depend on IO, process, network, or timers",
        }),
      );
    }
  }

  if (policy.global.forbidCycles)
    violations.push(...cycleViolations(edges, policy, modulesByFile, cwd));
  if (addedFiles) violations.push(...unmanagedNewFileViolations(addedFiles, policy, cwd));

  const baseline = await readBaseline(cwd);
  const baselineFingerprints = new Set(baseline.violations.map((item) => item.fingerprint));
  const changed = changedFiles
    ? new Set(changedFiles.map((file) => path.resolve(cwd, file)))
    : null;
  if (changed) {
    const reverse = new Map(files.map((file) => [file, []]));
    for (const [from, targets] of edges)
      for (const target of targets) reverse.get(target)?.push(from);
    const queue = [...changed];
    while (queue.length > 0) {
      const current = queue.shift();
      for (const dependent of reverse.get(current) ?? []) {
        if (!changed.has(dependent)) {
          changed.add(dependent);
          queue.push(dependent);
        }
      }
    }
  }
  const scoped = changed
    ? violations.filter((item) => item.global || changed.has(path.resolve(cwd, item.file)))
    : violations;
  const baselineViolations = scoped.filter((item) => baselineFingerprints.has(item.fingerprint));
  const newViolations = scoped.filter((item) => !baselineFingerprints.has(item.fingerprint));
  return {
    policy,
    violations: scoped,
    baselineViolations,
    newViolations,
    baseline,
    changedClosure: changed,
  };
}

/**
 * `scope` is the changed closure for `--changed`. Fix reason: the first version overwrote the entire baseline with scoped results,
 * so `baseline:update -- --changed` dropped all entries outside the closure.
 */
export async function updateBaseline({ cwd = process.cwd(), violations, scope = null }) {
  const filename = path.join(cwd, ".architecture-baseline.json");
  const previous = scope ? (await readBaseline(cwd)).violations : [];
  const kept = scope
    ? previous.filter((item) => !item.global && !scope.has(path.resolve(cwd, item.file)))
    : [];
  const merged = new Map();
  for (const item of [...kept, ...violations]) merged.set(item.fingerprint, item);
  const entries = [...merged.values()].sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
  await fs.writeFile(filename, `${JSON.stringify({ version: 1, violations: entries }, null, 2)}\n`);
  return entries;
}

export { loadPolicy };
export { addedFilesFromGit, changedFilesFromGit, resolveDiffBase } from "./git-base.mjs";
export { generateContext } from "./context.mjs";
export { formatMarkdownReport, formatReport } from "./report.mjs";
