import { markUnparsedToolInput, type Logger } from "@pixcode/contracts";

interface NormalizeModelToolInputOptions {
  logger?: Logger;
  source: "generateText" | "streamText";
  toolName?: string;
}

export function normalizeModelToolInput(
  input: unknown,
  options: NormalizeModelToolInputOptions,
): unknown {
  if (input === undefined) {
    return {};
  }
  if (input === null) {
    // The upstream will first parse the legal JSON literal "null" into native null;
    // This must use the same recovery semantics as string parse-null, and the original length cannot be faked.
    warnAndRecoverMalformedToolInput(new TypeError("Model tool input must not be null"), options, {
      inputType: "null",
    });
    return {};
  }
  if (typeof input !== "string") {
    return input;
  }
  // Containing only blanks is the same as an empty string, which means "no parameters are given" and will not be processed as a parsing failure (otherwise, the same type of input will report a missing parameter and a report that the JSON cannot be parsed).
  if (input.trim().length === 0) {
    return {};
  }

  let normalizedInput: unknown;
  try {
    normalizedInput = JSON.parse(stripByteOrderMark(input));
  } catch (error) {
    warnAndRecoverMalformedToolInput(
      error,
      options,
      { inputLength: input.length },
      "unparsed_marker",
    );
    // AI SDK has provided final tool-call; invalid_model_response is thrown here
    // Parameter errors will be escalated to failure of the entire model request.
    // Reason for repair: Originally reduced to ordinary {}, tools with required parameters reported "missing parameters", and tools without required parameters were directly executed with empty input.
    // Now the tagged {} is returned, and the executor returns an error that it cannot parse JSON and does not execute the tool; the tag does not enter the JSON,
    // Provider history and persistence are still {} (docs/model-tool-call-validation.md "Malformed tool input JSON").
    return markUnparsedToolInput(input);
  }
  if (normalizedInput === null) {
    // JSON null, although syntactically valid, cannot represent tool parameters. Degrade to an empty object and let the existing tool schema determine the subsequent results.
    warnAndRecoverMalformedToolInput(new TypeError("Model tool input must not be null"), options, {
      inputLength: input.length,
    });
    return {};
  }
  return normalizedInput;
}

/**
 * `recovery` distinguishes two types of recovery: `unparsed_marker` is a JSON parsing failure and returns a marked `{}` (the executor reports a parsing error);
 * `empty_object` is `null`, returning ordinary `{}` (using schema). Use this to distinguish when reading logs.
 */
function warnAndRecoverMalformedToolInput(
  error: unknown,
  options: NormalizeModelToolInputOptions,
  inputContext: { inputLength: number } | { inputType: "null" },
  recovery: "empty_object" | "unparsed_marker" = "empty_object",
): void {
  options.logger?.warn("Model tool input JSON normalization failed", {
    event: "model.tool_input.normalize_failed",
    ...inputContext,
    module: "adapters.model.tool-input-normalization",
    parseErrorType: parseErrorType(error),
    recovery,
    source: options.source,
    status: "failed",
    toolName: options.toolName,
  });
}

function stripByteOrderMark(input: string): string {
  return input.startsWith("\uFEFF") ? input.slice(1) : input;
}

function parseErrorType(error: unknown): string {
  return error instanceof Error && error.name ? error.name : typeof error;
}
