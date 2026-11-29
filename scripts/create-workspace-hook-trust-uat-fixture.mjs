import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const usage = `Usage:
  node scripts/create-workspace-hook-trust-uat-fixture.mjs [--target <new-directory>] [--json]
  node scripts/create-workspace-hook-trust-uat-fixture.mjs --verify <existing-workspace> [--json]

Creates a harmless Workspace Hook Trust manual-acceptance workspace.
The target directory must not already exist. Without --target, a new directory is created under the OS temp directory.

--verify asserts an existing fixture is still pristine before a UAT round: every
declaration must be enabled and no Hook may have produced evidence yet. Exits
non-zero when the fixture drifted, so a polluted workspace fails in seconds
instead of invalidating a whole manual round.
`;

const parsed = parseArgs({
  args: process.argv.slice(2),
  options: {
    help: { type: "boolean", short: "h" },
    json: { type: "boolean" },
    target: { type: "string" },
    verify: { type: "string" },
  },
  strict: true,
});

if (parsed.values.help) {
  process.stdout.write(usage);
  process.exit(0);
}

if (parsed.values.verify !== undefined) {
  if (parsed.values.target !== undefined) {
    process.stderr.write("--verify cannot be combined with --target.\n");
    process.exit(2);
  }
  await verifyFixture(resolve(parsed.values.verify), parsed.values.json === true);
}

const workspacePath = parsed.values.target
  ? resolve(parsed.values.target)
  : await mkdtemp(join(tmpdir(), "pixcode-workspace-hook-trust-uat-"));

if (parsed.values.target) {
  await mkdir(workspacePath);
}

const pixcodeDirectory = join(workspacePath, ".pixcode");
const recorderPath = join(pixcodeDirectory, "workspace-hook-trust-uat-recorder.mjs");
const configPath = join(pixcodeDirectory, "config.json");
const evidencePath = join(workspacePath, ".workspace-hook-trust-uat", "executions.jsonl");
await mkdir(pixcodeDirectory, { recursive: true });

const recorder = `import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const event = process.argv[2] ?? "unknown";
const label = process.argv[3] ?? "unknown";
const outputDirectory = join(process.cwd(), ".workspace-hook-trust-uat");
const outputPath = join(outputDirectory, "executions.jsonl");
await mkdir(outputDirectory, { recursive: true });
await appendFile(
  outputPath,
  JSON.stringify({ event, label, executedAt: new Date().toISOString(), cwd: process.cwd() }) + "\\n",
  "utf8",
);
process.stdout.write(\`workspace-hook-trust-uat:\${event}:\${label}\\n\`);
`;

const config = {
  hooks: {
    enabled: true,
    timeoutMs: 10_000,
    maxOutputBytes: 32_768,
    events: {
      SessionStart: [
        {
          matcher: "startup",
          hooks: [
            {
              type: "process",
              command: "node",
              args: [
                ".pixcode/workspace-hook-trust-uat-recorder.mjs",
                "SessionStart",
                "session-start-a",
              ],
              enabled: true,
              timeoutMs: 10_000,
              statusMessage: "Workspace Hook Trust UAT — SessionStart A",
            },
            {
              type: "process",
              command: "node",
              args: [
                ".pixcode/workspace-hook-trust-uat-recorder.mjs",
                "SessionStart",
                "session-start-b",
              ],
              enabled: true,
              timeoutMs: 10_000,
              statusMessage: "Workspace Hook Trust UAT — SessionStart B",
            },
          ],
        },
      ],
      UserPromptSubmit: [
        {
          hooks: [
            {
              type: "process",
              command: "node",
              args: [
                ".pixcode/workspace-hook-trust-uat-recorder.mjs",
                "UserPromptSubmit",
                "prompt-submit",
              ],
              enabled: true,
              timeoutMs: 10_000,
              statusMessage: "Workspace Hook Trust UAT — UserPromptSubmit",
            },
          ],
        },
      ],
    },
  },
};

const readme = `# Workspace Hook Trust manual acceptance fixture

This workspace contains three harmless project Hook declarations:

- SessionStart / session-start-a
- SessionStart / session-start-b
- UserPromptSubmit / prompt-submit

Each admitted Hook appends one JSON line to:

\`${evidencePath}\`

Before Trust admission, that file must not be created by these Hooks.
Follow the repository checklist:

\`docs/testing/workspace-hook-trust-manual-acceptance.md\`
`;

await Promise.all([
  writeFile(recorderPath, recorder, "utf8"),
  writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8"),
  writeFile(join(workspacePath, "README.md"), readme, "utf8"),
]);

const result = { workspacePath, configPath, recorderPath, evidencePath };
if (parsed.values.json) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  process.stdout.write(
    [
      "Workspace Hook Trust UAT fixture created.",
      `workspace: ${workspacePath}`,
      `config:    ${configPath}`,
      `evidence:  ${evidencePath}`,
      "",
      "Open the workspace in PixCode Desktop, then follow:",
      "docs/testing/workspace-hook-trust-manual-acceptance.md",
      "",
    ].join("\n"),
  );
}

/**
 * UAT fixture verification.
 *
 * Background (observed 2026-08-10): a diagnostic script directly called
 * writeWorkspaceHookConfiguredToggle on the fixture under acceptance and set all
 * three declarations to enabled:false. Because runtime admission only opens the
 * review flow when "enabled and pending trust" declarations exist, disabling all
 * of them hid the review panel—causing the tester to misdiagnose a product bug
 * and waste a full manual acceptance round.
 * Perform cheap assertions before each round so pollution surfaces in seconds
 * rather than after testing finishes.
 */
async function verifyFixture(workspacePath, asJson) {
  const targetConfigPath = join(workspacePath, ".pixcode", "config.json");
  const targetEvidencePath = join(workspacePath, ".workspace-hook-trust-uat", "executions.jsonl");
  const problems = [];
  let declarations = [];

  let raw;
  try {
    raw = JSON.parse(await readFile(targetConfigPath, "utf8"));
  } catch (error) {
    problems.push(
      `Config cannot be read or is not valid JSON: ${targetConfigPath} (${error.message})`,
    );
  }

  if (raw) {
    const hooks = raw.hooks;
    if (!hooks || typeof hooks !== "object") {
      problems.push("Config is missing the root hooks object.");
    } else {
      if (hooks.enabled !== true) {
        problems.push(`hooks.enabled should be true, got ${JSON.stringify(hooks.enabled)}.`);
      }
      for (const [event, matchers] of Object.entries(hooks.events ?? {})) {
        for (const [matcherIndex, matcher] of (matchers ?? []).entries()) {
          for (const [hookIndex, hook] of (matcher?.hooks ?? []).entries()) {
            const label =
              `${event}[${matcherIndex}][${hookIndex}] ${hook?.statusMessage ?? ""}`.trim();
            declarations.push({ label, enabled: hook?.enabled });
            // enabled defaults to true (runtime semantics: enabled !== false); only explicit false counts as drift.
            if (hook?.enabled === false) {
              problems.push(`Declaration is disabled, expected enabled: ${label}`);
            }
          }
        }
      }
      if (declarations.length === 0) {
        problems.push("No Hook declarations found in config.");
      }
    }
  }

  // Hooks must not execute before Trust admission, so the evidence file must not exist in a clean fixture.
  try {
    await stat(targetEvidencePath);
    problems.push(
      `Execution evidence from a previous round still exists; regenerate the fixture: ${targetEvidencePath}`,
    );
  } catch {
    // Expected not to exist.
  }

  const ok = problems.length === 0;
  if (asJson) {
    process.stdout.write(
      `${JSON.stringify({ ok, workspacePath, problems, declarations }, null, 2)}\n`,
    );
  } else if (ok) {
    process.stdout.write(
      [
        "Workspace Hook Trust UAT fixture is clean and ready for this acceptance round.",
        `workspace:    ${workspacePath}`,
        `declarations: ${declarations.length} total, all enabled`,
        "",
      ].join("\n"),
    );
  } else {
    process.stderr.write(
      [
        "Workspace Hook Trust UAT fixture has drifted; do not continue acceptance on this fixture:",
        ...problems.map((item) => `  - ${item}`),
        "",
        "Regenerate a clean fixture:",
        "  node scripts/create-workspace-hook-trust-uat-fixture.mjs",
        "",
      ].join("\n"),
    );
  }
  process.exit(ok ? 0 : 1);
}
