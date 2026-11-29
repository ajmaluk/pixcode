import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import { expect, test } from "vitest";

const execFileAsync = promisify(execFile);
const AUDIT_SCRIPT = resolve(process.cwd(), "scripts/audit-conversation-session-case-coverage.mjs");

// When the admission audit fails, CI exits before WDIO and there is no E2E report; after_script dependency of MR incremental job
// --json-out writes the audit JSON to determine whether to mark Draft (docs/testing/conversation-session-automatic-e2e-ci.md).
// The text output must remain unchanged, and the audit results must still be directly visible in the job log.
test("--json-out writes the audit summary with its errors list and keeps the text output", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "pixcode-audit-json-out-"));
  const outPath = join(outDir, "nested", "audit.json");

  const { stdout } = await execFileAsync(
    process.execPath,
    [AUDIT_SCRIPT, "--check", "--json-out", outPath],
    { cwd: process.cwd(), maxBuffer: 32 * 1024 * 1024 },
  );

  expect(stdout).toContain("Conversation session case coverage audit");
  const summary = JSON.parse(await readFile(outPath, "utf-8"));
  expect(Array.isArray(summary.errors)).toBe(true);
  expect(summary.errors).toEqual([]);
  expect(summary.main).toBeTruthy();
}, 120_000);
