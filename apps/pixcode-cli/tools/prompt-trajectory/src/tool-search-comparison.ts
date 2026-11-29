import type { JsonObject, OpenAiMessage } from "./types.js";

const REMOVED_REFERENCE_TEXTS = new Set([
  "[Tool references removed - tools no longer available]",
  "[Tool references removed - tool search not enabled]",
]);
const ANNOUNCEMENT_PREFIX = "<system-reminder>\n";
const ANNOUNCEMENT_SUFFIX = "\n</system-reminder>";
const TOOL_SEARCH_LOADED_TEXT = "Tool loaded.";
// Deletion announcements are segmented by reason (disconnection, unavailable in session, hidden in this cycle); offline tools identify old and new copywriting at the same time to avoid misjudgment of historical link disconnection after closing the search.
const ANNOUNCEMENT_HEADINGS = [
  /^The following deferred tools are (?:now )?available via (?:Local)?ToolSearch\./u,
  /^The following deferred tools are no longer available(?: in this session| \(their MCP server disconnected\))?\./u,
  /^\d+ deferred tools are no longer available(?: \(MCP server disconnected\))?:/u,
  /^\d+ deferred tools? (?:is|are) available again (?:in this session )?\((?:MCP server reconnected — )?(?:names )?announced earlier in this conversation\):/u,
];

/** Only offline comparison views are created; the final trace must continue to use the original request and not output this filtered content. */
export function toolSearchComparisonMessages(
  messages: readonly OpenAiMessage[],
): readonly OpenAiMessage[] {
  const searchCallIds = new Set<string>();
  for (const message of messages) {
    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;
    for (const block of message.content) {
      if (
        isObject(block) &&
        block.type === "tool_use" &&
        (block.name === "ToolSearch" || block.name === "LocalToolSearch") &&
        typeof block.id === "string"
      ) {
        searchCallIds.add(block.id);
      }
    }
  }
  let pendingLoaded = 0;
  return messages.flatMap((message) => {
    if (message.role !== "user" || !Array.isArray(message.content)) {
      pendingLoaded = 0;
      return [message];
    }
    const content = message.content
      .filter((block) => {
        if (isObject(block) && block.type === "tool_result") {
          if (
            typeof block.tool_use_id === "string" &&
            searchCallIds.has(block.tool_use_id) &&
            block.is_error !== true &&
            Array.isArray(block.content) &&
            block.content.some((item) => isObject(item) && item.type === "tool_reference")
          )
            pendingLoaded++;
          return true;
        }
        // The success prompt is derived from the entire batch of results; it is ignored only according to the effective search result count, and the text with the same name cannot be deleted globally.
        if (
          pendingLoaded > 0 &&
          isObject(block) &&
          block.type === "text" &&
          block.text === TOOL_SEARCH_LOADED_TEXT
        ) {
          pendingLoaded--;
          return false;
        }
        pendingLoaded = 0;
        return !isAnnouncement(block);
      })
      .map((block: unknown) => {
        if (
          !isObject(block) ||
          block.type !== "tool_result" ||
          typeof block.tool_use_id !== "string" ||
          !searchCallIds.has(block.tool_use_id) ||
          !Array.isArray(block.content)
        )
          return block;
        return {
          ...block,
          content: block.content.filter(
            (item: unknown) =>
              !isObject(item) ||
              (item.type !== "tool_reference" &&
                !(
                  item.type === "text" &&
                  typeof item.text === "string" &&
                  REMOVED_REFERENCE_TEXTS.has(item.text)
                )),
          ),
        };
      });
    // When the announcement occupies a user, closing/restoring will cause the number of messages to change; ordinary empty messages will still be retained and participate in comparison.
    return content.length === 0 && message.content.length > 0 ? [] : [{ ...message, content }];
  });
}

function isAnnouncement(block: unknown): boolean {
  if (!isObject(block) || block.type !== "text" || typeof block.text !== "string") return false;
  const value = block.text;
  return (
    value.startsWith(ANNOUNCEMENT_PREFIX) &&
    value.endsWith(ANNOUNCEMENT_SUFFIX) &&
    ANNOUNCEMENT_HEADINGS.some((heading) => heading.test(value.slice(ANNOUNCEMENT_PREFIX.length)))
  );
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
