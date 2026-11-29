/**
 * run displays the bottom line of the tag (docs/dynamic-workflow/launch.md "`ListWorkflowRuns`").
 *
 * The object under test is a pure function, and it deliberately lives in its own module: the list surface and the detail surface must use the same chain
 * (Displaying different names in two places for the same run is the hardest kind of inconsistency to catch and most directly damages trust), while pure functions
 * It can be directly imported by this test if it is a separate module - the run service itself drags a whole AgentRuntime dependency chain.
 */

import { describe, expect, it } from "vitest";
import {
  DYNAMIC_WORKFLOW_RUN_LABEL_MAX_CHARS,
  resolveDynamicWorkflowRunLabel,
} from "../src/app/dynamic-workflow-run-label.js";

const RUN_ID = "dwfrun-0f2a";

describe("resolveDynamicWorkflowRunLabel", () => {
  it("name hits it and uses it, labelSource is name", () => {
    expect(
      resolveDynamicWorkflowRunLabel({
        runId: RUN_ID,
        name: "nightly triage",
        scriptText: "return 1;",
      }),
    ).toEqual({ label: "nightly triage", labelSource: "name" });
  });

  it("If name is absent, take the first non-blank line of the script, labelSource is script", () => {
    expect(
      resolveDynamicWorkflowRunLabel({
        runId: RUN_ID,
        scriptText: '\n\n   // triage the failing tests   \nconst a = agent("worker");',
      }),
    ).toEqual({ label: "// triage the failing tests", labelSource: "script" });
  });

  it("First line truncated at 80 characters", () => {
    const line = "x".repeat(200);
    const { label } = resolveDynamicWorkflowRunLabel({ runId: RUN_ID, scriptText: line });
    expect(label).toHaveLength(DYNAMIC_WORKFLOW_RUN_LABEL_MAX_CHARS);
    expect(label).toBe("x".repeat(DYNAMIC_WORKFLOW_RUN_LABEL_MAX_CHARS));
  });

  // Script text is an external input written by the model, and emoji can be included in the string literal. Prefer one less when truncation falls in the middle of a pair of agents
  // Code Elements - Orphaned surrogates are not legal text and can cause downstream JSON codecs to report errors at some runtimes
  // (Same processing as boundGraphText and port load bounding of create-workflow).
  it("Truncate without leaving orphan surrogates", () => {
    const line = `${"a".repeat(DYNAMIC_WORKFLOW_RUN_LABEL_MAX_CHARS - 1)}😀tail`;
    const { label } = resolveDynamicWorkflowRunLabel({ runId: RUN_ID, scriptText: line });
    expect(label).toBe("a".repeat(DYNAMIC_WORKFLOW_RUN_LABEL_MAX_CHARS - 1));
  });

  it("A blank name is regarded as unnamed and returns to the first line of the script.", () => {
    expect(
      resolveDynamicWorkflowRunLabel({ runId: RUN_ID, name: "   ", scriptText: "return 7;" }),
    ).toEqual({ label: "return 7;", labelSource: "script" });
  });

  // Theoretically it does not happen (submit must bring scriptText), but the reader must not give an empty tag because of this: bare runId at least
  // Locatable, and the empty string is a line of unclickable blank space in the list.
  it("When both name and script are absent, runId is returned, and labelSource is still script.", () => {
    expect(resolveDynamicWorkflowRunLabel({ runId: RUN_ID })).toEqual({
      label: RUN_ID,
      labelSource: "script",
    });
    expect(resolveDynamicWorkflowRunLabel({ runId: RUN_ID, scriptText: "  \n\t\n " })).toEqual({
      label: RUN_ID,
      labelSource: "script",
    });
  });
});
