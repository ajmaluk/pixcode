import { describe, expect, it } from "vitest";
import {
  FILL_WORKFLOW_HOLE_TOOL_NAME,
  FillWorkflowHoleInputJsonSchema,
  FillWorkflowHoleInputSchema,
  FillWorkflowHoleOutputSchema,
  isFillWorkflowHoleOwnedRun,
} from "../src/tools/fill-workflow-hole.js";
import { CreateWorkflowOutputSchema } from "../src/tools/create-workflow.js";
import { GetWorkflowRunOutputSchema } from "../src/tools/get-workflow-run.js";

// docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool": The model surface is run_id + hole_id + exactly one
// Source (script/path); `hole` is the fact block that resolveInput backfills - runtime schema recognizes it, model-side JSON schema
// Don't list it (same gesture as AmendWorkflow's `predecessor`).
describe("FillWorkflowHoleInputSchema", () => {
  const BODY = 'const verdict = await agent("judge").ask<string>("judge it");\nreturn verdict;';

  it("names the tool and accepts the two model-facing shapes", () => {
    expect(FILL_WORKFLOW_HOLE_TOOL_NAME).toBe("FillWorkflowHole");
    const inline = { run_id: "dwfrun-1", hole_id: "hole#1", script: BODY };
    expect(FillWorkflowHoleInputSchema.parse(inline)).toEqual(inline);
    const file = {
      run_id: "dwfrun-1",
      hole_id: "hole#1",
      path: ".pixcode/workflow-drafts/a.verdict.dwf.ts",
    };
    expect(FillWorkflowHoleInputSchema.parse(file)).toEqual(file);
  });

  it("requires run_id and hole_id and rejects unknown keys", () => {
    expect(FillWorkflowHoleInputSchema.safeParse({ hole_id: "hole#1", script: BODY }).success).toBe(
      false,
    );
    expect(
      FillWorkflowHoleInputSchema.safeParse({ run_id: "dwfrun-1", script: BODY }).success,
    ).toBe(false);
    expect(
      FillWorkflowHoleInputSchema.safeParse({
        run_id: "dwfrun-1",
        hole_id: "hole#1",
        script: BODY,
        body: BODY,
      }).success,
    ).toBe(false);
    expect(
      FillWorkflowHoleInputSchema.safeParse({ run_id: "dwfrun-1", hole_id: "hole#1", script: "" })
        .success,
    ).toBe(false);
  });

  it("accepts the resolved hole block and rejects a malformed one", () => {
    const resolved = {
      run_id: "dwfrun-1",
      hole_id: "hole#1",
      script: BODY,
      hole: {
        name: "Decide groups",
        type: "Verdict",
        draft_path: "/repo/.pixcode/workflow-drafts/triage.dwf.ts",
        line: 12,
        owned_by_this_session: true,
      },
    };
    expect(FillWorkflowHoleInputSchema.parse(resolved)).toEqual(resolved);
    expect(
      FillWorkflowHoleInputSchema.safeParse({
        ...resolved,
        hole: { name: "Decide groups", type: "Verdict", owned_by_this_session: false },
      }).success,
    ).toBe(true);
    expect(
      FillWorkflowHoleInputSchema.safeParse({ ...resolved, hole: { name: "Decide groups" } }).success,
    ).toBe(false);
  });

  it("does not list the hole block in the model-facing JSON schema", () => {
    const json = FillWorkflowHoleInputJsonSchema as {
      properties?: Record<string, unknown>;
      required?: string[];
    };
    expect(Object.keys(json.properties ?? {}).sort()).toEqual([
      "hole_id",
      "path",
      "run_id",
      "script",
    ]);
    expect(json.required?.sort()).toEqual(["hole_id", "run_id"]);
  });

  it("shares CreateWorkflow's output schema so the display rides the fill row", () => {
    expect(FillWorkflowHoleOutputSchema).toBe(CreateWorkflowOutputSchema);
  });
});

// Confirmation-free owner rule (docs/dynamic-workflow/launch.md "Approval"): Lives the same as AmendWorkflow's predicate
// In the contract, the permission service and the handler read the same article.
describe("isFillWorkflowHoleOwnedRun", () => {
  it("is true only for a hole block that says owned_by_this_session", () => {
    expect(isFillWorkflowHoleOwnedRun({ name: "n", type: "T", owned_by_this_session: true })).toBe(
      true,
    );
    expect(isFillWorkflowHoleOwnedRun({ name: "n", type: "T", owned_by_this_session: false })).toBe(
      false,
    );
    expect(isFillWorkflowHoleOwnedRun({ name: "n", type: "T", owned_by_this_session: "yes" })).toBe(
      false,
    );
    expect(isFillWorkflowHoleOwnedRun(undefined)).toBe(false);
    expect(isFillWorkflowHoleOwnedRun(null)).toBe(false);
  });
});

// The `holes` of GetWorkflowRun are the same as those of pendingQuestions: zero absence, ≤32, strict field.
describe("GetWorkflowRunOutputSchema.holes", () => {
  const base = {
    runId: "dwfrun-1",
    label: "triage",
    labelSource: "name",
    status: "running",
    ownedByThisSession: true,
    createdAt: 1,
    updatedAt: 2,
    generatedAt: 3,
    summary: "Running.",
    usage: { spentTokens: 0, nodesObserved: 0, nodesRunning: 0, nodesCompleted: 0, nodesFailed: 0 },
    actors: [],
    logTail: [],
    subagents: [],
    health: { consecutiveFailures: 0, cachedSteps: 0, pendingQuestionsKnown: true },
  };

  it("accepts waiting and filled holes", () => {
    const holes = [
      {
        siteId: "hole#1",
        ordinal: 1,
        name: "Decide groups",
        type: "Verdict",
        state: "waiting",
        since: 10,
      },
      {
        siteId: "hole#2",
        ordinal: 1,
        name: "Wrap up",
        type: "string",
        state: "filled",
        filledAt: 20,
        filledBy: "sess_a",
      },
    ];
    expect(GetWorkflowRunOutputSchema.parse({ ...base, holes })).toMatchObject({ holes });
    expect(
      GetWorkflowRunOutputSchema.safeParse({ ...base, holes: [{ ...holes[0], state: "open" }] })
        .success,
    ).toBe(false);
  });
});

// Recursive blank space: The function body that is completed once can be blank again, and the site id is in the shape of `hole#1/hole#1` (can be deeper). The input parameter id only needs to be non-empty.
// There should be no regular rules that would reject `/` - the model should be able to copy the id in the notification back as is.
describe("FillWorkflowHoleInputSchema — nested hole ids", () => {
  it("accepts nested site ids verbatim", () => {
    for (const id of ["hole#1/hole#1", "hole#1/hole#1/hole#2", "hole#3/hole#1/hole#1/hole#1"]) {
      const input = { run_id: "dwfrun-1", hole_id: id, script: "return 1;" };
      expect(FillWorkflowHoleInputSchema.parse(input)).toEqual(input);
    }
  });
});

describe("CreateWorkflowOutputSchema.fill (complete the line to name yourself)", () => {
  const base = { diagnostics: [], ok: true, response: "joined" };
  it("Site id + name exceeds strict, draft path and line number are optional; unknown keys and empty names are rejected; absence is passed as usual", () => {
    expect(CreateWorkflowOutputSchema.safeParse(base).success).toBe(true);
    expect(
      CreateWorkflowOutputSchema.safeParse({
        ...base,
        fill: { siteId: "hole#1", name: "Decide groups" },
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowOutputSchema.safeParse({
        ...base,
        fill: {
          siteId: "hole#1/hole#1",
          name: "step 2",
          draftPath: "/w/.pixcode/workflow-drafts/a.dwf.ts",
          line: 61,
        },
      }).success,
    ).toBe(true);
    expect(
      CreateWorkflowOutputSchema.safeParse({ ...base, fill: { siteId: "hole#1", name: "" } })
        .success,
    ).toBe(false);
    expect(
      CreateWorkflowOutputSchema.safeParse({
        ...base,
        fill: { siteId: "hole#1", name: "x", type: "T" },
      }).success,
    ).toBe(false);
  });
});
