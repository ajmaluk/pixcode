// ============================================================
// Skill Tool Handler
// ============================================================

import {
  CoreErrorType,
  SkillInputJsonSchema,
  SkillInputSchema,
  SkillOutputJsonSchema,
  SkillOutputSchema,
  createCoreError,
  DYNAMIC_WORKFLOW_SKILL_NAME,
  SkillNotFoundError,
  type SkillContent,
  type SkillPort,
  type SkillRuntimeInput,
} from "@pixcode/contracts";
import { levenshteinDistance } from "../levenshtein.js";
import type {
  DynamicWorkflowToolSurfaceDeferral,
  ToolEntry,
  ToolExecutionContext,
  ToolHandler,
  ToolHandlerFailure,
  ToolInputValidationResult,
} from "../types.js";

/** The default byte limit for skill text; excess parts are truncated from the end by the adapter. */
export const MAX_SKILL_BYTES = 100_000;

/**
 * The byte limit of the `dynamic-workflows` skill (docs/dynamic-workflow/authoring.md "The skill").
 * 2026-09-30 Relaxation: This skill has been posted on 100 000 since 09-22. Every time a function is added, the existing guidance must be deleted first.
 * The criterion is the name in the request, which is the same as the skill gate (workflow-skill-gate.ts).
 */
export const WORKFLOW_SKILL_MAX_BYTES = 200_000;

/** Headroom for the result shell (`<skill_content>` tags, headers, Base directory lines); tool-level budget needs to accommodate it. */
export const SKILL_RESULT_WRAPPER_BYTES = 4_096;

/** `skill` is empty after removing the whitespace. */
const SKILL_INVALID_FORMAT_CODE = 1;
/** Still not found after rereading the directory. */
const SKILL_UNKNOWN_CODE = 2;
/** Recommended maximum edit distance for similar names. */
const SKILL_SUGGESTION_MAX_DISTANCE = 2;

/**
 * onDemand prompt before `<skill_content>` when loading `dynamic-workflows` skill before activation
 * (docs/dynamic-workflow/launch.md "On demand: activation").
 *
 * Reason for repair: The skill under onDemand is still in the list (the `skills:` preload of `/workflow` needs to read it), and the user only uses text to say
 * The model will load it when "use workflow to do
 * Not registered - the model is stuck, or the Agent is quietly switched, and the user does not know where to send `/workflow`.
 *
 * Why is it placed in the Skill result: This token is paid only for the call that actually loads this skill, and the tool statement of the workflow session is not mentioned.
 * System prompts and skill lists remain unchanged verbatim. The `/workflow` command path cannot read it: activation of the command occurs at expansion, earlier than `skills:`
 * preload, when the probe is already false. Text requests are still not activation triggers. They are only notified here and not activated.
 */
export const DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE =
  "Note: the workflow tools (CreateWorkflow and the others this skill names) were not enabled in this session at the moment this skill was loaded, so the instructions below cannot be followed yet. Do not try to call those tools, and do not stand in for a workflow with the Agent tool. Tell the user, in the user's language, to send a message that starts with `/workflow` to enable workflows in this session; the tools appear after that.";

/**
 * Prompts for child runtime versions (Agent subagent, workflow child sessions such as `/expert`). Reason for fix (review CR-01): subruntime
 * The tool surface is brought from the parent configuration when it is created. It does not have a `/workflow` entry. Users who issue commands in the parent session will not have the tool appear in this already.
 * In the started subsession. The above paragraph is a recovery step that cannot be fulfilled here, so it is only told that "workflow cannot be run here, and the restrictions
 * Report to the parent agent", which is reported to the user by the parent session with the command entry.
 */
export const DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE =
  "Note: the workflow tools (CreateWorkflow and the others this skill names) are not available in this child agent session and will not become available in it, so the instructions below cannot be followed here. Do not try to call those tools, and do not stand in for a workflow with the Agent tool. Report this limitation in your result to the parent agent: workflows can only be started from the main session, after the user sends a message there that starts with `/workflow`.";

/** Inactive form → prompt; `none` has no prompt. */
const DEFERRED_NOTICE_BY_DEFERRAL: Record<DynamicWorkflowToolSurfaceDeferral, string> = {
  none: "",
  session: DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE,
  subagent: DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE,
};

/** The tool-level result budget is static, so the maximum text limit is taken, plus the shell and the longer inactive prompt. */
const MAX_SKILL_RESULT_BYTES =
  WORKFLOW_SKILL_MAX_BYTES +
  SKILL_RESULT_WRAPPER_BYTES +
  Math.max(
    Buffer.byteLength(DYNAMIC_WORKFLOW_TOOLS_DEFERRED_NOTICE, "utf8"),
    Buffer.byteLength(DYNAMIC_WORKFLOW_TOOLS_DEFERRED_SUBAGENT_NOTICE, "utf8"),
  );

function skillMaxBytes(skill: string): number {
  return skill === DYNAMIC_WORKFLOW_SKILL_NAME ? WORKFLOW_SKILL_MAX_BYTES : MAX_SKILL_BYTES;
}

export const skillHandler: ToolHandler = async (input, context) => {
  const { skill } = SkillInputSchema.parse(input) as SkillRuntimeInput;
  const skillPort = context.skillPort;

  if (!skillPort) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "SkillPort is not configured for Skill tool",
      {
        context: {
          toolCallId: context.toolCallId,
          toolName: "Skill",
        },
        recoverable: false,
      },
    );
  }

  let loaded: SkillContent;
  try {
    loaded = await skillPort.loadSkill(
      {
        name: skill,
        workingDirectory: context.workingDirectory,
        maxBytes: skillMaxBytes(skill),
        trace: skillTrace(context),
      },
      { signal: context.abortSignal },
    );
  } catch (error) {
    // Reason for repair: The skill cannot be found. It turns out to be `Skill not found: X` without <tool_use_error>. It is an expected input error,
    // Return failures are now wrapped by the executor and given the closest name in the directory. It can only be determined after the port rereads the directory, so it is converted in the handler.
    if (!(error instanceof SkillNotFoundError)) throw error;
    return unknownSkillFailure(skill, skillPort, context);
  }

  context.recordSkillTelemetryMetadata?.({
    name: loaded.metadata.name,
    ...(loaded.metadata.qualifiedName ? { qualifiedName: loaded.metadata.qualifiedName } : {}),
    ...(loaded.metadata.pluginId ? { pluginId: loaded.metadata.pluginId } : {}),
    source: loaded.metadata.source,
  });

  // The criterion is the name in the request, which is the same as the byte limit and skill gate recognition; no prompt will be given when the probe is absent.
  const deferredNotice =
    skill === DYNAMIC_WORKFLOW_SKILL_NAME
      ? DEFERRED_NOTICE_BY_DEFERRAL[context.getDynamicWorkflowToolSurfaceDeferral?.() ?? "none"]
      : "";

  return [
    deferredNotice,
    `<skill_content name="${loaded.metadata.name}">`,
    `# Skill: ${loaded.metadata.name}`,
    "",
    expandSkillContextVariables(loaded.content, loaded.baseDirectory),
    "",
    `Base directory for this skill: ${loaded.baseDirectory}`,
    "Relative paths in this skill are relative to this base directory.",
    loaded.truncated ? "[Skill content truncated]" : "",
    "</skill_content>",
  ]
    .filter((line) => line.length > 0)
    .join("\n");
};

function skillTrace(context: ToolExecutionContext) {
  return {
    traceId: context.traceId,
    spanId: context.spanId,
    parentSpanId: context.parentSpanId,
    sessionId: context.sessionId,
    turnId: context.turnId,
  };
}

async function unknownSkillFailure(
  skill: string,
  skillPort: SkillPort,
  context: ToolExecutionContext,
): Promise<ToolHandlerFailure> {
  // The suggestion is just additional information: when reading the directory fails, it only reports that it cannot be found.
  const outcome = await skillPort
    .discoverSkills(
      { workingDirectory: context.workingDirectory, trace: skillTrace(context) },
      { signal: context.abortSignal },
    )
    .catch(() => undefined);
  // Candidates are sorted in directory order: display name first (plug-in skill is a qualified name), then short name; the one with the same distance is taken first.
  const candidates = (outcome?.skills ?? []).flatMap((metadata) =>
    metadata.qualifiedName && metadata.qualifiedName !== metadata.name
      ? [metadata.qualifiedName, metadata.name]
      : [metadata.name],
  );
  let suggestion: string | undefined;
  let bestDistance = SKILL_SUGGESTION_MAX_DISTANCE + 1;
  for (const candidate of candidates) {
    // There is an entry with the same name in the directory but the port is still not found (the file has just been deleted when reading the text, etc.): Do not prompt for the same name.
    if (candidate === skill) continue;
    if (Math.abs(candidate.length - skill.length) > SKILL_SUGGESTION_MAX_DISTANCE) continue;
    const distance = levenshteinDistance(skill, candidate);
    if (distance < bestDistance) {
      bestDistance = distance;
      suggestion = candidate;
    }
  }
  return {
    result: false,
    errorCode: SKILL_UNKNOWN_CODE,
    message: suggestion
      ? `Unknown skill: ${skill}. Did you mean ${suggestion}?`
      : `Unknown skill: ${skill}`,
  };
}

function validateSkillInput(input: unknown): ToolInputValidationResult {
  const skill = (input as { skill?: unknown } | undefined)?.skill;
  if (typeof skill === "string" && skill.trim() === "") {
    return {
      result: false,
      errorCode: SKILL_INVALID_FORMAT_CODE,
      message: `Invalid skill format: ${skill}`,
    };
  }
  return { result: true };
}

function expandSkillContextVariables(content: string, baseDirectory: string): string {
  // There is no explicit current skill directory until the Skill tool is loaded, so variable substitution qualification is done here.
  return content.replace(/\$\{(CLAUDE_SKILL_DIR|PIXCODE_SKILL_DIR)\}/gu, baseDirectory);
}

export const skillToolEntry: ToolEntry = {
  capability: "Load local skill instructions into the current session context",
  metadata: {
    name: "Skill",
    // The description only writes supported capabilities: excluding fork/backend skills and directory scope skill names.
    description: `Invoke a skill.

A skill is a packaged set of instructions the user or project has set up for a particular kind of task (deploy steps, a review checklist, a repo-specific workflow). Available skills appear in a system-reminder listing with one-line descriptions. When the task at hand is one a listed skill covers, call this tool first — the skill's instructions load into the turn for you to follow in place of your default approach. Users may also ask for one by name (\`/<name>\`, or "slash command"); that's a request to invoke it.

- \`skill\`: exact name from the listing, no leading slash. Plugin skills use \`plugin:skill\`.
- \`args\`: optional arguments to pass through.

Only names from the listing (or that the user typed explicitly) are valid. Built-in CLI commands (\`/help\`, \`/clear\`, …) aren't skills. If a \`<command-name>\` block is already present this turn, the skill is loaded — follow it directly rather than calling again.
`,
    readOnly: true,
    destructive: false,
    concurrentSafe: true,
    timeoutMs: 30000,
    maxOutputBytes: MAX_SKILL_RESULT_BYTES,
    sideEffectScope: "session",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: skillHandler,
  validateInput: validateSkillInput,
  inputSchema: SkillInputJsonSchema,
  outputSchema: SkillOutputJsonSchema,
  runtimeInputSchema: SkillInputSchema,
  runtimeOutputSchema: SkillOutputSchema,
  permission: {
    permission: "skill",
    reason: "Skill loads local instructions into session context",
    riskLevel: "low",
    sideEffectScope: "session",
    needsApproval: false,
    patternSources: ["toolName"],
    alwaysAllowPatternSources: ["toolName"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: MAX_SKILL_RESULT_BYTES,
    maxModelBytes: MAX_SKILL_RESULT_BYTES,
    strategy: "truncate",
    preview: {
      maxBytes: MAX_SKILL_RESULT_BYTES,
      direction: "head",
    },
  },
  timeout: {
    defaultMs: 30000,
    maxMs: 30000,
    allowCallOverride: false,
  },
  cancellation: {
    supported: true,
    cleanup: "none",
    userVisibleMessage: "Skill loading was cancelled before content was returned",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "summary",
    recordOutput: "summary",
  },
};
