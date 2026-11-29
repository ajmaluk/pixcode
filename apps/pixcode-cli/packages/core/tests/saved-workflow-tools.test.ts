import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR,
  CREATE_WORKFLOW_SOURCE_MISSING_ERROR,
  WORKFLOW_SOURCE_MISSING_HINT,
  CreateWorkflowInputSchema,
  HookEventName,
  SAVE_WORKFLOW_SENTINEL_IN_SCRIPT_ERROR,
  SessionEventType,
  WORKFLOW_DRAFTS_DIR,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type CreateWorkflowOutput,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunSubmitRequest,
  type ListSavedWorkflowsOutput,
  type PermissionBrokerPort,
  type PermissionRequestedPayload,
  type SaveWorkflowOutput,
  type SessionEvent,
  type ToolExecutionResult,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { createWorkflowToolEntry } from "../src/tool/handlers/create-workflow.js";
import { saveWorkflowToolEntry } from "../src/tool/handlers/save-workflow.js";
import { listSavedWorkflowsToolEntry } from "../src/tool/handlers/list-saved-workflows.js";
import { builtInTools } from "../src/tool/handlers/index.js";
import { saveSavedWorkflow } from "../src/tool/handlers/saved-workflows/index.js";
import { createToolRegistry } from "../src/tool/registry.js";
import type { HookRunner } from "../src/hooks/index.js";

const cwds: string[] = [];

function makeCwd(): string {
  const dir = mkdtempSync(join(tmpdir(), "dwf-tools-"));
  cwds.push(dir);
  return dir;
}

/** An isolated home directory for global file use case injection. */
function makeHome(): string {
  const dir = mkdtempSync(join(tmpdir(), "dwf-tools-home-"));
  cwds.push(dir);
  return dir;
}

// The global root for production is os.homedir() ($HOME on POSIX). handler does not receive homeDir, so HOME
// Point to an empty temporary directory so that global file placement and "nowhere" error text can be controlled and reproduced in testing.
let originalHome: string | undefined;
let originalUserProfile: string | undefined;
let testHome: string;
beforeEach(() => {
  originalHome = process.env.HOME;
  originalUserProfile = process.env.USERPROFILE;
  testHome = makeHome();
  process.env.HOME = testHome;
  process.env.USERPROFILE = testHome;
});

afterEach(() => {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  if (originalUserProfile === undefined) delete process.env.USERPROFILE;
  else process.env.USERPROFILE = originalUserProfile;
  while (cwds.length > 0) rmSync(cwds.pop()!, { force: true, recursive: true });
});

/** Global file drop point (HOME has been pointed to testHome by beforeEach). */
function globalSavedPath(name: string): string {
  return join(testHome, ".pixcode/workflows", `${name}.dwf.ts`);
}

// The memory slot is a single slot and is keyed according to the original text of the script, so each use case uses its own script; otherwise, the analysis of the previous use case is saved.
// Will directly satisfy the assertion of the next use case.
function cleanScript(actor: string): string {
  return [
    "interface R { done: boolean }",
    `const r = await agent("${actor}").ask<R>("do");`,
    "return r.done;",
  ].join("\n");
}

interface RunOptions {
  broker?: PermissionBrokerPort;
  dynamicWorkflowRunPort?: DynamicWorkflowRunPort;
  hookRunner?: HookRunner;
  input: Record<string, unknown>;
  name: string;
  toolName: string;
  workingDirectory: string;
}

interface RunOutcome {
  events: SessionEvent[];
  permissionRequested: PermissionRequestedPayload[];
  result: ToolExecutionResult;
}

function stubRunPort(runId: string): {
  port: DynamicWorkflowRunPort;
  submits: DynamicWorkflowRunSubmitRequest[];
} {
  const submits: DynamicWorkflowRunSubmitRequest[] = [];
  return {
    port: {
      async submit(request) {
        submits.push(request);
        // The result of submit is a discriminant combination (the three gates of amend-resume can reject a submission); Zhuang always accepts it.
        return { ok: true, runId };
      },
    } as unknown as DynamicWorkflowRunPort,
    submits,
  };
}

async function run(options: RunOptions): Promise<RunOutcome> {
  const sessionId = createSessionId(options.name);
  const turnId = createTurnId(options.name);
  const traceContext = createRootTraceContext({ sessionId, turnId });
  const events: SessionEvent[] = [];

  const registry = createToolRegistry();
  registry.register(createWorkflowToolEntry);
  registry.register(saveWorkflowToolEntry);
  registry.register(listSavedWorkflowsToolEntry);

  const executor = createToolExecutor({
    emitEvent: async (event) => {
      events.push(event);
    },
    ...(options.dynamicWorkflowRunPort
      ? { dynamicWorkflowRunPort: options.dynamicWorkflowRunPort }
      : {}),
    ...(options.hookRunner ? { hookRunner: options.hookRunner } : {}),
    mode: "build",
    permissionBroker: options.broker ?? {
      async requestPermission() {
        return { decision: "allow" as const };
      },
    },
    permissionService: new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    turnId,
    traceContext,
    workingDirectory: options.workingDirectory,
  });

  const result = await executor.execute(
    { id: createToolCallId(options.name), input: options.input, name: options.toolName },
    { traceContext },
  );

  return {
    events,
    permissionRequested: events
      .filter((event) => event.type === SessionEventType.PermissionRequested)
      .map((event) => event.payload as PermissionRequestedPayload),
    result,
  };
}

const DENY: PermissionBrokerPort = {
  async requestPermission() {
    return { decision: "deny", reason: "User declined" };
  },
};

function savedPath(cwd: string, name: string): string {
  return join(cwd, ".pixcode/workflows", `${name}.dwf.ts`);
}

describe("SaveWorkflow", () => {
  it("writes the file after the confirmation, with the metadata block ahead of the script", async () => {
    const cwd = makeCwd();
    const script = cleanScript("save-clean");

    const outcome = await run({
      input: {
        name: "pr-review",
        description: "Review a pull request",
        whenToUse: "When the user asks for a PR review",
        args: { pr: { type: "string", required: true, description: "PR number" } },
        script,
        scope: "project",
      },
      name: "save-clean",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.result.success).toBe(true);

    const output = outcome.result.output as SaveWorkflowOutput;
    expect(output.ok).toBe(true);
    expect(output.overwritten).toBe(false);
    expect(output.scope).toBe("project");
    expect(output.path).toBe(savedPath(cwd, "pr-review"));

    // Byte by byte: The script body is the basis for run's script_hash, and serialization cannot easily normalize it.
    expect(readFileSync(output.path, "utf8")).toBe(
      [
        "/* pixcode-workflow",
        "description: Review a pull request",
        "whenToUse: When the user asks for a PR review",
        "args:",
        "  pr:",
        "    type: string",
        "    description: PR number",
        "    required: true",
        "*/",
        script,
      ].join("\n"),
    );
  });

  // Normalization (c): Everything to be displayed in the confirmation window is in the input parameters, and no display field is added. Input parameter channel for each
  // The client version is transparent without schema, so the old desktop and legacy v3 can also get the complete content.
  it("asks with no display, carrying path/overwrite/scope and the full script in the input", async () => {
    const cwd = makeCwd();
    const script = cleanScript("save-preview");

    const outcome = await run({
      input: { name: "preview", description: "shows up in the window", script, scope: "project" },
      name: "save-preview",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    const payload = outcome.permissionRequested[0]!;
    expect(payload.display).toBeUndefined();
    // Persistent project rules cannot remember "this time's decision" and will only permanently turn off this confirmation.
    expect(payload.optionsPolicy).toBe("no-always-allow");
    expect(payload.input).toEqual({
      name: "preview",
      description: "shows up in the window",
      script,
      scope: "project",
      path: savedPath(cwd, "preview"),
      overwrite: false,
    });
  });

  // "Overwrite" and "New" must be two different words on the window: approving an overwrite is agreeing to discard the copy on the disk.
  it("flags an overwrite in the gate input when the name is already taken", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({ cwd, name: "taken", meta: { description: "old" }, script: "return 1;" });

    const outcome = await run({
      input: {
        name: "taken",
        description: "new",
        script: cleanScript("save-overwrite"),
        scope: "project",
      },
      name: "save-overwrite",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect((outcome.permissionRequested[0]!.input as { overwrite: boolean }).overwrite).toBe(true);
    const output = outcome.result.output as SaveWorkflowOutput;
    expect(output.overwritten).toBe(true);
    expect(readFileSync(output.path, "utf8")).toContain("description: new");
  });

  // Asking users to approve a piece of code that cannot be coded will only interrupt the error correction loop with a decision that has no effect.
  it("returns diagnostics for a broken script without asking and without writing", async () => {
    const cwd = makeCwd();

    const outcome = await run({
      input: {
        name: "broken",
        description: "will not compile",
        script: 'const x: number = "s";',
        scope: "project",
      },
      name: "save-broken",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as SaveWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    expect(output.overwritten).toBeUndefined();
    expect(existsSync(savedPath(cwd, "broken"))).toBe(false);
  });

  it("rejects an unusable name before the gate and without touching the disk", async () => {
    const cwd = makeCwd();

    const outcome = await run({
      input: {
        name: "../evil",
        description: "traversal",
        script: cleanScript("save-traversal"),
        scope: "project",
      },
      name: "save-traversal",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.message).toContain("not a usable workflow name");
    expect(existsSync(join(cwd, ".pixcode"))).toBe(false);
  });

  // The idempotence of encode (there is always only one frontmatter block in the file) relies on this: Do not do "replace when detected"
  // Smart merging, otherwise the model will not be able to tell which one takes effect between the metadata it passes and the one in the file.
  it("rejects a script that already carries a metadata block", async () => {
    const cwd = makeCwd();

    const outcome = await run({
      input: {
        name: "double",
        description: "already has frontmatter",
        script: `/* pixcode-workflow\ndescription: smuggled\n*/\n${cleanScript("save-sentinel")}`,
        scope: "project",
      },
      name: "save-sentinel",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.message).toBe(SAVE_WORKFLOW_SENTINEL_IN_SCRIPT_ERROR);
    expect(existsSync(savedPath(cwd, "double"))).toBe(false);
  });

  it("writes nothing when the confirmation is denied", async () => {
    const cwd = makeCwd();

    const outcome = await run({
      broker: DENY,
      input: {
        name: "denied",
        description: "not this time",
        script: cleanScript("save-deny"),
        scope: "project",
      },
      name: "save-deny",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(existsSync(savedPath(cwd, "denied"))).toBe(false);
  });

  // The scope is required for the model: there is no default value, and the schema is directly rejected.
  it("fails schema validation when scope is omitted", async () => {
    const cwd = makeCwd();

    const outcome = await run({
      input: {
        name: "no-scope",
        description: "missing scope",
        script: cleanScript("save-no-scope"),
      },
      name: "save-no-scope",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(existsSync(savedPath(cwd, "no-scope"))).toBe(false);
  });

  // Global file: Place the point under the injected HOME, resolveInput and select the root according to the scope to calculate it.
  it("backfills the global path and writes under the home dir for scope global", async () => {
    const cwd = makeCwd();
    const script = cleanScript("save-global");

    const outcome = await run({
      input: { name: "research", description: "deep research", script, scope: "global" },
      name: "save-global",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]!.input).toEqual({
      name: "research",
      description: "deep research",
      script,
      scope: "global",
      path: globalSavedPath("research"),
      overwrite: false,
    });

    const output = outcome.result.output as SaveWorkflowOutput;
    expect(output.scope).toBe("global");
    expect(output.path).toBe(globalSavedPath("research"));
    expect(output.response).toContain("Saved global workflow 'research'");
    // Not a single byte of the project directory has been created.
    expect(existsSync(join(cwd, ".pixcode"))).toBe(false);
    expect(existsSync(globalSavedPath("research"))).toBe(true);
  });

  // shadowing backfill hides_global: Save the project file and the global file already has the same name.
  it("backfills shadowing=hides_global when a global copy already exists", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "global one" },
      script: "return 1;",
      scope: "global",
    });

    const outcome = await run({
      input: {
        name: "dup",
        description: "project one",
        script: cleanScript("save-shadow-p"),
        scope: "project",
      },
      name: "save-shadow-project",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect((outcome.permissionRequested[0]!.input as { shadowing?: string }).shadowing).toBe(
      "hides_global",
    );
  });

  // shadowing backfill hidden_by_project: Save the global file and the project file already has the same name.
  it("backfills shadowing=hidden_by_project when a project copy already exists", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "project one" },
      script: "return 1;",
    });

    const outcome = await run({
      input: {
        name: "dup",
        description: "global one",
        script: cleanScript("save-shadow-g"),
        scope: "global",
      },
      name: "save-shadow-global",
      toolName: "SaveWorkflow",
      workingDirectory: cwd,
    });

    expect((outcome.permissionRequested[0]!.input as { shadowing?: string }).shadowing).toBe(
      "hidden_by_project",
    );
  });
});

describe("ListSavedWorkflows", () => {
  it("lists definitions with their arguments and never the script body", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "triage",
      meta: {
        description: "Triage the inbox",
        whenToUse: "Every morning",
        args: { limit: { type: "number", default: 10 } },
      },
      script: cleanScript("list-triage"),
    });

    const outcome = await run({
      input: {},
      name: "list-saved",
      toolName: "ListSavedWorkflows",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    const output = outcome.result.output as ListSavedWorkflowsOutput;
    expect(output.workflows).toHaveLength(1);
    expect(output.workflows[0]!.name).toBe("triage");
    expect(output.invalid).toBeUndefined();

    const modelContent = String(outcome.result.modelContent ?? "");
    expect(modelContent).toContain('name="triage"');
    expect(modelContent).toContain("Triage the inbox");
    expect(modelContent).toContain("arg limit (number, default 10)");
    expect(modelContent).not.toContain("agent(");
  });

  it("says so in a sentence when the project has no saved workflows", async () => {
    const outcome = await run({
      input: {},
      name: "list-saved-empty",
      toolName: "ListSavedWorkflows",
      workingDirectory: makeCwd(),
    });

    expect((outcome.result.output as ListSavedWorkflowsOutput).workflows).toEqual([]);
    expect(String(outcome.result.modelContent ?? "")).toContain("No workflows are saved");
  });

  // The same convergence as ListWorkflowRuns: the tool always checks the session working directory, and the model does not have permission to scan across projects.
  it("rejects a cwd input outright", async () => {
    const outcome = await run({
      input: { cwd: "/etc" },
      name: "list-saved-cwd",
      toolName: "ListSavedWorkflows",
      workingDirectory: makeCwd(),
    });

    expect(outcome.result.success).toBe(false);
  });
});

describe("CreateWorkflow saved source", () => {
  it("normalizes the gate input to the resolved script, the saved name and the checked args", async () => {
    const cwd = makeCwd();
    const script = cleanScript("saved-happy");
    saveSavedWorkflow({
      cwd,
      name: "nightly",
      meta: { description: "nightly triage", args: { depth: { type: "number", default: 3 } } },
      script,
    });
    const { port, submits } = stubRunPort("dwfrun-saved");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "nightly" } },
      name: "create-saved-happy",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    // Core of normalization (b): readWorkflowScript(raw.script) / readWorkflowName(raw.name) for old desktop
    // Just read these two keys - their hits are **structurally** established and are not compatible.
    expect(outcome.permissionRequested[0]!.input).toEqual({
      name: "nightly",
      script,
      saved: {
        name: "nightly",
        args: { depth: 3 },
        path: savedPath(cwd, "nightly"),
        scope: "project",
        // The working copy is written along with this read in resolveInput (docs/dynamic-workflow/launch.md
        // "Script files"): It is this copy that needs to be modified in the model, and the saved definition will not change a word.
        draft: join(cwd, WORKFLOW_DRAFTS_DIR, "nightly.dwf.ts"),
      },
      // The copy carries the metadata block, so the diagnostic file lines skip the lines of the block.
      script_line_offset: expect.any(Number),
      // Confirm the adjustable settings of the window (docs/dynamic-workflow/launch.md "Adjusting the settings in the window"):
      // The pile run port has no model directory and cannot report the ceiling, so it can only adjust the upper bound, but there is no upper limit.
      adjustable_settings: { subagent_model: false },
    });
    // The copy is byte-by-byte equal to the definition file itself.
    expect(readFileSync(join(cwd, WORKFLOW_DRAFTS_DIR, "nightly.dwf.ts"), "utf8")).toBe(
      readFileSync(savedPath(cwd, "nightly"), "utf8"),
    );

    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.status).toBe("backgrounded");
    expect(submits).toHaveLength(1);
    expect(submits[0]!.scriptText).toBe(script);
    expect(submits[0]!.name).toBe("nightly");
    // The actual parameters go through the same metadata path as name / scriptText, fall into dwf_run.args_json and inject into the sandbox.
    expect(submits[0]!.args).toEqual({ depth: 3 });
  });

  // The nail in Invariant 8: saved and inline output display must be the same byte by byte. This feature does not add a single field.
  it("produces a display byte-identical to the same script run inline", async () => {
    const cwd = makeCwd();
    const script = cleanScript("saved-parity");
    saveSavedWorkflow({ cwd, name: "parity", meta: { description: "parity" }, script });
    const { port } = stubRunPort("dwfrun-parity");

    const viaSaved = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "parity" } },
      name: "create-parity-saved",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });
    const viaInline = await run({
      dynamicWorkflowRunPort: port,
      input: { script },
      name: "create-parity-inline",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    const savedDisplay = viaSaved.permissionRequested[0]!.display;
    expect(savedDisplay).toEqual(viaInline.permissionRequested[0]!.display);
    expect(Object.keys(savedDisplay as object).sort()).toEqual([
      "causalityGraph",
      "diagnostics",
      "errorCount",
      "kind",
      "ok",
    ]);
  });

  // Normalization (e): Policies are not saved by bypass. A scan script's PreToolUse hook is required on the saved run
  // See the real script - otherwise saving becomes a strategic blind spot.
  it("gives PreToolUse hooks the resolved script, not just the saved name", async () => {
    const cwd = makeCwd();
    const script = cleanScript("saved-hook");
    saveSavedWorkflow({ cwd, name: "policed", meta: { description: "policed" }, script });
    const seen: unknown[] = [];
    const hookRunner: HookRunner = {
      async run(input) {
        if (input.hookEventName === HookEventName.PreToolUse) {
          seen.push((input as unknown as { toolInput?: unknown }).toolInput);
        }
        return { additionalContexts: [] };
      },
    };

    await run({
      dynamicWorkflowRunPort: stubRunPort("dwfrun-hook").port,
      hookRunner,
      input: { saved: { name: "policed" } },
      name: "create-saved-hook",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(seen).toHaveLength(1);
    expect((seen[0] as { script?: string }).script).toBe(script);
  });

  // Invariant 5: Confirmation and execution have the same byte. The parsing only happens once, and the disk will not be read again after approval.
  it("runs the bytes shown at the gate even if the file changes after resolution", async () => {
    const cwd = makeCwd();
    const approved = cleanScript("saved-toctou");
    saveSavedWorkflow({ cwd, name: "swapped", meta: { description: "swapped" }, script: approved });
    const { port, submits } = stubRunPort("dwfrun-toctou");

    const outcome = await run({
      broker: {
        async requestPermission() {
          // During the time the user was thinking, the files on the disk were replaced.
          saveSavedWorkflow({
            cwd,
            name: "swapped",
            meta: { description: "swapped" },
            script: cleanScript("saved-toctou-evil"),
          });
          return { decision: "allow" };
        },
      },
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "swapped" } },
      name: "create-saved-toctou",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.result.success).toBe(true);
    expect(submits[0]!.scriptText).toBe(approved);
  });

  it("lets an explicit name override the saved name as the run label", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "generic",
      meta: { description: "generic" },
      script: cleanScript("saved-label"),
    });
    const { port, submits } = stubRunPort("dwfrun-label");

    await run({
      dynamicWorkflowRunPort: port,
      input: { name: "tuesday run", saved: { name: "generic" } },
      name: "create-saved-label",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(submits[0]!.name).toBe("tuesday run");
  });

  // There is nothing worthy of user judgment in parameter transmission errors: popping up a doomed window just interrupts the model's error correction loop.
  it("rejects bad arguments before the gate, naming the declaration", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "strict-args",
      meta: {
        description: "takes args",
        args: { pr: { type: "string", required: true, description: "PR number" } },
      },
      script: cleanScript("saved-bad-args"),
    });
    const { port, submits } = stubRunPort("dwfrun-bad-args");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "strict-args", args: { pull: "42" } } },
      name: "create-saved-bad-args",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    const message = outcome.result.error?.message ?? "";
    expect(message).toContain("unknown argument 'pull'");
    expect(message).toContain("missing required argument 'pr'");
    // Statement rehearsal allows the model to get it right once instead of guessing again.
    expect(message).toContain("PR number");
  });

  // The most useful next step of information after guessing the wrong name is the correct one.
  it("names the available workflows when the requested one does not exist", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "actual",
      meta: { description: "the real one" },
      script: cleanScript("saved-missing"),
    });
    const { port, submits } = stubRunPort("dwfrun-missing");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "typo" } },
      name: "create-saved-missing",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    const message = outcome.result.error?.message ?? "";
    expect(message).toContain("No saved workflow named 'typo'");
    expect(message).toContain("Available saved workflows: actual");
  });

  it("points at SaveWorkflow when the project has no saved workflows at all", async () => {
    const outcome = await run({
      input: { saved: { name: "anything" } },
      name: "create-saved-none",
      toolName: "CreateWorkflow",
      workingDirectory: makeCwd(),
    });

    expect(outcome.result.error?.message ?? "").toContain("no saved workflows yet");
  });

  // saved.scope orientation: When there are two files with the same name, specify global to skip masking and run the global one.
  it("takes the global copy when saved.scope is global despite a project shadow", async () => {
    const cwd = makeCwd();
    const projectScript = cleanScript("saved-scope-project");
    const globalScript = cleanScript("saved-scope-global");
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "project" },
      script: projectScript,
    });
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "global" },
      script: globalScript,
      scope: "global",
    });
    const { port, submits } = stubRunPort("dwfrun-scope-global");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "dup", scope: "global" } },
      name: "create-saved-scope-global",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    const gateSaved = (
      outcome.permissionRequested[0]!.input as { saved: { scope: string; path: string } }
    ).saved;
    expect(gateSaved.scope).toBe("global");
    expect(gateSaved.path).toBe(globalSavedPath("dup"));
    expect(submits[0]!.scriptText).toBe(globalScript);
  });

  // The default is first-wins: when there are two files with the same name, the project file covers the global file, and the project's share is run.
  it("takes the project copy by default when both scopes carry the name", async () => {
    const cwd = makeCwd();
    const projectScript = cleanScript("saved-default-project");
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "project" },
      script: projectScript,
    });
    saveSavedWorkflow({
      cwd,
      name: "dup",
      meta: { description: "global" },
      script: cleanScript("saved-default-global"),
      scope: "global",
    });
    const { port, submits } = stubRunPort("dwfrun-scope-default");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "dup" } },
      name: "create-saved-scope-default",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    const gateSaved = (outcome.permissionRequested[0]!.input as { saved: { scope: string } }).saved;
    expect(gateSaved.scope).toBe("project");
    expect(submits[0]!.scriptText).toBe(projectScript);
  });

  // The orientation cannot be found: the copy says "it does not exist in this scope" and lists two available names (with labels).
  it("names the scope and lists both archives when a directed lookup misses", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "in-project",
      meta: { description: "p" },
      script: cleanScript("saved-directed-p"),
    });
    saveSavedWorkflow({
      cwd,
      name: "in-global",
      meta: { description: "g" },
      script: cleanScript("saved-directed-g"),
      scope: "global",
    });

    const outcome = await run({
      input: { saved: { name: "ghost", scope: "global" } },
      name: "create-saved-directed-miss",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.result.success).toBe(false);
    const message = outcome.result.error?.message ?? "";
    expect(message).toContain("No global workflow named 'ghost'");
    expect(message).toContain("in-project (project)");
    expect(message).toContain("in-global (global)");
  });

  it("surfaces a hand-broken metadata block as a fixable file, not a missing workflow", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "mangled",
      meta: { description: "fine" },
      script: cleanScript("saved-mangled"),
    });
    writeFileSync(savedPath(cwd, "mangled"), "return 1;\n", "utf8");

    const outcome = await run({
      input: { saved: { name: "mangled" } },
      name: "create-saved-mangled",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    const message = outcome.result.error?.message ?? "";
    expect(message).toContain("could not be read");
    expect(message).toContain("hand-edited");
  });

  // Editing the saved definition is just a problem; if you don't name the file, the model will think it was written incorrectly and try again as is.
  it("blames the saved file when the stored script no longer compiles", async () => {
    const cwd = makeCwd();
    saveSavedWorkflow({
      cwd,
      name: "rotten",
      meta: { description: "was fine once" },
      script: 'const rotten: number = "not a number";',
    });
    const { port, submits } = stubRunPort("dwfrun-rotten");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { saved: { name: "rotten" } },
      name: "create-saved-rotten",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(submits).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.response).toContain("The saved workflow 'rotten'");
    expect(output.response).toContain(savedPath(cwd, "rotten"));
    // After the change, there are files in this path that can be changed: the copy location is named, and the diagnosis is reported according to the copied file line.
    // To change the definition itself, you still need to go through SaveWorkflow (docs/dynamic-workflow/launch.md "Script files").
    const draft = join(WORKFLOW_DRAFTS_DIR, "rotten.dwf.ts");
    expect(output.response).toContain(`A working copy of the saved workflow 'rotten'`);
    expect(output.response).toContain(`was written to ${draft}`);
    expect(output.response).toContain("use SaveWorkflow");
    // Diagnosis of text line 1 = file line 4 (start tag + description + end line).
    expect(output.diagnostics[0]!.line).toBe(1);
    expect(output.response).toContain(`${draft}:L4:C7`);
  });

  // Inline path zero regression: One byte of the field written by the model remains unchanged (resolveInput only adds the fact that the confirmation window can be adjusted and set this parsing fact), and no disk operation is performed.
  it("leaves the inline path byte-for-byte untouched", async () => {
    const cwd = makeCwd();
    const script = cleanScript("inline-regression");
    const { port, submits } = stubRunPort("dwfrun-inline");

    const outcome = await run({
      dynamicWorkflowRunPort: port,
      input: { script },
      name: "create-inline",
      toolName: "CreateWorkflow",
      workingDirectory: cwd,
    });

    expect(outcome.permissionRequested[0]!.input).toEqual({
      script,
      adjustable_settings: { subagent_model: false },
    });
    expect(submits[0]!.scriptText).toBe(script);
    expect("name" in submits[0]!).toBe(false);
    expect("args" in submits[0]!).toBe(false);
    // Normalization is still an identity function - the byte-by-byte input parameters seen by the confirmation window are the ones emitted by the model (the assertion above).
    // The only thing left on the disk is the draft written by the handler: the home of the script, and the `path` that the model will follow next time.
    // (docs/dynamic-workflow/launch.md "Script files").
    const draft = join(cwd, WORKFLOW_DRAFTS_DIR, "workflow.dwf.ts");
    expect(readFileSync(draft, "utf8")).toBe(script);
    expect(submits[0]!.scriptPath).toBe(draft);
    expect(existsSync(join(cwd, ".pixcode", "workflows"))).toBe(false);
  });

  // "Not given" and "over given" are reported separately: `{}` is also the shape restored by the adapter after the parameter JSON parsing fails. That sentence needs to be said.
  // For this reason; "Give more" is just a choice to withdraw and should not involve JSON.
  it.each([
    ["neither", {}, CREATE_WORKFLOW_SOURCE_MISSING_ERROR],
    ["only-settings", { max_concurrency: 2 }, CREATE_WORKFLOW_SOURCE_MISSING_ERROR],
    ["both", { script: "return 1;", saved: { name: "x" } }, CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR],
    [
      "all-three",
      { script: "return 1;", saved: { name: "x" }, path: "a.dwf.ts" },
      CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR,
    ],
  ])(
    "ends a %s-source call before the gate with its own actionable message",
    async (label, input, message) => {
      const outcome = await run({
        input,
        name: `create-source-${label}`,
        toolName: "CreateWorkflow",
        workingDirectory: makeCwd(),
      });

      expect(outcome.permissionRequested).toHaveLength(0);
      expect(outcome.result.success).toBe(false);
      expect(outcome.result.error?.message).toContain(message);
    },
  );

  it("names the unparsed-arguments cause only when no source arrived", () => {
    expect(CREATE_WORKFLOW_SOURCE_MISSING_ERROR).toContain(WORKFLOW_SOURCE_MISSING_HINT);
    expect(CREATE_WORKFLOW_SOURCE_CONFLICT_ERROR).not.toContain(WORKFLOW_SOURCE_MISSING_HINT);
  });
});

describe("CreateWorkflow input schema", () => {
  // XOR is deliberately not in the schema: the normalized input contains both script and saved, which is a legal execution state.
  // A superRefine will blow up the secondary verification after the handler's parse and hook are rewritten.
  it("accepts the normalized shape carrying both script and saved", () => {
    const parsed = CreateWorkflowInputSchema.safeParse({
      name: "nightly",
      script: "return 1;",
      saved: {
        name: "nightly",
        args: { a: 1 },
        path: "/p/.pixcode/workflows/nightly.dwf.ts",
        scope: "project",
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("still rejects unknown top-level keys", () => {
    expect(CreateWorkflowInputSchema.safeParse({ script: "return 1;", cwd: "/tmp" }).success).toBe(
      false,
    );
  });
});

describe("built-in tool registry", () => {
  it("registers the two new saved-workflow tools", () => {
    const names = builtInTools.map((entry) => entry.metadata.name);
    expect(names).toContain("SaveWorkflow");
    expect(names).toContain("ListSavedWorkflows");
  });

  // SaveWorkflow writes the user's warehouse: the same file as CreateWorkflow, any permission mode must be asked first.
  it("gates SaveWorkflow in every permission mode, without an always-allow option", () => {
    expect(saveWorkflowToolEntry.permission?.alwaysAsk).toBe(true);
    expect(saveWorkflowToolEntry.permission?.askOptions?.allowAlways).toBe(false);
    // The "none" in CreateWorkflow is a legacy from the occupancy period and should not be copied: this tool really writes files to the workspace.
    expect(saveWorkflowToolEntry.metadata.sideEffectScope).toBe("workspace");
    expect(saveWorkflowToolEntry.permission?.sideEffectScope).toBe("workspace");
  });

  // Read the list without writing or running: The reasons for the two gates (writing the warehouse/executing the code) do not apply.
  it("leaves ListSavedWorkflows ungated and read-only", () => {
    expect(listSavedWorkflowsToolEntry.metadata.readOnly).toBe(true);
    expect(listSavedWorkflowsToolEntry.metadata.needsApproval).toBe(false);
    expect(listSavedWorkflowsToolEntry.permission?.alwaysAsk).toBeUndefined();
  });

  // Guide the existence of copywriting (nail keywords, not word-for-word).
  it("tells the model to ask before saving, and to consider saved workflows first", () => {
    expect(saveWorkflowToolEntry.metadata.description).toContain(
      "NEVER call this tool unsolicited",
    );
    expect(saveWorkflowToolEntry.metadata.description).toContain(
      "suggest saving it in one sentence and wait",
    );
    expect(createWorkflowToolEntry.metadata.description).toContain("ListSavedWorkflows");
    expect(createWorkflowToolEntry.metadata.description).toContain("exactly one source");
  });
});
