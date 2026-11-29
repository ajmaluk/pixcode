// Classification pure function composed of Context: one request → fine category; fine category → 7 thick categories of the ring; fine category → line format.
// Spec: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.1.
//
// This is the only calculation. Both the ring (ModelComplete.contextUsageBreakdown) and the v4 query come out from here.
// The coarse category is only projected by the shared contextCompositionUsageSource, not counting the second set.
import {
  CONTEXT_COMPOSITION_CATEGORY_IDS,
  CONTEXT_COMPOSITION_MAX_ITEMS,
  contextCompositionUsageSource,
  truncateContextCompositionItemName,
  type ContextCompositionCategory,
  type ContextCompositionCategoryId,
  type ContextCompositionToolOrigin,
  type ContextCompositionUsageSource,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  isKnownSystemReminderSource,
  isRuntimeAttachmentEntry,
  type ModelInputMessage,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import type { ContextSection } from "../../context/types.js";
import { estimateTokens } from "../../context/utils.js";
import type { ModelToolContract } from "../deps.js";
import { isMetaUserContextMessage } from "../helpers/conversation.js";
import { parseMcpToolName, stringifyForEstimation } from "../helpers/tool-result.js";

const APP_TOOL_NAME_PREFIX = "app__";
const SECTION_SOURCE_TOOLS = "tools";
const SECTION_TARGET_SYSTEM = "system";
const REMINDER_SOURCE_CONTEXT_PREFIX = "context_prefix";
const REMINDER_SOURCE_SKILLS_LISTING = "skills_listing";
const TASK_NOTIFICATION_PRESENTATION = "task_notification";
const ROLE_SYSTEM = "system";

/** Fixed order of coarse categories (consistent with the categories order of buildContextUsageSnapshot before the change). */
export const CONTEXT_USAGE_SOURCE_ORDER: readonly ContextCompositionUsageSource[] = [
  "system_prompt",
  "meta_user_context",
  "skills",
  "tool_prompt",
  "system_tool_schemas",
  "mcp_tool_schemas",
  "messages",
];

export interface ContextCompositionBreakdownItem {
  name: string;
  chars: number;
  tokens: number;
  /** The number of message role entries. */
  count?: number;
  /** Only on lazy loading tools: when projecting to a donut, press it to fall into built-in or MCP. */
  toolOrigin?: ContextCompositionToolOrigin;
}

export interface ContextCompositionBreakdownCategory {
  id: ContextCompositionCategoryId;
  chars: number;
  tokens: number;
  items: ContextCompositionBreakdownItem[];
}

/** Complete decomposition of a request; categories are always 11 detailed categories, sorted by CONTEXT_COMPOSITION_CATEGORY_IDS, including 0 value. */
export interface ContextCompositionBreakdown {
  categories: ContextCompositionBreakdownCategory[];
}

export interface ContextCompositionNamedSize {
  name: string;
  chars: number;
  tokens: number;
}

export interface ContextCompositionClassifierInput {
  /** Sections of the context prefix used in this request; system messages are composed of them. */
  sections: readonly Pick<
    ContextSection,
    "name" | "source" | "injectionTarget" | "chars" | "tokens"
  >[];
  /** The message actually sent to the service provider (after provider projection). */
  messages: readonly ModelInputMessage[];
  /**
   * All origin entries with the same index as messages (provider-projected originEntries). Preferred use:
   * Reminders for MCS merging and tool result merging can only be attributed from here.
   */
  originEntries?: readonly (readonly RuntimeMessageEntry[])[];
  /**Representative entry with the same index as messages; used when there is no originEntries. If it is missing, only the message form will be looked at. */
  sourceEntries?: readonly (RuntimeMessageEntry | undefined)[];
  /**Tools actually sent to service providers (after ToolSearch exposure). */
  tools: readonly ModelToolContract[];
  /** Skill entries (name and metadata size); only entries in the skills category are made, and the category size is based on the actual text of the announcement. */
  skillItems?: readonly ContextCompositionNamedSize[];
  /** Directive file entries; only entries of the meta_user_context category. */
  instructionItems?: readonly ContextCompositionNamedSize[];
}

interface Accumulator {
  chars: number;
  tokens: number;
  items: Map<string, ContextCompositionBreakdownItem>;
}

export function classifyContextComposition(
  input: ContextCompositionClassifierInput,
): ContextCompositionBreakdown {
  const accumulators = new Map<ContextCompositionCategoryId, Accumulator>(
    CONTEXT_COMPOSITION_CATEGORY_IDS.map((id) => [id, { chars: 0, tokens: 0, items: new Map() }]),
  );
  const add = (
    id: ContextCompositionCategoryId,
    item: ContextCompositionBreakdownItem,
    options: { countsTowardTotal?: boolean } = {},
  ) => {
    const accumulator = accumulators.get(id)!;
    if (options.countsTowardTotal !== false) {
      accumulator.chars += item.chars;
      accumulator.tokens += item.tokens;
    }
    const key = `${item.toolOrigin ?? ""}\0${item.name}`;
    const existing = accumulator.items.get(key);
    if (!existing) {
      accumulator.items.set(key, { ...item });
      return;
    }
    existing.chars += item.chars;
    existing.tokens += item.tokens;
    if (item.count !== undefined) existing.count = (existing.count ?? 0) + item.count;
  };

  for (const section of input.sections) {
    const id = sectionCategory(section);
    if (!id) continue;
    add(id, { name: section.name, chars: section.chars, tokens: section.tokens });
  }

  input.messages.forEach((message, index) => {
    const content = stringifyForEstimation({
      role: message.role,
      content: message.content,
      toolCalls: message.toolCalls,
      toolCallId: message.toolCallId,
      toolName: message.toolName,
    });
    const origins = input.originEntries?.[index];
    const parts =
      origins && origins.length > 0
        ? origins.map((origin) => ({
            placement: entryCategory(origin, entryMessage(origin) ?? message),
            weight: originWeight(origin),
          }))
        : [{ placement: entryCategory(input.sourceEntries?.[index], message), weight: 1 }];
    // When a message consists of multiple sources (MCS merged reminders, tool result merged reminders), the size is apportioned according to the text length of each source.
    // The skipped parts (system messages prefixed by context are counted by sections) still occupy their own share and are not distributed to other sources.
    const shares = apportion(
      { chars: content.length, tokens: estimateTokens(content) },
      parts.map((part) => part.weight),
    );
    parts.forEach((part, partIndex) => {
      if (!part.placement) return;
      add(part.placement.id, {
        name: part.placement.itemName,
        ...shares[partIndex]!,
        ...(part.placement.id === "messages" ? { count: 1 } : {}),
      });
    });
  });

  for (const tool of input.tools) {
    const { id, content, toolOrigin } = toolCategory(tool);
    add(id, {
      name: tool.name,
      chars: content.length,
      tokens: estimateTokens(content),
      ...(toolOrigin ? { toolOrigin } : {}),
    });
  }

  // The entries for skills and instructions come from their respective metadata, and the category size has been calculated based on the actual text of the announcement; entries are not accumulated repeatedly.
  const skills = accumulators.get("skills")!;
  if (skills.tokens > 0) {
    skills.items.clear();
    for (const item of input.skillItems ?? []) add("skills", item, { countsTowardTotal: false });
  }
  const instructions = accumulators.get("meta_user_context")!;
  if (instructions.tokens > 0 && (input.instructionItems?.length ?? 0) > 0) {
    instructions.items.clear();
    for (const item of input.instructionItems ?? [])
      add("meta_user_context", item, { countsTowardTotal: false });
  }

  return {
    categories: CONTEXT_COMPOSITION_CATEGORY_IDS.map((id) => {
      const accumulator = accumulators.get(id)!;
      return {
        id,
        chars: accumulator.chars,
        tokens: accumulator.tokens,
        items: [...accumulator.items.values()],
      };
    }),
  };
}

/** Thin Category → Ring 7 coarse categories; only non-0 thick categories are returned, sorted by CONTEXT_USAGE_SOURCE_ORDER. */
export function projectContextCompositionToUsageSources(
  breakdown: ContextCompositionBreakdown,
): Array<{ source: ContextCompositionUsageSource; chars: number; tokens: number }> {
  const totals = new Map<ContextCompositionUsageSource, { chars: number; tokens: number }>();
  const add = (source: ContextCompositionUsageSource, chars: number, tokens: number) => {
    const current = totals.get(source) ?? { chars: 0, tokens: 0 };
    current.chars += chars;
    current.tokens += tokens;
    totals.set(source, current);
  };
  for (const category of breakdown.categories) {
    if (category.id === "deferred_tool_schemas") {
      // The category size for lazy-loaded tools is equal to the sum of entries, projected separately by the source of each tool.
      for (const item of category.items)
        add(contextCompositionUsageSource(category.id, item.toolOrigin), item.chars, item.tokens);
      continue;
    }
    add(contextCompositionUsageSource(category.id), category.chars, category.tokens);
  }
  return CONTEXT_USAGE_SOURCE_ORDER.flatMap((source) => {
    const total = totals.get(source);
    return total && total.tokens > 0 ? [{ source, ...total }] : [];
  });
}

/** Fine categories → Line format: remove 0 value categories; entries are in descending order of token, maximum 50, names truncated to 200 characters. */
export function toContextCompositionCategories(
  breakdown: ContextCompositionBreakdown,
): ContextCompositionCategory[] {
  return breakdown.categories
    .filter((category) => category.tokens > 0)
    .map((category) => {
      const items = category.items
        .filter((item) => item.name.length > 0)
        .toSorted((left, right) => right.tokens - left.tokens)
        .slice(0, CONTEXT_COMPOSITION_MAX_ITEMS)
        .map((item) => ({
          name: truncateContextCompositionItemName(item.name),
          tokens: item.tokens,
        }));
      return {
        id: category.id,
        tokens: category.tokens,
        chars: category.chars,
        ...(items.length > 0 ? { items } : {}),
      };
    });
}

function sectionCategory(
  section: ContextCompositionClassifierInput["sections"][number],
): ContextCompositionCategoryId | undefined {
  // The sections injected by meta_user have become announcements in the history, based on the actual text in the request; only the components of the system message are counted here.
  if (section.injectionTarget !== SECTION_TARGET_SYSTEM) return undefined;
  if (section.source === SECTION_SOURCE_TOOLS) return "tool_prompt";
  return "system_prompt";
}

function entryMessage(entry: RuntimeMessageEntry): ModelInputMessage | undefined {
  return isRuntimeAttachmentEntry(entry) ? undefined : entry.message;
}

function originWeight(entry: RuntimeMessageEntry): number {
  const content = isRuntimeAttachmentEntry(entry)
    ? entry.content
    : stringifyForEstimation(entry.message.content);
  return Math.max(1, content.length);
}

/** Divide the integer size to each part according to the weight; the last part covers the rounding error, and the sum remains unchanged. */
function apportion(
  total: { chars: number; tokens: number },
  weights: readonly number[],
): Array<{ chars: number; tokens: number }> {
  if (weights.length === 1) return [total];
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  let charsLeft = total.chars;
  let tokensLeft = total.tokens;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return { chars: charsLeft, tokens: tokensLeft };
    const chars = Math.round((total.chars * weight) / weightSum);
    const tokens = Math.round((total.tokens * weight) / weightSum);
    charsLeft -= chars;
    tokensLeft -= tokens;
    return { chars, tokens };
  });
}

function entryCategory(
  entry: RuntimeMessageEntry | undefined,
  message: ModelInputMessage,
): { id: ContextCompositionCategoryId; itemName: string } | undefined {
  const metadata = entry?.metadata;
  if (!metadata) {
    // System messages prefixed by context are counted by sections and are skipped here to avoid duplication.
    if (message.role === ROLE_SYSTEM) return undefined;
    // `<system-reminder>` user messages without a source tag are legacy context prefixes.
    if (isMetaUserContextMessage(message))
      return { id: "meta_user_context", itemName: REMINDER_SOURCE_CONTEXT_PREFIX };
    return { id: "messages", itemName: message.role };
  }
  if (metadata.compactBoundary) return { id: "compact_summary", itemName: "compact_summary" };
  // Reason for repair: The new round of notifications has a wrapper, which looks like a reminder, but it is an input to be processed by the model, in terms of messages.
  if (metadata.inputPresentation === TASK_NOTIFICATION_PRESENTATION)
    return { id: "messages", itemName: message.role };
  if (metadata.source === REMINDER_SOURCE_CONTEXT_PREFIX)
    return { id: "meta_user_context", itemName: REMINDER_SOURCE_CONTEXT_PREFIX };
  if (metadata.source === REMINDER_SOURCE_SKILLS_LISTING)
    return { id: "skills", itemName: REMINDER_SOURCE_SKILLS_LISTING };
  // Reason for repair: Reminders were previously excluded entirely due to the `<system-reminder>` shape (under MCS, system messages were also excluded).
  // The environment, subagent list, ToolSearch announcement, etc. actually exist in the request but are missed. Reminders are now counted by source.
  if (isKnownSystemReminderSource(metadata.source) || (entry && isRuntimeAttachmentEntry(entry)))
    return { id: "reminders", itemName: metadata.source };
  return { id: "messages", itemName: message.role };
}

function toolCategory(tool: ModelToolContract): {
  id: ContextCompositionCategoryId;
  content: string;
  toolOrigin?: ContextCompositionToolOrigin;
} {
  const mcp = parseMcpToolName(tool.name) !== undefined;
  if (tool.deferLoading === true) {
    // Reason for fix: The lazy loading tool only puts the name and description into the context, which will be overestimated based on the full schema.
    return {
      id: "deferred_tool_schemas",
      content: stringifyForEstimation({ name: tool.name, description: tool.description }),
      toolOrigin: mcp ? "mcp" : "system",
    };
  }
  const content = stringifyForEstimation({
    name: tool.name,
    description: tool.description,
    capability: tool.capability,
    inputSchema: tool.inputSchema,
    outputSchema: tool.outputSchema,
    readOnly: tool.readOnly,
    destructive: tool.destructive,
    sideEffectScope: tool.sideEffectScope,
    permission: tool.permission,
    resultBudget: tool.resultBudget,
  });
  if (mcp) return { id: "mcp_tool_schemas", content };
  // Reason for fix: Page tools (app__) were previously counted as built-in tools simply because they were not prefixed with mcp__.
  if (tool.name.startsWith(APP_TOOL_NAME_PREFIX)) return { id: "app_tool_schemas", content };
  return { id: "system_tool_schemas", content };
}
