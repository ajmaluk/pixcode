import type { McpAppsContentBlock } from "./hostContract.js";

/** Concatenates text from content blocks into a single plain-text string; non-text blocks are skipped. */
export function concatMcpAppsTextContent(content: readonly McpAppsContentBlock[]): string {
  return content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("\n");
}
