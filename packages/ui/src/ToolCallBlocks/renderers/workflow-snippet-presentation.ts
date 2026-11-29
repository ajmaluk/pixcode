import type { ToolCallEvalWorkflowSnippetDisplay } from "@pixcode/shared/pixcode-protocol-v4";

/** The handler's response is model-oriented, including repeated time consumption/logs; only known formats are unpacked, and unknown/truncated content is retained. */
export function snippetResponse(display: ToolCallEvalWorkflowSnippetDisplay): string | undefined {
  let text = display.response;
  const logs = display.logs.length
    ? `\n\nLogs:\n${display.logs.map((line) => `- ${line}`).join("\n")}`
    : undefined;
  if (
    logs &&
    (text.startsWith(`The snippet completed in ${display.durationMs}ms.\n`) ||
      text.startsWith("The snippet failed ("))
  ) {
    for (const suffix of [logs, `${logs}\n- … (logs truncated)`]) {
      if (text.endsWith(suffix)) {
        text = text.slice(0, -suffix.length);
        break;
      }
    }
  }
  if (display.ok) {
    const prefix = `The snippet completed in ${display.durationMs}ms.\n`;
    if (text.startsWith(prefix)) {
      text = text.slice(prefix.length);
      if (text === "It returned no value.") return undefined;
      if (text.startsWith("Return value:\n")) text = text.slice("Return value:\n".length);
    }
  } else if (
    display.diagnostics.length &&
    // Diagnostics are compiled into feedback cards. Here we spelled word for word `L:C` Let's compare,path The source line is `<document>:L:C`, not as good as,
    // The card draws the full text of the model (including the absolute path of the local machine) again. Recognize only the beginning and the end: The truncated content does not reach the last sentence, so it is still retained.
    text.startsWith("The snippet has errors:\n") &&
    text.endsWith(
      "\n\nNOTE: The snippet was NOT executed — fix the errors above and call the tool again.",
    )
  ) {
    return undefined;
  }
  return text.trim() ? text : undefined;
}

export function snippetValue(value: string): { code: string; language: string } {
  try {
    return { code: JSON.stringify(JSON.parse(value), null, 2), language: "json" };
  } catch {
    return { code: value, language: "text" };
  }
}
