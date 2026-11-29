/** The contract directly reuses the existing entry; the projection does not rewrite the canonical history, and the tool execution is still responsible for the executor. */
export {
  buildToolExposure,
  buildToolSearchAnnouncement,
  isDeferredTool,
  resolveToolSearchMode,
} from "./exposure.js";
export {
  collectDiscoveredTools,
  collectToolSearchHistory,
  compactDiscoveryMetadata,
  projectToolReferences,
} from "./history.js";
export { searchTools } from "./search.js";
export { toolSearchToolEntry } from "../handlers/tool-search.js";
export { deferredToolCallEntry } from "../handlers/deferred-tool-call.js";
export { ToolSearchInputSchema, TOOL_SEARCH_NAME, LOCAL_TOOL_SEARCH_NAME } from "@pixcode/contracts";
export { ToolSearchAnnouncementSchema, ToolSearchMcpDeltaSchema } from "@pixcode/contracts";
export type { ToolSearchExecutionContext, ToolSearchLiveView } from "@pixcode/contracts";
