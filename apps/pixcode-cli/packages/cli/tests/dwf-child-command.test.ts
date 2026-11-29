/**
 * Hide dispatching and execution of subcommand `__pixcode-dwf-child`.
 *
 * Bug root cause (docs/dynamic-workflow/launch.md "Single-executable builds"): SEA single-file binary does not interpret Node
 * CLI flag, harness The default `node --max-old-space-size=… <entry>` will give the flag to strict
 * parseArgs, the child process immediately reports an error and exits - every dwf run under SEA must fail. Xiufa and official plugin host
 * Identical: since re-exec this binary + is dispatched **before** parseArgs.
 *
 * 2026-09-09 After appending, the last bit of argv is the entry file path (payload no longer passes through the command line). Two things must be nailed:
 *   1. Distribution occurs before parseArgs - any form that enters parseArgs will report an error as an unknown parameter;
 *   2. The child process really starts running: subcommand `import()` entry file, inject real vm/readline/stdio and call its `start`,
 *      Write NDJSON back to stdout. The entry file is rendered by the same `renderChildEntry` in the harness, which is the same shape as in production.
 */
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PIXCODE_DWF_CHILD_COMMAND } from "@pixcode/contracts";
import { isDwfChildInvocation } from "../src/dwf-child-command.js";
import { run } from "../src/run.js";

import { createChildContext } from "./dwf-child-command-fixture.js";

test("recognises the dwf child subcommand only as argv[0]", () => {
  assert.equal(isDwfChildInvocation([PIXCODE_DWF_CHILD_COMMAND, "/tmp/run.mjs"]), true);
  assert.equal(isDwfChildInvocation([PIXCODE_DWF_CHILD_COMMAND]), true);
  assert.equal(isDwfChildInvocation([]), false);
  assert.equal(isDwfChildInvocation(["--help"]), false);
  // Appearing elsewhere does not count: otherwise mentioning the word in a normal prompt could change the behavior of the CLI.
  assert.equal(isDwfChildInvocation(["-p", PIXCODE_DWF_CHILD_COMMAND]), false);
});

test("fails with usage when the entry path argument is missing", async () => {
  const { ctx, stdout, stderr } = createChildContext([PIXCODE_DWF_CHILD_COMMAND]);

  const exitCode = await run(ctx);

  assert.equal(exitCode, 1);
  // stdout is the NDJSON channel of the parent process. If the wiring is wrong, only stderr is allowed.
  assert.equal(stdout(), "");
  assert.match(stderr(), new RegExp(`Usage: ${PIXCODE_DWF_CHILD_COMMAND}`));
});

test("fails on stderr when the entry file does not exist", async () => {
  const { ctx, stdout, stderr } = createChildContext([
    PIXCODE_DWF_CHILD_COMMAND,
    join(tmpdir(), "dwf-child-cmd-missing", "nope.mjs"),
  ]);

  const exitCode = await run(ctx);

  assert.equal(exitCode, 1);
  assert.equal(stdout(), "");
  assert.match(stderr(), /Workflow child failed: /);
});
