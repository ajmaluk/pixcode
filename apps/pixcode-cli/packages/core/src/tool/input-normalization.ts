import type { Logger } from "@pixcode/contracts";
import type { ToolInputValidationIssue } from "./tool-input-validation-issues.js";
import type { ToolEntry } from "./types.js";

interface NormalizeToolExecutionInputOptions {
  entry: ToolEntry;
  input: unknown;
  logger?: Logger;
  source: "initial" | "hook" | "permission";
}

export interface PreparedInitialToolExecutionInput {
  input: unknown;
  runtimeValidationIssues?: readonly ToolInputValidationIssue[];
}

type SafeParseResult<T = unknown> =
  | { success: true; data: T }
  | { success: false; error?: unknown };

interface SafeParseSchema<T = unknown> {
  safeParse(value: unknown): SafeParseResult<T>;
}

// Note: some model adapters and hook/broker paths can surface tool
// inputs as JSON strings instead of objects. We normalize safely here so bad
// input degrades into a recoverable validation error rather than crashing the
// executor before it can return a structured tool failure.
export function normalizeToolExecutionInput(
  options: NormalizeToolExecutionInputOptions,
): unknown {
  return prepareToolExecutionInput(options).input;
}

export function prepareInitialToolExecutionInput(
  options: Omit<NormalizeToolExecutionInputOptions, "source">,
): PreparedInitialToolExecutionInput {
  return prepareToolExecutionInput({ ...options, source: "initial" });
}

function prepareToolExecutionInput(
  options: NormalizeToolExecutionInputOptions,
): PreparedInitialToolExecutionInput {
  const jsonNormalized = normalizeTopLevelJsonString(options.input, options);
  const runtimeSchema = asSafeParseSchema(options.entry.runtimeInputSchema);
  if (!runtimeSchema) {
    return { input: jsonNormalized };
  }

  const parsed = runtimeSchema.safeParse(jsonNormalized);
  if (!parsed.success) {
    // The runtime schema has completed default value, preprocess and constraint judgment; if it fails, only
    // Return raw input, and the subsequent JSON Schema will re-derive an incomplete and different order error.
    const runtimeValidationIssues = readRuntimeValidationIssues(parsed.error);
    return {
      input: jsonNormalized,
      ...(runtimeValidationIssues.length === 0 ? {} : { runtimeValidationIssues }),
    };
  }

  return { input: parsed.data };
}

function normalizeTopLevelJsonString(
  input: unknown,
  options: NormalizeToolExecutionInputOptions,
): unknown {
  if (typeof input !== "string") {
    return input;
  }

  try {
    return JSON.parse(input);
  } catch {
    options.logger?.warn("Tool execution input JSON normalization failed", {
      event: "tool.input.normalize_failed",
      inputLength: input.length,
      module: "core.tool.input-normalization",
      source: options.source,
      status: "failed",
      toolName: options.entry.metadata.name,
    });
    return input;
  }
}

function asSafeParseSchema(value: unknown): SafeParseSchema | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const safeParse = (value as { safeParse?: unknown }).safeParse;
  return typeof safeParse === "function" ? ({ safeParse } as SafeParseSchema) : undefined;
}

function readRuntimeValidationIssues(error: unknown): ToolInputValidationIssue[] {
  if (!error || typeof error !== "object") return [];
  const issues = (error as { issues?: unknown }).issues;
  if (!Array.isArray(issues)) return [];
  // Only keep readable issues (with path array, string code and message): For the first input verification, press "Readable issues" to return in advance and output as is
  // (docs/model-tool-call-validation.md), leaving the remaining issues will cause the model to receive `InputValidationError: []`.
  // The runtime schema of the built-in tools is zod 4, and its issue is the target structure.
  return issues.filter(isReadableIssue);
}

function isReadableIssue(issue: unknown): issue is ToolInputValidationIssue {
  if (typeof issue !== "object" || issue === null || Array.isArray(issue)) return false;
  const { code, message, path } = issue as { code?: unknown; message?: unknown; path?: unknown };
  return (
    typeof code === "string" &&
    typeof message === "string" &&
    Array.isArray(path) &&
    path.every((segment) => typeof segment === "string" || typeof segment === "number")
  );
}
