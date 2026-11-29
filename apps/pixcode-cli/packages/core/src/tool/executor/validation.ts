import {
  CoreErrorType,
  createCoreError,
  isCoreError,
  readUnparsedToolInput,
} from "@pixcode/contracts";
import {
  createInitialInputValidationModelContent,
  createUnparsedToolInputModelContent,
  formatToolInputValidationError,
  selectRuntimeFailureIssues,
} from "../input-validation-model-content.js";
import { validateJsonSchemaValue } from "../json-schema.js";
import type { ToolInputValidationIssue } from "../tool-input-validation-issues.js";
import type { ToolEntry } from "../types.js";

const INITIAL_INPUT_VALIDATION_MODEL_CONTENT_KEY = "initialInputValidationModelContent";
const HOOK_REWRITE_INVALID_NOTE =
  "The tool input from the model was valid; the hook's rewrite of it was not.";

export function validateOutput(output: unknown, entry: ToolEntry): void {
  const runtimeSchemaValidation = validateRuntimeSchema(output, entry.runtimeOutputSchema);
  if (runtimeSchemaValidation === true) return;
  if (Array.isArray(runtimeSchemaValidation)) {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      "Tool output failed runtimeOutputSchema validation",
      {
        context: {
          errors: runtimeSchemaValidation.slice(0, 20),
          toolName: entry.metadata.name,
        },
        recoverable: false,
      },
    );
  }

  const validation = validateJsonSchemaValue(output, entry.outputSchema);
  if (validation.valid) return;

  throw createCoreError(
    CoreErrorType.ToolExecutionFailed,
    "Tool output failed outputSchema validation",
    {
      context: {
        errors: validation.errors.slice(0, 20),
        toolName: entry.metadata.name,
      },
      recoverable: false,
    },
  );
}

function validateRuntimeSchema(output: unknown, schema: unknown): true | string[] | undefined {
  if (!isSafeParseSchema(schema)) return undefined;
  const parsed = schema.safeParse(output);
  if (parsed.success) return true;
  return parsed.error.issues.map((issue) => issue.message);
}

function isSafeParseSchema(schema: unknown): schema is {
  safeParse: (
    value: unknown,
  ) =>
    | { success: true; data: unknown }
    | { success: false; error: { issues: Array<{ message: string }> } };
} {
  return (
    typeof schema === "object" &&
    schema !== null &&
    "safeParse" in schema &&
    typeof (schema as { safeParse?: unknown }).safeParse === "function"
  );
}

export function validateInput(input: unknown, entry: ToolEntry): Error | undefined {
  const validation = validateJsonSchemaValue(input, entry.inputSchema);
  if (validation.valid) return undefined;

  return createInputValidationError(entry, validation.errors);
}

/**
 * The input parameter sent by the model is not legal JSON (mark left by the adapter, docs/model-tool-call-validation.md "Malformed tool input JSON")
 * An error is returned: The tool does not execute before schema verification, validateInput, hook and permissions. You must look at the original input object of the model:
 * After the runtime schema is parsed, a new object will be obtained, and the mark will be gone.
 */
export function createUnparsedToolInputError(
  toolName: string,
  modelInput: unknown,
): Error | undefined {
  const unparsed = readUnparsedToolInput(modelInput);
  if (!unparsed) return undefined;
  return createCoreError(
    CoreErrorType.ToolExecutionFailed,
    "Tool input could not be parsed as JSON",
    {
      context: {
        inputLength: unparsed.length,
        toolName,
        [INITIAL_INPUT_VALIDATION_MODEL_CONTENT_KEY]: createUnparsedToolInputModelContent(
          toolName,
          unparsed,
        ),
      },
      recoverable: true,
    },
  );
}

/**
 * The rewritten input of PreToolUse hook does not conform to the schema. The result is without <tool_use_error>, which is the same as hook rejection.
 * Reason for repair: It turns out that there is only `Tool input failed inputSchema validation`. The model thinks that its own input is wrong and will change the input and try again.
 * After the results of multiple hooks are merged, it is not known which one the rewriting comes from, so the source of the hook is not written.
 */
export function validateHookUpdatedInput(input: unknown, entry: ToolEntry): Error | undefined {
  const validation = validateJsonSchemaValue(input, entry.inputSchema);
  if (validation.valid) return undefined;
  const toolName = entry.metadata.name;
  return createCoreError(
    CoreErrorType.ToolExecutionFailed,
    `PreToolUse hook for ${toolName} returned updatedInput that failed schema validation: ${formatToolInputValidationError(
      toolName,
      validation.issues,
    )}\n${HOOK_REWRITE_INVALID_NOTE}`,
    {
      context: { errors: validation.errors.slice(0, 20), toolName },
      recoverable: true,
    },
  );
}

export function validateInitialModelToolInput(
  input: unknown,
  entry: ToolEntry,
  runtimeValidationIssues?: readonly ToolInputValidationIssue[],
  describeFailure?: () => string,
): Error | undefined {
  const validation = validateJsonSchemaValue(input, entry.inputSchema);
  // Reason for repair: JSON Schema cannot check URL/regex format, exclusiveMinimum, whitespace length removal and refine. It turns out that we only watch here
  // JSON Schema, these inputs pass through validateInput, hook and permissions (some pop up a confirmation window), and then the original is thrown when the handler
  // ZodError JSON. The runtime parser returns here when it reports readable issues. For rules, see docs/model-tool-call-validation.md.
  if (runtimeValidationIssues && runtimeValidationIssues.length > 0) {
    const issues = selectRuntimeFailureIssues(
      entry.inputSchema,
      runtimeValidationIssues,
      validation.valid ? [] : validation.issues,
    );
    return createInitialInputValidationError(
      entry,
      issues,
      issues.map((issue) => issue.message),
      describeFailure,
    );
  }
  if (validation.valid) return undefined;
  return createInitialInputValidationError(
    entry,
    validation.issues,
    validation.errors,
    describeFailure,
  );
}

// The first schema failure of the original parameters of the model requires specific problems to be passed back to the model; Hook or permission
// The modified input belongs to a different life cycle and this provider-visible content cannot be reused.
// describeFailure is the error correction description added by the caller, which is only generated when it fails and is placed in the package.
function createInitialInputValidationError(
  entry: ToolEntry,
  issues: readonly ToolInputValidationIssue[],
  errors: string[],
  describeFailure: (() => string) | undefined,
): Error {
  const modelContent = createInitialInputValidationModelContent(entry, issues, describeFailure?.());
  return createInputValidationError(entry, errors, modelContent);
}

export function getInitialInputValidationModelContent(error: Error): string | undefined {
  if (!isCoreError(error) || error.type !== CoreErrorType.ToolExecutionFailed) {
    return undefined;
  }
  const modelContent = error.context?.[INITIAL_INPUT_VALIDATION_MODEL_CONTENT_KEY];
  return typeof modelContent === "string" ? modelContent : undefined;
}

function createInputValidationError(
  entry: ToolEntry,
  errors: string[],
  modelContent?: string,
): Error {
  return createCoreError(
    CoreErrorType.ToolExecutionFailed,
    "Tool input failed inputSchema validation",
    {
      context: {
        errors: errors.slice(0, 20),
        toolName: entry.metadata.name,
        ...(modelContent === undefined
          ? {}
          : { [INITIAL_INPUT_VALIDATION_MODEL_CONTENT_KEY]: modelContent }),
      },
      recoverable: true,
    },
  );
}
