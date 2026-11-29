/**
 * Spawn strategy selection for sandbox processes under SEA (docs/dynamic-workflow/launch.md "Single-executable builds").
 *
 * Bug root cause: harness default spawn `node --max-old-space-size=… <entry>`. SEA single file binary does not interpret
 * Node CLI flag, this token will fall into the strict parseArgs of CLI, and the child process will immediately report an error and exit - every one under SEA
 * dwf run will inevitably fail. Therefore, the hidden subcommand is passed as argsPrefix under SEA.
 *
 * Why this test deserves to exist: Both directions will cause silent production failures - argsPrefix is ​​missed under SEA, and run is completely destroyed;
 * It is not SEA that misrepresents argsPrefix. Ordinary node will use the subcommand name as the script path to load and cannot find the file. The same is true for run.
 * The default probe branch (called without parameters) must be undefined in the test process: this is "ordinary nodes are not allowed to have argsPrefix".
 */

import { describe, expect, it } from "vitest";
import { PIXCODE_DWF_CHILD_COMMAND } from "@pixcode/contracts";
import { dynamicWorkflowChildSpawn } from "../src/app/dynamic-workflow-run-launch.js";

describe("dynamicWorkflowChildSpawn", () => {
  it("Hidden subcommands are given under SEA as argsPrefix", () => {
    expect(dynamicWorkflowChildSpawn(true)).toEqual({ argsPrefix: [PIXCODE_DWF_CHILD_COMMAND] });
  });

  it("No statement at all under non-SEA (harness takes the default node <entry> shape)", () => {
    expect(dynamicWorkflowChildSpawn(false)).toBeUndefined();
  });

  it("The default probe is determined to be non-SEA in the ordinary node process.", () => {
    expect(dynamicWorkflowChildSpawn()).toBeUndefined();
  });
});
