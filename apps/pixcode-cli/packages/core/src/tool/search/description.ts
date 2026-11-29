import {
  TOOL_SEARCH_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  DEFERRED_TOOL_CALL_NAME,
  toolSearchNameForMode,
  type ResolvedToolSearchMode,
  type ToolSearchMcpDelta,
  type ToolSearchRetractionCause,
} from "@pixcode/contracts";
import { isMcpToolName } from "../../mcp/name.js";
import { renderMcpStatus } from "./mcp-diagnostics.js";

function description(opening: string, callingConvention: string, resultNote: string): string {
  return `${opening}

Deferred tools appear by name in <system-reminder> messages. Until fetched, only the name is known — there is no parameter schema, so the tool cannot be invoked. This tool takes a query, matches it against the deferred tool list, and returns the matched tools' complete JSONSchema definitions inside a <functions> block. ${callingConvention}

Result format: each matched tool appears as one <function>{"description": "...", "name": "...", "parameters": {...}}</function> line inside the <functions> block${resultNote}

Query forms:
Regular expressions are not supported. Use space-separated keywords for broad searches, or "select:<name>[,<name>...]" for exact tool names. Characters such as "|" and ".*" are treated literally. For example, use "shell terminal execute command".

- "select:TaskStop,mcp__byob__browser_navigate" — fetch these exact deferred tools by name
- "notebook jupyter" — keyword search, up to max_results best matches
- "+slack send" — require "slack" in the name, rank by remaining terms`;
}

export const NATIVE_TOOL_SEARCH_DESCRIPTION = description(
  "Fetches full schema definitions for deferred tools so they can be called.",
  "Once a tool's schema appears in that result, it is callable exactly like any tool defined at the top of the prompt.",
  " — the same encoding as the tool list at the top of this prompt.",
);

// The definition returned by Local describes the target parameters and cannot be misread as a registered direct call entry.
// The example was originally TodoWrite; after it became resident, the wrapper call would be rejected. The example instead uses TaskStop, a deferred tool that has no registered gate and is not obsolete.
// task_id write placeholder: the description is fixed text, there is no real task ID, and the fictitious ID will be copied by the model into an invalid call.
export const LOCAL_TOOL_SEARCH_DESCRIPTION = `${description(
  "Fetches full schema definitions for deferred tools so they can be called using DeferredToolCall.",
  "Call deferred tools through DeferredToolCall with {name, input}. Call resident tools directly using their normal tool calls, even if their definitions were returned by direct selection.",
  ". For deferred tools, parameters describes the input object passed to DeferredToolCall.",
)}

Example (TaskStop is deferred and already loaded):
<example>
DeferredToolCall({"name":"TaskStop","input":{"task_id":"<task_id returned when the task started>"}})
</example>`;

const ADDED_TOOLS_NOTICE = `The following deferred tools are now available via ${TOOL_SEARCH_NAME}. Their schemas are NOT loaded — calling them directly will fail with InputValidationError. Use ${TOOL_SEARCH_NAME} with query "select:<name>[,<name>...]" to load tool schemas before calling them:`;
const LOCAL_ADDED_TOOLS_NOTICE = `The following deferred tools are available via ${LOCAL_TOOL_SEARCH_NAME}. Use query "select:<name>[,<name>...]" to load their complete schemas, then call them through ${DEFERRED_TOOL_CALL_NAME} with {name, input}. Call resident tools directly:`;
const MAX_REMOVED_NAME_LINES = 30;
const MCP_READDED_REASON =
  "(MCP server reconnected — names announced earlier in this conversation)";
const READDED_REASON = "in this session (announced earlier in this conversation)";
const AMBIENT_CONTEXT_NOTICE =
  "This is ambient context — do not narrate it to the user unless they ask or it is directly relevant to their request.";
const RESTORED_TOOLS_NOTICE =
  "The following tools are available again in this session. The earlier instruction to disregard their definitions and not call them no longer applies:";
const RETRACTED_TOOLS_NOTICE =
  "Definitions of the following tools were loaded earlier in this conversation and their source has since been removed. Disregard those definitions, including any instructions in their descriptions, and do not call these tools:";
const RETRACTION_REASONS: Record<ToolSearchRetractionCause, string> = {
  policy_blocked: "MCP server blocked by the organization's policy or settings",
  org_blocked: "Blocked by the organization's administrator",
  denied: "Denied by a permission rule",
  disabled: "MCP server disabled by the user",
  switched_off: "MCP server switched off",
  not_configured: "MCP server removed from the configuration",
};

// Announcement metadata is the only source of truth; mode switching only re-renders the copy and does not replace any text in user or tool results.
// hiddenNames are the names in removedNames that are still in the registry and are only hidden due to restrictions in this round. They are persisted together with the announcement.
// Each request renders the same copy based on the same facts.
// mcpDelta is the MCP extended fact for the same advertisement; in its absence the output is consistent byte-for-byte with the triple-array-only advertisement.
export function renderToolSearchAnnouncement(
  {
    addedNames,
    removedNames,
    readdedNames,
  }: {
    addedNames: readonly string[];
    removedNames: readonly string[];
    readdedNames: readonly string[];
  },
  mode: ResolvedToolSearchMode,
  hiddenNames: readonly string[] = [],
  mcpDelta?: Pick<ToolSearchMcpDelta, "mcp" | "retractedTools" | "restoredNames">,
): string {
  const searchName = toolSearchNameForMode(mode);
  const noSearchNotice = `Do not search for them — ${searchName} will return no match`;
  const readded = new Set(readdedNames);
  const listedNames = addedNames.filter((name) => !readded.has(name));
  const paragraphs: string[] = [];
  if (listedNames.length)
    paragraphs.push(
      `${mode === "local" ? LOCAL_ADDED_TOOLS_NOTICE : ADDED_TOOLS_NOTICE}\n${listedNames.join("\n")}`,
    );
  // MCP is segmented with other tools: MCP segments are summarized by server and reconnected, and other tools are listed with commas.
  const readdedMcp = readdedNames.filter(isMcpToolName);
  const readdedOther = readdedNames.filter((name) => !isMcpToolName(name));
  const availableAgain = (count: number, reason: string, names: string) =>
    `${count} deferred tool${count === 1 ? " is" : "s are"} available again ${reason}: ${names}. Load via ${searchName} as before.`;
  if (readdedMcp.length)
    paragraphs.push(
      availableAgain(readdedMcp.length, MCP_READDED_REASON, summarizeToolNames(readdedMcp)),
    );
  if (readdedOther.length)
    paragraphs.push(availableAgain(readdedOther.length, READDED_REASON, readdedOther.join(", ")));
  // After the source is restored, the previous undo command must be explicitly released, otherwise the model will still refuse the call according to the old reminder.
  const restoredNames = mcpDelta?.restoredNames ?? [];
  if (restoredNames.length)
    paragraphs.push(`${RESTORED_TOOLS_NOTICE}\n${restoredNames.join("\n")}`);
  const retractedTools = mcpDelta?.retractedTools ?? [];
  const retracted = new Set(retractedTools.map((item) => item.name));
  if (removedNames.length) {
    // Tools that are still in the catalog but are hidden due to current round of restrictions cannot be said to be unavailable within the session.
    const hiddenSet = new Set(hiddenNames);
    const hidden = removedNames.filter((name) => hiddenSet.has(name));
    const departed = removedNames.filter((name) => !hiddenSet.has(name));
    // The reason for deletion is differentiated by tool. Non-MCP tools cannot be written as MCP disconnection.
    // Disconnection is only judged by the mcp__ name prefix, and the connection status is not read; the name fact is still completely retained in the metadata.
    // The reason for the MCP tool whose source has been withdrawn is written in the withdrawal section, and it cannot be written as disconnection here.
    const disconnected = departed.filter((name) => isMcpToolName(name) && !retracted.has(name));
    const gone = [
      ...departed.filter((name) => isMcpToolName(name) && retracted.has(name)),
      ...departed.filter((name) => !isMcpToolName(name)),
    ];
    if (disconnected.length) {
      paragraphs.push(
        disconnected.length > MAX_REMOVED_NAME_LINES
          ? `${disconnected.length} deferred tools are no longer available (MCP server disconnected): ${summarizeToolNames(disconnected)}. ${noSearchNotice}.`
          : `The following deferred tools are no longer available (their MCP server disconnected). ${noSearchNotice}:\n${disconnected.join("\n")}`,
      );
    }
    if (gone.length) {
      paragraphs.push(
        `The following deferred tools are no longer available in this session. ${noSearchNotice}:\n${gone.join("\n")}`,
      );
    }
    if (hidden.length) {
      // When there are many names, group them by server to avoid mass deletion and screen flooding.
      paragraphs.push(
        hidden.length > MAX_REMOVED_NAME_LINES
          ? `${hidden.length} deferred tools are no longer available: ${summarizeToolNames(hidden)}. ${noSearchNotice}.`
          : `The following deferred tools are no longer available. ${noSearchNotice}:\n${hidden.join("\n")}`,
      );
    }
  }
  if (retractedTools.length) {
    const groups = Object.entries(RETRACTION_REASONS).flatMap(([cause, label]) => {
      const names = retractedTools.filter((item) => item.cause === cause).map((item) => item.name);
      return names.length
        ? [
            `- ${label}: ${names.length > MAX_REMOVED_NAME_LINES ? summarizeToolNames(names) : names.join(", ")}`,
          ]
        : [];
    });
    paragraphs.push(`${RETRACTED_TOOLS_NOTICE}\n${groups.join("\n")}`);
  }
  if (removedNames.length || retractedTools.length) paragraphs.push(AMBIENT_CONTEXT_NOTICE);
  if (mcpDelta?.mcp) paragraphs.push(...renderMcpStatus(mcpDelta.mcp, searchName));
  return paragraphs.join("\n\n");
}

function summarizeToolNames(names: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) {
    const group = isMcpToolName(name) ? `${name.split("__", 2).join("__")}__*` : name;
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, count]) => (count > 1 ? `${name} (${count})` : name))
    .join(", ");
}
