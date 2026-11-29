#!/usr/bin/env node
// After rules change, outdated wording often lingers in other docs (the same rule is restated in multiple places).
// Register deprecated phrases here so any occurrence in current source-of-truth docs fails. Historical plans and refactor records are left untouched.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCAN_ROOTS = ["docs", "apps/pixcode-cli/docs"];
const EXCLUDED_PREFIXES = ["docs/plans/", "docs/v4-refactor/"];

const STALE_PHRASES = [
  {
    pattern: /drain (exactly|at most) one guide|one guided drain|最多一条进入同一 turn/i,
    rule: 'Drain all waiting guides at once at the same boundary (turn-steering.md "Drain boundaries")',
  },
  {
    pattern: /triggerInputId/,
    rule: "Work segments are split by the guided user's triggerEntityId",
  },
  {
    pattern: /hook additional context 拼/i,
    rule: 'Tool hook text is a post-batch tool_hook_context attachment, not concatenated into tool result (hooks.md "Aggregation rules")',
  },
];

async function listMarkdownFiles(dir) {
  const entries = await readdir(join(REPO_ROOT, dir), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = `${dir}/${entry.name}`;
      if (EXCLUDED_PREFIXES.some((prefix) => `${path}/`.startsWith(prefix))) return [];
      if (entry.isDirectory()) return listMarkdownFiles(path);
      return entry.name.endsWith(".md") ? [path] : [];
    }),
  );
  return nested.flat();
}

const files = (await Promise.all(SCAN_ROOTS.map(listMarkdownFiles))).flat();
const findings = [];
for (const file of files) {
  const lines = (await readFile(join(REPO_ROOT, file), "utf8")).split("\n");
  lines.forEach((line, index) => {
    for (const { pattern, rule } of STALE_PHRASES) {
      if (pattern.test(line)) findings.push(`${file}:${index + 1}: ${line.trim()}\n  -> ${rule}`);
    }
  });
}

if (findings.length > 0) {
  console.error(`Stale doc phrases found (${findings.length}):\n${findings.join("\n")}`);
  process.exit(1);
}
console.log(`No stale doc phrases in ${files.length} files.`);
