import { isDeepStrictEqual } from "node:util";
import { compareMcpServerNames } from "./mcp-diagnostics.js";
import { LOCAL_TOOL_SEARCH_DESCRIPTION, renderToolSearchAnnouncement } from "./description.js";
import {
  TOOL_SEARCH_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  DEFERRED_TOOL_CALL_NAME,
  type ToolSearchMode,
  type ResolvedToolSearchMode,
  type Model,
  type ToolSearchMcpState,
  type ModelToolContract,
  type ToolSearchCandidate,
  type ToolSearchExecutionContext,
  type ToolSearchDelivery,
  type ToolSearchRetractionCause,
} from "@pixcode/contracts";
import type { ToolRegistry } from "../registry.js";
import type { ToolMetadata } from "../types.js";
import type { RuntimeAttachmentEntry, RuntimeMessageEntry } from "../../agent/message-history.js";
import {
  collectToolSearchHistory,
  collectToolSearchDelivery,
  toolReferenceKey,
  projectToolReferences,
} from "./history.js";

export function resolveToolSearchMode(
  model: Model,
  mode: ToolSearchMode = "off",
): ResolvedToolSearchMode {
  const capability = model.requestCapabilities?.toolSearch;
  if (mode === "off") return "off";
  if (mode === "native") {
    if (!capability?.protocolSupported)
      throw new Error("--toolsearch-mode native requires an Anthropic Messages provider.");
    return "native";
  }
  if (mode === "auto" && capability?.protocolSupported && capability.defaultEnabled)
    return "native";
  if (model.properties.supportsToolCall) return "local";
  if (mode === "local")
    throw new Error("--toolsearch-mode local requires a provider that supports tool calls.");
  return "off";
}

export function isDeferredTool(tool: ModelToolContract, metadata?: ToolMetadata): boolean {
  return (
    tool.name !== TOOL_SEARCH_NAME &&
    tool.name !== DEFERRED_TOOL_CALL_NAME &&
    !tool.providerNative &&
    metadata?.alwaysLoad !== true &&
    (metadata?.shouldDefer === true || metadata?.mcpPresentation !== undefined)
  );
}

/** In-memory state facts: sources/deniedTools are only used to calculate revocation reasons and do not write announcement metadata. */
type McpStatusFacts = ToolSearchMcpState & {
  sources?: Readonly<Record<string, string>>;
  deniedTools?: readonly string[];
};

interface ToolExposureInput {
  mcp?: McpStatusFacts;
  model: Model;
  mode?: ToolSearchMode;
  tools: readonly ModelToolContract[];
  registry?: Pick<ToolRegistry, "get">;
  entries: readonly RuntimeMessageEntry[];
}

function resolveToolSearchCatalog(
  input: ToolExposureInput,
  preCompactDiscoveredTools: ReadonlySet<string>,
  hasRetainedDefinitions = false,
) {
  const requestedMode = resolveToolSearchMode(input.model, input.mode);
  let hasConfiguredDeferred = false;
  const catalog: ToolSearchCandidate[] = input.tools
    .filter((tool) => requestedMode === "local" || tool.name !== DEFERRED_TOOL_CALL_NAME)
    .map((tool) => {
      const entry = input.registry?.get(tool.name);
      const metadata = entry?.metadata;
      const configuredDeferred = isDeferredTool(tool, metadata);
      hasConfiguredDeferred ||= configuredDeferred;
      return {
        name: tool.name,
        aliases: entry?.aliases,
        description: tool.description,
        searchHint: metadata?.searchHint,
        mcp: metadata?.mcpPresentation,
        deferred:
          configuredDeferred &&
          !(requestedMode === "local" && preCompactDiscoveredTools.has(tool.name)),
      };
    });
  const deferred = new Set(catalog.filter((tool) => tool.deferred).map((tool) => tool.name));
  const controlsAvailable =
    catalog.some((tool) => tool.name === TOOL_SEARCH_NAME) &&
    (requestedMode !== "local" || catalog.some((tool) => tool.name === DEFERRED_TOOL_CALL_NAME));
  // After all upgrades, the control portal still needs to be used to handle subsequent directory changes, and Local cannot be closed with the remaining deferred amount.
  const enabled =
    requestedMode !== "off" &&
    (hasConfiguredDeferred ||
      Boolean(input.mcp?.pending.length) ||
      (requestedMode === "native" && hasRetainedDefinitions)) &&
    controlsAvailable;
  const mode: ResolvedToolSearchMode = enabled ? requestedMode : "off";
  return {
    catalog,
    controlsAvailable,
    deferred,
    enabled,
    requestedMode,
    mode,
    reason: enabled
      ? mode
      : requestedMode === "off"
        ? "provider_disabled"
        : !controlsAvailable
          ? "tool_unavailable"
          : "no_deferred_tools",
  };
}

export function buildToolExposure(input: ToolExposureInput) {
  const { discovered, preCompactDiscoveredTools } = collectToolSearchHistory(input.entries);
  const history = collectToolSearchDelivery(input.entries);
  const { catalog, deferred, enabled, mode, reason, requestedMode } = resolveToolSearchCatalog(
    input,
    preCompactDiscoveredTools,
    history.retained.size > 0,
  );
  const native = resolveToolSearchMode(input.model, input.mode) === "native";
  const delivery: ToolSearchDelivery = { definitions: [], strippedReferences: [] };
  const stripped = new Set(history.stripped.keys());
  if (native) {
    discovered.clear();
    for (const name of preCompactDiscoveredTools) discovered.add(name);
    for (const reference of history.references) {
      const key = toolReferenceKey(reference.toolCallId, reference.toolName);
      if (stripped.has(key)) continue;
      const tool = input.tools.find((tool) => tool.name === reference.toolName);
      if (!tool && !history.retained.has(reference.toolName)) {
        stripped.add(key);
        delivery.strippedReferences.push(reference);
        continue;
      }
      discovered.add(reference.toolName);
    }
  }
  // MCP records without references are resident records; the Map maintains the order of the first record.
  const resident = [...history.definitions.values()].filter(
    ({ tool, mcp }) => mcp !== undefined && !history.retained.has(tool.name),
  );
  const residentByName = new Map(resident.map((record) => [record.tool.name, record.tool]));
  const tools: ModelToolContract[] = input.tools
    .filter((tool) => {
      if (tool.name === TOOL_SEARCH_NAME) return enabled;
      if (tool.name === DEFERRED_TOOL_CALL_NAME) return mode === "local";
      return (
        mode === "off" ||
        !deferred.has(tool.name) ||
        (mode === "native" && discovered.has(tool.name))
      );
    })
    .map((tool) => {
      const { deferLoading: _previous, ...contract } = tool;
      if (mode === "local" && tool.name === TOOL_SEARCH_NAME)
        return {
          ...contract,
          name: LOCAL_TOOL_SEARCH_NAME,
          description: LOCAL_TOOL_SEARCH_DESCRIPTION,
        };
      if (mode === "native" && deferred.has(tool.name))
        return { ...contract, ...history.retained.get(tool.name)?.tool, deferLoading: true };
      // Resident MCP definitions are frozen on first delivery. After the live definition is sent after the schema changes before repair, the sent tool bytes will change accordingly.
      const frozen = native ? residentByName.get(tool.name) : undefined;
      if (!frozen) return contract;
      const {
        description: _description,
        inputSchema: _inputSchema,
        strict: _strict,
        ...rest
      } = contract;
      return { ...rest, ...frozen };
    });
  if (native) {
    // The departing resident tool is placed back in recording order after the previous resident tool that is still in the request; if there is no previous resident tool, it is placed before the first MCP tool.
    // If you leave before repairing, it will disappear from the request, and the model cannot see the delivered definition; tools that are still in the registry and are only filtered in this round will not be returned.
    const isMcp = (name: string) =>
      history.definitions.get(name)?.mcp !== undefined ||
      input.registry?.get(name)?.metadata.mcpPresentation !== undefined;
    resident.forEach(({ tool }, index) => {
      if (tools.some((current) => current.name === tool.name) || input.registry?.get(tool.name))
        return;
      let at = -1;
      for (let previous = index - 1; previous >= 0 && at === -1; previous--)
        at = tools.findIndex((current) => current.name === resident[previous]!.tool.name);
      if (at === -1) {
        const first = tools.findIndex((current) => isMcp(current.name));
        at = (first === -1 ? tools.length : first) - 1;
      }
      tools.splice(at + 1, 0, { ...tool });
    });
  }
  if (mode === "native") {
    const insertionIndex = Math.max(tools.length - 1, 0);
    const departed: ModelToolContract[] = [];
    for (const { tool } of history.retained.values())
      if (!tools.some((current) => current.name === tool.name))
        departed.push({ ...tool, deferLoading: true });
    tools.splice(insertionIndex, 0, ...departed);
  }
  if (native) {
    const referenced = new Set(
      history.references
        .filter(
          (reference) => !stripped.has(toolReferenceKey(reference.toolCallId, reference.toolName)),
        )
        .map((reference) => reference.toolName),
    );
    for (const tool of tools) {
      const previous = history.definitions.get(tool.name);
      const mcp = input.registry?.get(tool.name)?.metadata.mcpPresentation;
      // The deferred tool only records referenced definitions; the name carried by compact has no reference and is not considered delivered.
      // The resident MCP only logs the first occurrence and sends frozen definitions thereafter.
      if (deferred.has(tool.name) ? !referenced.has(tool.name) : !mcp || previous) continue;
      const { name, description, inputSchema, strict } = tool;
      const definition = {
        // JSON will delete undefined fields; keep the same shape when writing to avoid repeatedly recording the same definition after cold recovery.
        tool: {
          name,
          ...(description === undefined ? {} : { description }),
          inputSchema,
          ...(strict === undefined ? {} : { strict }),
        },
        ...(mcp ? { mcp: { serverName: mcp.serverName, toolName: mcp.toolName } } : {}),
      };
      if (!isDeepStrictEqual(previous, definition)) delivery.definitions.push(definition);
    }
  }
  // Local uses the full catalog and the resident control tool overwrites the original copy with the definitions actually sent.
  // Sent announcements are only hidden when the request mode is off: this mode is fixed within the session, and the hidden results will not rewrite historical bytes as the directory changes.
  const projection = projectToolReferences(
    input.entries,
    mode,
    mode === "local" ? [...input.tools, ...tools] : tools,
    deferred,
    requestedMode === "off",
    native ? stripped : undefined,
  );
  const context: ToolSearchExecutionContext = { enabled, mode, catalog, discovered };
  return {
    tools,
    ...projection,
    enabled,
    context,
    reason,
    delivery:
      delivery.definitions.length || delivery.strippedReferences.length ? delivery : undefined,
  };
}

// Bug root cause: The announcement generated in the request projection is later than the renewal snapshot. After the snapshot is restored, it will be generated repeatedly and accumulated in the main history.
// Announcements are only called by normal alert collection and compact rebuild, and the request snapshot is generated after the history is committed.
export function buildToolSearchAnnouncement(
  input: ToolExposureInput,
  compactDiscoveredTools?: ReadonlySet<string>,
): RuntimeAttachmentEntry | undefined {
  // Off No announcement or promotion information is required, keeping the closed path without scanning the announcement history.
  if (resolveToolSearchMode(input.model, input.mode) === "off") return undefined;
  // Root cause of the bug: The full metadata is inconsistent with the increment body. When compact retains the tail, it mistakenly thinks that the old name is still in the context.
  // Only the status is restored from the retained announcement facts; the restoration prompt does not count the complete column name, and the original column name still needs to be completed after being compressed.
  const announced = new Set<string>();
  const listed = new Set<string>();
  const retracted = new Set<string>();
  let previousMcp: ToolSearchMcpState | undefined;
  const preCompactDiscoveredTools = new Set(compactDiscoveredTools);
  for (const entry of input.entries) {
    for (const name of entry.metadata?.compactBoundary?.preCompactDiscoveredTools ?? [])
      preCompactDiscoveredTools.add(name);
    const delta = entry.metadata?.toolSearchAnnouncement;
    if (delta) {
      const readded = new Set(delta.readdedNames);
      for (const name of delta.addedNames) {
        announced.add(name);
        retracted.delete(name);
        if (!readded.has(name)) listed.add(name);
      }
      for (const name of delta.removedNames) announced.delete(name);
    }
    // There is no name increment for state-only announcements, and state, revocation, and restoration must still be taken into account, otherwise the same state will be replayed at each step.
    const mcpDelta = entry.metadata?.toolSearchMcpDelta;
    for (const item of mcpDelta?.retractedTools ?? []) retracted.add(item.name);
    for (const name of mcpDelta?.restoredNames ?? []) retracted.delete(name);
    if (mcpDelta?.mcp) previousMcp = mcpDelta.mcp;
  }
  const history = collectToolSearchDelivery(input.entries);
  const { deferred, mode, enabled, controlsAvailable } = resolveToolSearchCatalog(
    input,
    preCompactDiscoveredTools,
    history.retained.size > 0,
  );
  // Bug root cause: Announcements are still generated when the control tool is unavailable and then hidden during projection. The old announcement reappears after the control tool is restored.
  // Overwritten historical bytes sent. Announcements are now not generated when the control tool is unavailable.
  if (!controlsAvailable) return undefined;
  const names = enabled ? [...deferred].sort() : [];
  const addedNames = names.filter((name) => !announced.has(name) || !listed.has(name));
  const readdedNames = names.filter((name) => !announced.has(name) && listed.has(name));
  // After deferred is converted to alwaysLoad, the tool is still available, and deletion must refer to the complete current scope directory.
  const available = new Set(input.tools.map((tool) => tool.name));
  const removedNames = [...announced].filter((name) => !available.has(name)).sort();
  // Which deletions are only hidden this round can only be determined at generation time: the registry will then change, requesting that the projection be rendered according to the noted name.
  const hiddenNames = removedNames.filter((name) => input.registry?.get(name) !== undefined);
  // compact only rebuilds the tool name context: does not write MCP status, does not calculate undo and restore.
  // Bug root cause: before repair, compact writes empty pending/failed, and the next normal collection will replay the still state as a new event.
  const compacting = compactDiscoveredTools !== undefined;
  const mcp: ToolSearchMcpState | undefined =
    input.mcp && !compacting
      ? {
          pending: [...input.mcp.pending].sort(),
          ...(input.mcp.needsAuth?.length ? { needsAuth: [...input.mcp.needsAuth].sort() } : {}),
          failed: [...input.mcp.failed].sort((left, right) =>
            compareMcpServerNames(left.name, right.name),
          ),
        }
      : undefined;
  const retractedTools: Array<{ name: string; cause: ToolSearchRetractionCause }> = [];
  if (!compacting)
    for (const [name, definition] of history.definitions) {
      if (available.has(name) || retracted.has(name)) continue;
      const source = definition.mcp?.serverName;
      const serverClass =
        source && input.mcp?.sources ? (input.mcp.sources[source] ?? "not_configured") : undefined;
      const cause = input.mcp?.deniedTools?.includes(name)
        ? "denied"
        : serverClass === "not_configured" || serverClass === "disabled"
          ? serverClass
          : undefined;
      if (cause) retractedTools.push({ name, cause });
    }
  retractedTools.sort((left, right) => left.name.localeCompare(right.name));
  const restoredNames = compacting
    ? []
    : [...retracted].filter((name) => available.has(name) && !deferred.has(name)).sort();
  // Source indexes are not model events; only actual visible join facts are compared, internal scope changes are taken care of by undo calculations.
  const statusChanged =
    mcp !== undefined &&
    (!isDeepStrictEqual(previousMcp?.pending ?? [], mcp.pending) ||
      !isDeepStrictEqual(previousMcp?.needsAuth ?? [], mcp.needsAuth ?? []) ||
      !isDeepStrictEqual(previousMcp?.failed ?? [], mcp.failed));
  if (
    !addedNames.length &&
    !removedNames.length &&
    !statusChanged &&
    !retractedTools.length &&
    !restoredNames.length
  )
    return undefined;
  const delta = { addedNames, removedNames, readdedNames };
  const hasNameChanges = addedNames.length > 0 || removedNames.length > 0;
  const mcpDelta = {
    ...(mcp ? { mcp } : {}),
    ...(retractedTools.length ? { retractedTools } : {}),
    ...(restoredNames.length ? { restoredNames } : {}),
  };
  return {
    kind: "attachment",
    content: renderToolSearchAnnouncement(delta, mode, hiddenNames, mcpDelta),
    metadata: {
      source: "tool_search_announcement",
      // Reason for repair: In the past, three empty arrays were written for status-only announcements. The old version re-rendered the empty text accordingly and reported an error.
      // (System reminder body cannot be empty), the session cannot continue after downgrading; now it is only written when the name changes.
      ...(hasNameChanges ? { toolSearchAnnouncement: delta } : {}),
      ...(hiddenNames.length ? { toolSearchHiddenNames: hiddenNames } : {}),
      toolSearchMcpDelta: mcpDelta,
    },
  };
}
