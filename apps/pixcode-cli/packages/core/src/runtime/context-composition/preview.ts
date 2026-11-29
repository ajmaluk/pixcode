// Draft preview: simulate the "next request" according to the checked model, go through the request preparation on the copy of entries, and then use the same classification function to generate the number.
// Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.5.
//
// Not doing: persistAnnouncements (will be dropped and the deferred draft will be upgraded to immediate persistence), writing history, sending requests, running hooks,
// IO detection of the environment and Git, and reminders that consume one-time status (Memory update, planned exit, silent turn, todo).
import { countContextPrefixMessages } from "../deps.js";
import type { ContextBuildResult, Model, ModelToolContract, TraceContext } from "../deps.js";
import { buildContextHistoryEntries } from "../methods/context-history-entries.js";
import {
  systemReminderAttachmentEntry,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import { buildToolSearchAnnouncement } from "../../tool/search/exposure.js";
import { collectRuntimeAgentListing } from "../helpers/agent-listing.js";
import {
  buildRuntimeModeReminderBody,
  buildRuntimeOutputStyleReminderBody,
} from "../helpers/runtime-reminders.js";
import { prepareRuntimeProviderRequest } from "../helpers/runtime-provider-request-messages.js";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  baselineCurrentEnvironment,
  buildRequestAnnouncements,
  buildRuntimeContextAnnouncements,
  collectSkillsListing,
  latestAnnouncedEnvironment,
  previewSessionContextAnnouncement,
} from "../methods/context-refresh.js";
import { AUTOMATION_SELF_PAUSE_TOOL_NAME } from "../methods/turn-loop-state.js";
import { classifyContextComposition, type ContextCompositionBreakdown } from "./classifier.js";
import { collectContextCompositionItems } from "./items.js";

export async function previewContextComposition(
  runtime: AgentRuntimeInternal,
  input: { model: Model; traceContext: TraceContext },
): Promise<ContextCompositionBreakdown> {
  const { model, traceContext } = input;
  // Acceptable side effects: The same initialization path as the skill panel (starting MCP, creating memory and gen-ui directories, and installing prefixes in memory) will not be dropped into the library.
  await runtime.ensureContextInitialized(traceContext, model);
  await runtime.initializeMcp(traceContext);
  const contextResult = buildPreviewContextResult(runtime, model);
  // In the normal user wheel, CronPauseSelf is hidden at the request boundary (turn-tool-visibility.ts); the preview is processed in the normal wheel.
  const tools = runtime
    .getTools(model)
    .filter((tool) => tool.name !== AUTOMATION_SELF_PAUSE_TOOL_NAME);
  const canonical = runtime.messageHistory.borrowReadOnlyRuntimeEntries();
  const entries = simulateRequestEntries(runtime, {
    contextResult,
    entries: [
      ...buildContextHistoryEntries(contextResult),
      ...canonical.slice(countContextPrefixMessages(canonical)),
    ],
    model,
    tools,
  });
  const prepared = prepareRuntimeProviderRequest(runtime, {
    model,
    tools,
    registry: runtime.getToolRegistry(),
    entries,
    applyCacheControl: true,
  });
  return classifyContextComposition({
    sections: contextResult.sections,
    messages: prepared.request.messages,
    originEntries: prepared.projection.originEntries,
    sourceEntries: prepared.projection.sourceEntries,
    tools: prepared.request.tools,
    ...collectContextCompositionItems(runtime),
  });
}

/**
 * Create a new context prefix according to the queried model, do not write it back to the runtime: do not adjust rebuildContextPrefix,
 * Do not change contextBuilder / latestContextBuildResult / history, nor write envInfo back to config.
 */
function buildPreviewContextResult(
  runtime: AgentRuntimeInternal,
  model: Model,
): ContextBuildResult {
  const snapshot =
    runtime.contextSourceSnapshot ??
    runtime.createConfigOnlyContextSnapshot(runtime.workingDirectory);
  return runtime
    .createContextBuilderFromSnapshot(snapshot, runtime.memoryRoot, {
      memoryIndexContent: runtime.memoryIndexContent,
      model,
      persistEnvInfo: false,
    })
    .build();
}

/** Input attachments and pre-request announcements are in the same order as collectInputAttachments and appendRequestAnnouncements in turn-loop.ts. */
function simulateRequestEntries(
  runtime: AgentRuntimeInternal,
  input: {
    contextResult: ContextBuildResult;
    entries: RuntimeMessageEntry[];
    model: Model;
    tools: readonly ModelToolContract[];
  },
): RuntimeMessageEntry[] {
  const { contextResult, model, tools } = input;
  const entries = input.entries;
  const outputStyle = runtime.config.outputStyle;
  entries.push(
    ...buildRuntimeContextAnnouncements(runtime, entries, {
      contextResult,
      environment: baselineCurrentEnvironment(runtime, latestAnnouncedEnvironment(entries)),
      model,
      outputStyle,
    }),
  );
  const toolSearch = buildToolSearchAnnouncement({
    model,
    mode: runtime.config.toolSearch?.mode,
    tools,
    registry: runtime.getToolRegistry(),
    entries,
  });
  if (toolSearch) entries.push(toolSearch);
  const agentListing = collectRuntimeAgentListing(runtime, entries, tools);
  if (agentListing) entries.push(agentListing);
  const skillsListing = collectSkillsListing(runtime, entries, tools);
  if (skillsListing) entries.push(skillsListing);
  const modeReminder = buildRuntimeModeReminderBody(
    entries,
    runtime.getMode(),
    runtime.getPlanEnabled(),
  );
  if (modeReminder) entries.push(systemReminderAttachmentEntry("runtime_mode", modeReminder));
  const outputStyleReminder = buildRuntimeOutputStyleReminderBody(outputStyle);
  if (outputStyleReminder)
    entries.push(systemReminderAttachmentEntry("output_style", outputStyleReminder));
  const sessionContext = previewSessionContextAnnouncement(runtime, entries, contextResult);
  entries.push(...buildRequestAnnouncements(runtime, entries, sessionContext, contextResult));
  return entries;
}
