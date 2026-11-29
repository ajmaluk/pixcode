import {
  BashOutputSchema,
  parseImageDataUrl,
  type BashOutput,
  type ModelMessageContent,
} from "@pixcode/contracts";
import {
  formatCompactPersistedOutputContent,
  truncateMiddleForModel,
} from "../result-persistence-format.js";
import { isBashProviderErrorStatus } from "./bash-semantics.js";

const ASSISTANT_BLOCKING_BUDGET_MS = 15_000;
// Synchronize the background command of the subagent: seal the notification when the subagent ends, and there will be no more notifications after the final reply.
const SYNC_SUBAGENT_NOTIFICATION =
  "If it exits while you are still working you will be notified, but it is terminated when you give your final response and no notification can follow that \u2014 so do not end your turn to wait for it; if you need its result, wait for it before giving your final response.";
// When the background command changes the directory: the session cwd is not written back when the background command ends.
const BACKGROUND_CWD_UNCHANGED =
  "directory changes made by the backgrounded command do not apply to subsequent commands.";
const READ_TOOL_NAME = "Read";

export function formatBashModelContent(output: unknown): ModelMessageContent {
  const parsed = BashOutputSchema.safeParse(output);
  if (!parsed.success) return stringifyFallback(output);

  const result = parsed.data;
  if (hasStructuredContent(result)) {
    return result.structuredContent as ModelMessageContent;
  }

  // Bash failures are returned as result objects; model-visible error results should remain as plain text.
  if (isBashOutputProviderError(result)) {
    return formatProviderErrorContent(result);
  }

  const imageContent = maybeImageContent(result);
  if (imageContent) return imageContent;

  return formatTextContentForModel(result);
}

/** formatBashModelContent is true when taking the failed branch: the text has been preserved by characters, with a certain upper limit. */
export function isBashModelContentBounded(output: unknown): boolean {
  const parsed = BashOutputSchema.safeParse(output);
  return (
    parsed.success && !hasStructuredContent(parsed.data) && isBashOutputProviderError(parsed.data)
  );
}

function hasStructuredContent(result: BashOutput): boolean {
  return Array.isArray(result.structuredContent) && result.structuredContent.length > 0;
}

export function formatPersistedBashModelContent(input: {
  content: string;
  output: unknown;
  persistedPath: string;
  originalBytes: number;
}): ModelMessageContent | undefined {
  if (!BashOutputSchema.safeParse(input.output).success) return undefined;
  // The serializer has written the complete Bash provider-visible content into the artifact;
  // You must only preview the content here. You cannot re-enter the normal formatter and then append the stderr/provider-error text completely back to the model context.
  return formatCompactPersistedOutputContent({
    content: input.content,
    originalBytes: input.originalBytes,
    persistedPath: input.persistedPath,
  });
}

// The output of the failed command will not be written to the disk: the first 30,000 bytes are collected inline, and the beginning and end of this section will be retained if it is too long; the part beyond 30,000 bytes will not be visible.
// Reason for repair: When the file exceeds 30,000 bytes and only starts with 2KB, the model cannot see the reason for the error.
// Hard timeouts also go here: the timeout line (stderr) is sorted before the output, and no interrupt mark is added.
// The output retains the leading blank lines (the blank lines may be part of the output), and only removes the trailing blanks; successful results still remove the leading blank lines.
function formatProviderErrorContent(result: BashOutput): string {
  const stdout = result.stdout.trimEnd();
  const stderr = result.stderr.trim();
  const parts = result.status === "timed_out" ? [stderr, stdout] : [stdout, stderr];
  return truncateMiddleForModel(
    [`Exit code ${result.exitCode}`, ...parts].filter(Boolean).join("\n").trim(),
  );
}

function formatTextContentForModel(result: BashOutput): string {
  return [
    formatStdoutContentForModel(result),
    formatStderrForModel(result),
    formatBackgroundInfoForModel(result),
    result.staleReadFileStateHint?.trim() ?? "",
    result.ghRateLimitHint?.trim() ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}

function formatStdoutContentForModel(result: BashOutput): string {
  let processedStdout = formatStdoutForModel(result.stdout);
  const persistedOutputPath =
    result.status === "backgrounded"
      ? undefined
      : (result.persistedOutputPath ?? result.rawOutputPath);
  if (persistedOutputPath) {
    processedStdout = formatCompactPersistedOutputContent({
      content: processedStdout,
      originalBytes: observedOutputBytes(result),
      persistedPath: persistedOutputPath,
    });
  }
  return processedStdout;
}

function stringifyFallback(output: unknown): string {
  if (typeof output === "string") return output;
  try {
    return JSON.stringify(output) ?? String(output);
  } catch {
    return String(output);
  }
}

function formatStdoutForModel(stdout: string): string {
  if (!stdout) return "";
  return stdout.replace(/^(\s*\n)+/, "").trimEnd();
}

function formatStderrForModel(result: BashOutput): string {
  let message = result.stderr.trim();
  if (result.interrupted) {
    if (message) message += "\n";
    message += "<error>Command was aborted before completion</error>";
  }
  return message;
}

export function isBashOutputProviderError(output: unknown): boolean {
  if (!isRecord(output)) return false;
  return isBashProviderErrorStatus(output);
}

function formatBackgroundInfoForModel(result: BashOutput): string {
  const info = formatBackgroundStartForModel(result);
  if (!info || !result.backgroundSessionCwd) return info;
  return `${info}\nSession cwd remains ${result.backgroundSessionCwd}; ${BACKGROUND_CWD_UNCHANGED}`;
}

function formatBackgroundStartForModel(result: BashOutput): string {
  if (!result.backgroundTaskId) return "";
  const outputText = formatBackgroundOutputPaths(result);
  if (result.assistantAutoBackgrounded) {
    return `Command exceeded the assistant-mode blocking budget (${ASSISTANT_BLOCKING_BUDGET_MS / 1000}s) and was moved to the background with ID: ${result.backgroundTaskId}. It is still running \u2014 you will be notified when it completes.${outputText} In assistant mode, delegate long-running work to a subagent or use run_in_background to keep this conversation responsive.`;
  }
  if (result.backgroundedByUser) {
    return `Command was manually backgrounded by user with ID: ${result.backgroundTaskId}.${stripTrailingPeriod(outputText)}`;
  }
  const readHint = outputText
    ? ` To check interim output, use ${READ_TOOL_NAME} on that file path.`
    : "";
  const notification = result.backgroundInSyncSubagent
    ? SYNC_SUBAGENT_NOTIFICATION
    : "You will be notified when it completes.";
  if (result.timedOutAfterMs !== undefined) {
    const timeoutSeconds = Math.max(1, Math.round(result.timedOutAfterMs / 1000));
    return `Command did not complete within its ${timeoutSeconds}s timeout and was moved to the background (ID: ${result.backgroundTaskId}).${outputText} ${notification}${readHint}`;
  }
  return `Command running in background with ID: ${result.backgroundTaskId}.${outputText} ${notification}${readHint}`;
}

function formatBackgroundOutputPaths(result: BashOutput): string {
  // Bash's stdout/stderr has been written directly to a single output file, continue to append stdout/stderr legacy path
  // Will cause the model to see dual path information that is inconsistent with a single output file.
  const outputPath =
    result.rawOutputPath ??
    result.persistedOutputPath ??
    result.stdoutPersistedOutputPath ??
    result.stderrPersistedOutputPath;
  return outputPath ? ` Output is being written to: ${outputPath}.` : "";
}

function stripTrailingPeriod(value: string): string {
  return value.endsWith(".") ? value.slice(0, -1) : value;
}

function observedOutputBytes(result: BashOutput): number {
  if (typeof result.persistedOutputSize === "number") return result.persistedOutputSize;
  if (
    typeof result.stdoutPersistedOutputSize === "number" ||
    typeof result.stderrPersistedOutputSize === "number"
  ) {
    return (result.stdoutPersistedOutputSize ?? 0) + (result.stderrPersistedOutputSize ?? 0);
  }
  return (
    (result.stdoutBytes ?? Buffer.byteLength(result.stdout, "utf8")) +
    (result.stderrBytes ?? Buffer.byteLength(result.stderr, "utf8"))
  );
}

function maybeImageContent(result: BashOutput): ModelMessageContent | undefined {
  if (!result.isImage) return undefined;
  const parsed = parseImageDataUrl(result.stdout, { allowWhitespace: true });
  if (!parsed) return undefined;
  return [
    {
      type: "image",
      mediaType: parsed.mediaType,
      dataUrl: parsed.dataUrl,
    },
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
