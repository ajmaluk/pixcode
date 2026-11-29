import { buildEditCodeViewerSource } from "@/ToolCallBlocks/renderers/edit.js";
import { CollapsedChangeSummary } from "@/ToolCallBlocks/renderers.js";
import { SummaryGroupBoundaryContext } from "@/v4/conversationRowContext.js";
import { ConsecutiveSummaryGroup } from "@/ToolCallBlocks/ToolSummaryRow.js";
import { useShallow } from "zustand/react/shallow";
import { BotTopicPreparation } from "@/v4/BotTopicPreparation.js";
import { useBotTopicInterruption } from "@/v4/botGroupDeliveryContext.js";
import { ConnectedBotGroupDeliveryAction } from "@/v4/BotGroupDeliveryAction.js";
/* eslint-disable max-lines -- turn group needs to maintain the strict line order of ordinary assistant and background results in the same place, and splitting will duplicate the actions/preview/tail protocol. */
import { useIsOfficeMode } from "@/hooks/useInterfaceMode.js";
import {
  Fragment,
  memo,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { ChevronRightIcon, EyeIcon } from "lucide-react";
import {
  pixcodeProviderRuntimeHeadersErrorCode,
  type HighspeedMessageMeta,
  type PixCodeApiRetryStatus,
} from "@pixcode/shared";
import {
  TID_CHAT_ASSISTANT_HISTORY_CONTENT,
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_CHAT_BACKGROUND_RESULT_TITLE,
  TID_CHAT_LOADING,
  testId,
} from "@pixcode/shared/test-ids";
import type { ApiRetryState, ConversationRowTarget } from "@pixcode/shared/pixcode-protocol-v4";
import { ChatLoading } from "@/components/ai-elements/chat-loading.js";
import { ChatApiRetryStatus } from "@/chat-input-toolbar/display.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { MessageActions } from "@/components/ai-elements/message.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import {
  CronCreateAutomationCard,
  isCronAutomationCardToolCall,
  readCronCreateAutomationSummary,
  type CronCreateAutomationSummary,
} from "@/ToolCallBlocks/renderers/cron-create.js";
import {
  isOffPeakCreateToolCall,
  OffPeakCreateTaskCard,
  readOffPeakCreateTaskSummary,
  type OffPeakCreateTaskSummary,
} from "@/ToolCallBlocks/renderers/offpeak-create.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { HighspeedShareDialog } from "@/highspeed/HighspeedShareNoticeCard.js";
import { isHighspeedShareEligible } from "@/highspeed/highspeedShare.js";
import {
  aggregateHighspeedCardMetrics,
  getHighspeedTurnByCommandId,
  getHighspeedTurnDependencies,
  subscribeHighspeedTurns,
  type HighspeedShareMetrics,
} from "@/highspeed/highspeedTurnStore.js";
import type { AssistantPreviewCard } from "@/lib/assistantPreviewCards.js";
import { useAssistantCodeCommentFeatureEnabled } from "@/AssistantCodeCommentFeatureProvider.js";
import {
  buildAssistantCodeCommentCards,
  projectAssistantCodeComments,
  type AssistantCodeCommentCard,
} from "@/lib/assistantCodeComment.js";
import { useAssistantPreviewCardsForAssistantTextRow } from "@/v4/useAssistantPreviewCardsForRow.js";
import { shouldShowTurnChatLoading } from "@/v4/chatLoadingVisibility.js";
import {
  buildAssistantWorkRenderItems,
  groupConsecutiveAssistantSummaries,
  formatAssistantSummaryStatistics,
  getAssistantSummaryTailRowId,
  getActiveAssistantSummaryItem,
  getAssistantSummaryIconItem,
  getAssistantSummaryChangeFiles,
  type ConversationAssistantWorkRenderItem,
} from "@/v4/conversationAssistantWorkItems.js";
import { ConversationAgentToolCallRow } from "@/v4/ConversationAgentToolCallRow.js";
import { ConversationFileSummaryPanel } from "@/v4/ConversationFileSummaryPanel.js";
import {
  WorkflowNotificationToolRow,
  workflowRowNotification,
  type WorkflowRowNotification,
} from "@/v4/WorkflowNotificationToolRow.js";
import { ConversationWorkflowDigests } from "@/v4/ConversationWorkflowDigests.js";
import { ConversationWorkflowCompletion } from "@/v4/ConversationWorkflowCompletion.js";
import { resolveWorkflowTurnDigests } from "@/v4/workflowTurnDigests.js";
import { resolveWorkflowTurnCompletion } from "@/v4/workflowTurnCompletion.js";
import {
  ConversationAssistantTextActions,
  type UserInputEditHandler,
} from "@/v4/ConversationRowView.js";
import { readAssistantFeedback } from "@/v4/ConversationRowView.js";
import type {
  AssistantFeedbackHandler,
  EditWorkspaceRewindAvailability,
} from "@/v4/ConversationRowView.js";
import { type ConversationRowRenderContext } from "@/v4/conversationRowContext.js";
import type {
  AssistantWorkRow,
  ConversationTurnRenderUnit,
  ConversationTurnWorkSegment,
} from "@/v4/conversationTurnRenderUnits.js";
import { formatConversationWorkDuration } from "@/v4/conversationWorkDuration.js";
import { ConversationTurnRow, resolveAssistantCopyText } from "@/v4/ConversationTurnRow.js";
import { ConversationHookDetailsAction } from "@/v4/ConversationHookDetailsAction.js";
import { toolCallRowToLegacyNode } from "@/v4/toolCallRowAdapter.js";

interface ConversationTurnGroupProps {
  unit: ConversationTurnRenderUnit;
  /** Shared UI clock for Timeline; used to immediately revoke the running purple streamer at the Highspeed expiration boundary. */
  nowMs?: number;
  /** Only injected into the current live turn by Timeline; historical turns never carry runtime retry. */
  apiRetry?: ApiRetryState | null;
  context: ConversationRowRenderContext;
  onFork?: (target: ConversationRowTarget) => void;
  onRetry?: (target: ConversationRowTarget) => void;
  onFeedbackChange?: AssistantFeedbackHandler;
  onEdit?: UserInputEditHandler;
}

interface CronAutomationTurnCard {
  rowId: number;
  toolCallId: string;
  automation: CronCreateAutomationSummary;
}

interface OffPeakTurnCard {
  rowId: number;
  toolCallId: string;
  task: OffPeakCreateTaskSummary;
}

const MIN_VISIBLE_API_RETRY_ATTEMPT = 3;

interface HighspeedOutputFooterProps {
  generatedLabel: string;
  shareLabel: string;
  shareAriaLabel: string;
  shareEnabled: boolean;
  sharePending: boolean;
  onShare: () => void;
}

function HighspeedOutputFooter({
  generatedLabel,
  shareLabel,
  shareAriaLabel,
  shareEnabled,
  sharePending,
  onShare,
}: HighspeedOutputFooterProps) {
  return (
    <div
      data-highspeed-output-footer="true"
      className="relative flex w-full items-center justify-center py-[18px] opacity-80"
    >
      <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-border" />
      <div className="relative flex items-center gap-2 bg-background px-3">
        <span className="text-ui-base text-foreground-subtle">{generatedLabel}</span>
        {shareEnabled ? (
          <Button
            type="button"
            variant="ghost"
            size="default"
            className="h-7 gap-1 rounded-[8px] bg-black/5 px-2 py-1 text-ui-base font-medium leading-5 text-foreground hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10"
            data-highspeed-output-share="true"
            disabled={sharePending}
            aria-label={shareAriaLabel}
            onClick={onShare}
          >
            <EyeIcon
              className="size-4 text-foreground/85"
              strokeWidth={4 / 3}
              aria-hidden="true"
              data-highspeed-output-share-icon="true"
            />
            {shareLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function toRetryStatus(apiRetry: ApiRetryState): PixCodeApiRetryStatus {
  const attempt = Math.max(1, Math.floor(apiRetry.attempt));
  // v4 maxAttempts includes the first request, and the display caliber is the number of retries; direct display will
  // The default 10 retries is written as 1/11.
  const maxRetries = Math.max(Math.floor(apiRetry.maxAttempts) - 1, attempt);
  return {
    kind: "api_retry",
    attempt,
    maxRetries,
    retryDelayMs: 0,
    errorStatus: null,
    error: apiRetry.reasonCode,
  };
}

function TurnChatLoadingSlot({
  apiRetry,
  eligible,
  initialElapsedMs,
}: {
  apiRetry: ApiRetryState | null;
  eligible: boolean;
  initialElapsedMs: number;
}) {
  const { intl, locale } = usePixCodeIntl();
  const retryStatus = useMemo(() => (apiRetry ? toRetryStatus(apiRetry) : null), [apiRetry]);
  // The configuration read has not yet issued a model request, and the progress will be displayed on the first recovery to prevent users from mistakenly thinking that the message has been sent.
  // The remaining first two short-term recoveries are equivalent to normal loading for users; the apiRetry running state is retained, but only when
  // The count is displayed after the third retry has started. It must converge before the retry/loading branch, otherwise an empty slot will be left.
  // Instead of falling back to ChatLoading.
  const visibleRetryStatus =
    retryStatus &&
    (apiRetry?.reasonCode === pixcodeProviderRuntimeHeadersErrorCode.configNetwork ||
      retryStatus.attempt >= MIN_VISIBLE_API_RETRY_ATTEMPT)
      ? retryStatus
      : null;
  if (!visibleRetryStatus && !eligible) return null;
  return (
    <div data-pixcode-chat-loading-slot="true" className="min-h-5">
      {visibleRetryStatus ? (
        <ChatApiRetryStatus apiRetry={visibleRetryStatus} intl={intl} locale={locale} />
      ) : (
        // running is the authoritative fact for ChatLoading; additional silent timing would make projection
        // Updates repeatedly restart visibility and make the UI later than the true state.
        <ChatLoading loading data-testid={TID_CHAT_LOADING} initialElapsedMs={initialElapsedMs} />
      )}
    </div>
  );
}

function useConversationAssistantWorkItems(
  rows: readonly AssistantWorkRow[],
  context: ConversationRowRenderContext,
  stageTailIsRunning = false,
) {
  const showReasoning = context.messageStreamShowReasoning === true;
  const firstReasoningRowId = context.messageStreamFirstReasoningRowId;
  return useMemo(
    () =>
      buildAssistantWorkRenderItems(rows, {
        messageStreamShowReasoning: showReasoning,
        messageStreamShowTodos: context.messageStreamShowTodos,
        ...(firstReasoningRowId !== undefined
          ? { messageStreamFirstReasoningRowId: firstReasoningRowId }
          : {}),
      }),
    [firstReasoningRowId, rows, showReasoning, context.messageStreamShowTodos],
  );
}

function ConversationAssistantWorkItems({
  rows,
  stageTailIsRunning = false,
  ...props
}: {
  rows: readonly AssistantWorkRow[];
  stageTailIsRunning?: boolean;
} & Omit<React.ComponentProps<typeof ConversationAssistantWorkContent>, "items">) {
  const items = useConversationAssistantWorkItems(rows, props.context, stageTailIsRunning);
  return <ConversationAssistantWorkContent items={items} {...props} />;
}

function ConversationAssistantWorkContent({
  items,
  context,
  assistantCodeCommentProjectionEnabled = false,
  historyContainer,
}: {
  items: readonly ConversationAssistantWorkRenderItem[];
  context: ConversationRowRenderContext;
  /** The text of running turn may temporarily fall into the history renderer, and the original text of the specialized protocol still needs to be hidden. */
  assistantCodeCommentProjectionEnabled?: boolean;
  historyContainer?: { chunkKey: string; open: boolean };
}) {
  const { intl } = usePixCodeIntl();
  const summaryBoundary = useContext(SummaryGroupBoundaryContext);
  const groups = useMemo(() => groupConsecutiveAssistantSummaries(items), [items]);
  const groupKeys = useContinuousGroupKeys(groups, (group) => ({
    kind: "summary",
    rowIds: group.items.map((item) => item.row.rowId),
    key: group.items.length < 2 ? group.items[0]!.key : undefined,
  }));
  // Identity reconciliation will schedule the same round of re-rendering in render; display derivation must be reused, otherwise each streaming update
  // It will traverse the history group twice, construct statistics and children. The key and expansion status are still held by the original identity reconciliation/grouping.
  const content = useMemo(() => {
    const renderItem = (item: ConversationAssistantWorkRenderItem) =>
      item.kind === "row" ? (
        <ConversationTurnRow
          key={item.key}
          row={item.row}
          context={context}
          hideAssistantActions={item.row.kind === "assistantText"}
          assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
        />
      ) : (
        <ConversationAgentToolCallRow key={item.key} item={item} context={context} />
      );
    return (
      <div className="flex flex-col gap-1" data-conversation-work-items>
        {groups.map((group, index) => {
          if (group.items.length < 2) return renderItem(group.items[0]!);
          const last = group.items.at(-1)!;
          const active = getActiveAssistantSummaryItem(group.items);
          const current = active ?? last;
          const iconItem = getAssistantSummaryIconItem(group.items);
          // The copywriting and group header share the structural closure condition, and the completion cannot be judged by whether the sub-tool is running.
          const completed = !(
            summaryBoundary.taskRunning && summaryBoundary.tailRowId === last.row.rowId
          );
          const statistics = formatAssistantSummaryStatistics(
            group.items,
            intl,
            context.workspacePath,
            completed,
          );
          const changes = getAssistantSummaryChangeFiles(group.items, context.workspacePath);
          return (
            <ConsecutiveSummaryGroup
              key={groupKeys[index]}
              statistics={statistics}
              collapsedStatistics={
                changes ? (
                  <CollapsedChangeSummary
                    files={changes.files}
                    label={
                      changes.files.length === 1 && changes.unresolved === 0
                        ? intl.formatMessage({
                            id: completed
                              ? "chat.summaryGroup.change.completed.label"
                              : "chat.summaryGroup.change.label",
                          })
                        : statistics
                    }
                    basePath={context.workspacePath}
                    onOpenFile={
                      context.onOpenCodeViewer
                        ? (file) => context.onOpenCodeViewer?.(buildEditCodeViewerSource(file))
                        : undefined
                    }
                  />
                ) : undefined
              }
              lastRowId={last.row.rowId}
              hasActiveItem={active !== undefined}
              contentKey={current.key}
              refreshVersion={current.row}
              statisticsIcon={iconItem ? renderItem(iconItem) : undefined}
              summary={renderItem(current)}
            >
              {group.items.map(renderItem)}
            </ConsecutiveSummaryGroup>
          );
        })}
      </div>
    );
  }, [
    groups,
    groupKeys,
    context,
    assistantCodeCommentProjectionEnabled,
    intl,
    summaryBoundary.taskRunning,
    summaryBoundary.tailRowId,
  ]);

  // Do not mount the history shell when there are no visible work items to avoid leaving pt-5 and empty gaps.
  if (items.length === 0) return null;

  if (!historyContainer) {
    return content;
  }

  return (
    <CollapsibleContent
      // Confirm here at runtime overflow-hidden crops the overflow logo; expands the draw boundary and offsets the displacement, retaining the folded crop.
      className="-mx-1 -mb-1 px-1 pb-1"
      data-testid={testId(TID_CHAT_ASSISTANT_HISTORY_CONTENT, historyContainer.chunkKey)}
      data-history-open={String(historyContainer.open)}
    >
      <div className="pt-5">{content}</div>
    </CollapsibleContent>
  );
}

function resolveCronAutomationTurnCards(
  rows: readonly AssistantWorkRow[],
): CronAutomationTurnCard[] {
  let cards: CronAutomationTurnCard[] = [];

  for (const row of rows) {
    if (row.kind !== "toolCall" || row.status !== "success") {
      continue;
    }

    const normalizedToolName = row.toolName.toLowerCase().replace(/[^a-z0-9]/gu, "");
    if (normalizedToolName === "crondelete") {
      const deletedAutomationId = readCronDeleteAutomationId(row);
      if (deletedAutomationId) {
        // Only accumulating successful Create/Updates of this round will ignore subsequent CronDeletes, resulting in
        // Intermediate results of revocation are still promoted to end-of-round success cards.
        cards = cards.filter((card) => card.automation.automationId !== deletedAutomationId);
      }
      continue;
    }

    const node = toolCallRowToLegacyNode(row);
    if (!isCronAutomationCardToolCall(node.toolCall)) {
      continue;
    }

    const automation = readCronCreateAutomationSummary(node.toolCall);
    if (!automation) {
      continue;
    }

    if (automation.automationId) {
      cards = cards.filter((card) => card.automation.automationId !== automation.automationId);
    }
    cards.push({
      rowId: row.rowId,
      toolCallId: row.toolCallId,
      automation,
    });
  }

  return cards;
}

// Only OffPeakCreate with status==="success" in this round will be accepted; repeated output with the same ID will keep the latest one.
// Deliberately not reusing resolveCronAutomationTurnCards - the set with CronDelete undo filtering semantics, there is no corresponding tool in my spare time.
function resolveOffPeakTurnCards(rows: readonly AssistantWorkRow[]): OffPeakTurnCard[] {
  let cards: OffPeakTurnCard[] = [];

  for (const row of rows) {
    if (row.kind !== "toolCall" || row.status !== "success") {
      continue;
    }
    const node = toolCallRowToLegacyNode(row);
    if (!isOffPeakCreateToolCall(node.toolCall)) {
      continue;
    }
    const task = readOffPeakCreateTaskSummary(node.toolCall);
    if (!task) {
      continue;
    }
    if (task.offPeakTaskId) {
      cards = cards.filter((card) => card.task.offPeakTaskId !== task.offPeakTaskId);
    }
    cards.push({
      rowId: row.rowId,
      toolCallId: row.toolCallId,
      task,
    });
  }

  return cards;
}

function parseJsonRecord(value: unknown): Record<string, unknown> | null {
  let candidate = value;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate) as unknown;
    } catch {
      return null;
    }
  }
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
    ? (candidate as Record<string, unknown>)
    : null;
}

function readCronDeleteAutomationId(
  row: Extract<AssistantWorkRow, { kind: "toolCall" }>,
): string | undefined {
  for (const candidate of [row.output?.text, row.input, row.inputText]) {
    const record = parseJsonRecord(candidate);
    const id = record?.id;
    if (typeof id === "string" && id.trim()) {
      return id.trim();
    }
  }
  return undefined;
}

function CronAutomationTurnCards({
  cards,
  context,
}: {
  cards: readonly CronAutomationTurnCard[];
  context: ConversationRowRenderContext;
}) {
  if (cards.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {cards.map((card) => (
        <CronCreateAutomationCard
          key={`${card.rowId}:${card.toolCallId}`}
          automation={card.automation}
          onOpenAutomationsMain={context.onOpenAutomationsMain}
        />
      ))}
    </div>
  );
}

function OffPeakTurnCards({
  cards,
  context,
}: {
  cards: readonly OffPeakTurnCard[];
  context: ConversationRowRenderContext;
}) {
  if (cards.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {cards.map((card) => (
        <OffPeakCreateTaskCard
          key={`${card.rowId}:${card.toolCallId}`}
          task={card.task}
          onOpenAutomationsMain={context.onOpenAutomationsMain}
        />
      ))}
    </div>
  );
}

function AssistantHistoryStatus({
  segment,
  open,
  highspeed,
  highspeedMeta,
  sourceCommandIds,
  collapsible = true,
}: {
  segment: ConversationTurnWorkSegment;
  open: boolean;
  highspeed: boolean;
  highspeedMeta?: HighspeedMessageMeta;
  sourceCommandIds: readonly string[];
  collapsible?: boolean;
}) {
  const { intl, locale } = usePixCodeIntl();
  const topicInterrupted = useBotTopicInterruption(sourceCommandIds);
  const durationLabel = formatConversationWorkDuration(
    segment.workStatus?.durationMs,
    intl,
    locale,
  );
  const savedDurationLabel =
    segment.workStatus?.state === "completed" &&
    highspeedMeta?.savedDurationMs !== undefined &&
    highspeedMeta.savedDurationMs > 0
      ? formatConversationWorkDuration(highspeedMeta.savedDurationMs, intl, locale)
      : null;
  const label =
    segment.workStatus?.state === "interrupted"
      ? intl.formatMessage({
          id: topicInterrupted ? "chat.history.topicInterrupted" : "chat.history.stopped",
        })
      : segment.workStatus?.state === "running"
        ? intl.formatMessage({ id: "chat.history.workingFor" }, { duration: durationLabel ?? "" })
        : durationLabel
          ? intl.formatMessage({ id: "chat.history.workedFor" }, { duration: durationLabel })
          : intl.formatMessage({ id: "chat.history.worked" });

  const Status = collapsible ? CollapsibleTrigger : "span";

  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-center justify-between gap-2 border-b",
        highspeed ? "border-icon-purple/30 pb-3 pl-1" : "border-[var(--color-border)]/50 pb-2",
      )}
    >
      <Status
        data-testid={
          collapsible ? testId(TID_CHAT_ASSISTANT_HISTORY_TRIGGER, segment.key) : undefined
        }
        data-history-open={collapsible ? String(open) : undefined}
        className="group/history-message inline-flex max-w-full items-center gap-2 text-left text-ui-base text-foreground-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-input-border-focused)]"
      >
        <span
          className={cn("truncate", highspeed && "font-medium leading-5 text-icon-purple")}
          data-highspeed-duration={highspeed ? "true" : undefined}
        >
          {label}
        </span>
        {collapsible && !segment.assistantHistoryDefaultOpen ? (
          <ChevronRightIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-[var(--color-foreground-subtlest)] opacity-70 transition-transform",
              open ? "rotate-90" : "rotate-0",
            )}
          />
        ) : null}
      </Status>
      {highspeed ? (
        <div className="ml-auto flex shrink-0 items-center gap-2 text-icon-purple">
          {savedDurationLabel ? (
            <span className="text-ui-sm font-medium leading-4" data-highspeed-saved-duration="true">
              {intl.formatMessage(
                { id: "chat.highspeed.savedDuration" },
                { duration: savedDurationLabel },
              )}
            </span>
          ) : null}
          <span
            className="rounded-full bg-hover px-2 py-0.5 text-ui-sm leading-4"
            data-highspeed-status-tag="true"
          >
            {intl.formatMessage({ id: "chat.highspeed.statusTag" })}
          </span>
        </div>
      ) : null}
    </div>
  );
}

interface GroupIdentity<T> {
  items: readonly T[];
  keys: string[];
  nextId: number;
}

function useContinuousGroupKeys<T>(
  items: readonly T[],
  describe: (item: T) => { kind: string; rowIds: readonly number[]; key?: string },
): string[] {
  const reconcile = (previous?: GroupIdentity<T>): GroupIdentity<T> => {
    const previousRows = new Map<number, { kind: string; key: string }>();
    previous?.items.forEach((item, index) => {
      const group = describe(item);
      // Independent rows do not have grouping components; new groups cannot be allowed to inherit the independent row identity by mistake.
      if (group.key !== undefined) return;
      const identity = { kind: group.kind, key: previous.keys[index]! };
      for (const rowId of group.rowIds) previousRows.set(rowId, identity);
    });
    const usedKeys = new Set<string>();
    let nextId = previous?.nextId ?? 0;
    const keys = items.map((item) => {
      const group = describe(item);
      if (group.key !== undefined) return group.key;
      const inherited = group.rowIds
        .map((rowId) => previousRows.get(rowId))
        .find((identity) => identity?.kind === group.kind && !usedKeys.has(identity.key));
      const key = inherited?.key ?? `${group.kind}:${group.rowIds[0]}:${nextId++}`;
      usedKeys.add(key);
      return key;
    });
    return { items, keys, nextId };
  };
  const [previous, setIdentity] = useState(() => reconcile());
  const identity = previous.items === items ? previous : reconcile(previous);
  // The first line will change with the supplementary page, and the right border will change with the append. Both work segments and inner summaries continue their identities based on shared rows;
  // When splitting, the original key is only reused once. Conditional render state lets React submit/discard projections and identities together,
  // Avoid effect flash frames and ref concurrency pollution; each list only holds the identity of the previous version, which is released when the list is uninstalled.
  if (identity !== previous) setIdentity(identity);
  return identity.keys;
}

function ConversationWorkSegmentFlow({
  segment,
  turnRunning,
  sourceCommandIds,
  context,
  onFork,
  onRetry,
  onEdit,
  editWorkspaceRewindAvailability,
  assistantCopyText,
  assistantPreviewCards,
  assistantPreviewCardsAutoOpenKey,
  assistantCodeCommentCards,
  assistantCodeCommentProjectionEnabled,
  canForkLatestAssistant,
  canRetryLatestAssistant,
  highspeed,
  highspeedMeta,
}: {
  segment: ConversationTurnWorkSegment;
  turnRunning: boolean;
  sourceCommandIds: readonly string[];
  context: ConversationRowRenderContext;
  onFork?: (target: ConversationRowTarget) => void;
  onRetry?: (target: ConversationRowTarget) => void;
  onEdit?: ConversationTurnGroupProps["onEdit"];
  editWorkspaceRewindAvailability: EditWorkspaceRewindAvailability;
  assistantCopyText?: string;
  assistantPreviewCards: AssistantPreviewCard[];
  assistantPreviewCardsAutoOpenKey?: string;
  assistantCodeCommentCards: AssistantCodeCommentCard[];
  assistantCodeCommentProjectionEnabled: boolean;
  canForkLatestAssistant: boolean;
  canRetryLatestAssistant: boolean;
  highspeed: boolean;
  highspeedMeta?: HighspeedMessageMeta;
}) {
  // The outer process storage is independently controlled by the work section and cannot be hidden or forced to expand by internal tool groups.
  const [historyOpen, setHistoryOpen] = useState(segment.assistantHistoryDefaultOpen);
  const flowItemKeys = useContinuousGroupKeys(segment.flowItems, (item) =>
    item.kind === "userInput" || item.kind === "assistantText"
      ? { kind: item.kind, rowIds: [item.row.rowId], key: `${item.kind}:${item.row.rowId}` }
      : { kind: item.kind, rowIds: item.rows.map((row) => row.rowId) },
  );
  useEffect(() => {
    setHistoryOpen(segment.assistantHistoryDefaultOpen);
  }, [segment.assistantHistoryDefaultOpen, segment.key]);

  // When restoring outer storage, the deduplication conditions of staging were overridden, causing the Working title and ChatLoading to be displayed at the same time.
  // During the entire run, only the loading prompt is retained, and the process content is expanded; the internal tool groups still independently manage their own storage.
  const shouldShowHistoryStatus =
    !turnRunning && segment.workStatus !== undefined && segment.workStatus.state !== "running";
  const firstAssistantFlowItemIndex = segment.flowItems.findIndex(
    (item) => item.kind !== "userInput",
  );
  let historyChunkIndex = 0;
  const open = turnRunning || segment.assistantHistoryDefaultOpen || historyOpen;

  return (
    <Collapsible
      open={open}
      onOpenChange={turnRunning || segment.assistantHistoryDefaultOpen ? undefined : setHistoryOpen}
      // The outer flex gap does not belong to the content height measured by Radix. After it is collapsed to 0, it will
      // The last frame with display:none is 20px less. Ordinary brothers use outer margins to maintain the original box model, history
      // The spacing is put into the animation layer.
      className="history-message flex flex-col [&>*+*:not([data-slot='collapsible-content'])]:mt-5"
    >
      {segment.flowItems.map((item, index) => {
        const showHistoryStatus = shouldShowHistoryStatus && index === firstAssistantFlowItemIndex;
        let content: React.ReactNode;

        if (item.kind === "userInput") {
          const userRow = (
            <ConversationTurnRow
              row={item.row}
              context={context}
              onEdit={item.row.actions?.canEdit === true ? onEdit : undefined}
              editWorkspaceRewindAvailability={editWorkspaceRewindAvailability}
            />
          );
          content = userRow;
        } else if (item.kind === "assistantHistory") {
          const chunkKey =
            historyChunkIndex === 0 ? segment.key : `${segment.key}:chunk-${historyChunkIndex}`;
          historyChunkIndex += 1;
          content = (
            <ConversationAssistantWorkItems
              rows={item.rows}
              context={context}
              assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
              historyContainer={{ chunkKey, open }}
            />
          );
        } else if (item.kind === "assistantText") {
          content = (
            <ConversationTurnRow
              row={item.row}
              context={context}
              onFork={item.latest && canForkLatestAssistant ? onFork : undefined}
              onRetry={item.latest && canRetryLatestAssistant ? onRetry : undefined}
              hideAssistantActions={!item.latest}
              deferAssistantActions={item.latest}
              assistantCopyText={item.latest ? assistantCopyText : undefined}
              assistantPreviewCards={item.latest ? assistantPreviewCards : undefined}
              assistantPreviewCardsAutoOpenKey={
                item.latest ? assistantPreviewCardsAutoOpenKey : undefined
              }
              assistantCodeCommentCards={item.latest ? assistantCodeCommentCards : undefined}
              assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
            />
          );
        } else {
          content = (
            <ConversationAssistantWorkItems
              rows={item.rows}
              context={context}
              assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
            />
          );
        }

        return (
          <Fragment key={flowItemKeys[index]}>
            {showHistoryStatus ? (
              <AssistantHistoryStatus
                segment={segment}
                open={open}
                highspeed={highspeed}
                highspeedMeta={highspeedMeta}
                sourceCommandIds={sourceCommandIds}
              />
            ) : null}
            {content}
          </Fragment>
        );
      })}
      {shouldShowHistoryStatus && firstAssistantFlowItemIndex < 0 ? (
        <AssistantHistoryStatus
          segment={segment}
          sourceCommandIds={sourceCommandIds}
          open={open}
          highspeed={highspeed}
          highspeedMeta={highspeedMeta}
        />
      ) : null}
    </Collapsible>
  );
}

function ConversationTurnFlow({
  unit,
  apiRetry,
  context,
  onFork,
  onRetry,
  onEdit,
  editWorkspaceRewindAvailability,
  assistantCopyText,
  assistantCodeCommentCards,
  assistantCodeCommentProjectionEnabled,
  assistantPreviewCardsAutoOpenKey,
  highspeed,
  highspeedMeta,
}: {
  unit: ConversationTurnRenderUnit;
  apiRetry: ApiRetryState | null;
  context: ConversationRowRenderContext;
  onFork?: (target: ConversationRowTarget) => void;
  onRetry?: (target: ConversationRowTarget) => void;
  onEdit?: ConversationTurnGroupProps["onEdit"];
  editWorkspaceRewindAvailability: EditWorkspaceRewindAvailability;
  assistantCopyText?: string;
  assistantCodeCommentCards: AssistantCodeCommentCard[];
  assistantCodeCommentProjectionEnabled: boolean;
  assistantPreviewCardsAutoOpenKey?: string;
  highspeed: boolean;
  highspeedMeta?: HighspeedMessageMeta;
}) {
  // Product semantics: visible text or tools does not mean that the main round has ended; ChatLoading follows the last round
  // Running lifecycle, but exclusive progress feedback from the interactive UI while waiting for user answer/authorization.
  const showLoading = shouldShowTurnChatLoading({
    blockedByActiveWork: context.chatLoadingBlockedByActiveWork === true,
    blockedByInteraction: context.chatLoadingBlockedByInteraction === true,
    isLastTurn: unit.isLastTurn,
    isRunning: unit.isRunning,
    rows: unit.assistantWorkRows,
  });
  const assistantPreviewCards = useAssistantPreviewCardsForAssistantTextRow({
    row: unit.latestAssistantTextRow,
    assistantTextRows: unit.assistantTextRows,
    latestAssistantTextRow: unit.latestAssistantTextRow,
    workspacePath: context.workspacePath,
    workspaceHomePath: context.workspaceHomePath,
    compactForRemoteControl: context.compactForRemoteControl,
    fileChangesTarget: unit.header?.entityId
      ? { rowId: unit.header.rowId, entityId: unit.header.entityId }
      : null,
    fileChangesState: unit.header?.fileChanges?.state,
    fetchFileChanges: context.fetchFileChanges,
  });

  if (unit.timelineOnly) {
    return (
      <div className="flex flex-col gap-2">
        <ConversationAssistantWorkItems
          rows={unit.assistantWorkRows}
          context={context}
          assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
        />
        <TurnChatLoadingSlot
          apiRetry={apiRetry}
          eligible={showLoading}
          initialElapsedMs={unit.workStatus?.durationMs ?? 0}
        />
      </div>
    );
  }

  const projectedWorkSegments = unit.workSegments ?? [];
  const workSegments: ConversationTurnWorkSegment[] =
    projectedWorkSegments.length > 0
      ? projectedWorkSegments.length === 1
        ? [
            {
              ...projectedWorkSegments[0]!,
              // Compatibility still directly constructs/overwrites the caller of the old render unit; the real guide does not take this branch for multiple sections.
              assistantHistoryDefaultOpen: unit.assistantHistoryDefaultOpen,
            },
          ]
        : projectedWorkSegments
      : [
          {
            key: unit.key,
            flowItems: unit.flowItems,
            assistantWorkRows: unit.assistantWorkRows,
            assistantHistoryRows: unit.assistantHistoryRows,
            assistantFollowingRows: unit.assistantFollowingRows,
            assistantHistoryDefaultOpen: unit.assistantHistoryDefaultOpen,
            ...(unit.workStatus ? { workStatus: unit.workStatus } : {}),
          },
        ];
  if (
    workSegments.every(
      (segment) => segment.flowItems.length === 0 && segment.workStatus === undefined,
    ) &&
    !showLoading
  ) {
    return null;
  }

  const latestAssistantTextRow = unit.latestAssistantTextRow;
  const canRetryLatestAssistant = latestAssistantTextRow?.actions?.canRetry === true;
  const canForkLatestAssistant = latestAssistantTextRow?.actions?.canFork === true;

  // Even if the complete row order of the guide is restored, all history chunks cannot share the same
  // Collapsible. The accepted guide is now delimited by CLI workSegments, and each segment component maintains its own folded state.
  return (
    <div className="flex flex-col gap-5 [&>[data-pixcode-chat-loading-slot]:not(:first-child)]:-mt-2">
      {workSegments.map((segment) => (
        <ConversationWorkSegmentFlow
          key={segment.key}
          segment={segment}
          turnRunning={unit.isRunning}
          sourceCommandIds={[
            ...segment.flowItems.flatMap((item) =>
              item.kind === "userInput" && item.row.sourceCommandId
                ? [item.row.sourceCommandId]
                : [],
            ),
            ...(segment === workSegments[0] && unit.header?.sourceCommandId
              ? [unit.header.sourceCommandId]
              : []),
          ]}
          context={context}
          onFork={onFork}
          onRetry={onRetry}
          onEdit={onEdit}
          editWorkspaceRewindAvailability={editWorkspaceRewindAvailability}
          assistantCopyText={assistantCopyText}
          assistantPreviewCards={assistantPreviewCards}
          assistantPreviewCardsAutoOpenKey={assistantPreviewCardsAutoOpenKey}
          assistantCodeCommentCards={assistantCodeCommentCards}
          assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
          canForkLatestAssistant={canForkLatestAssistant}
          canRetryLatestAssistant={canRetryLatestAssistant}
          highspeed={highspeed}
          highspeedMeta={highspeedMeta}
        />
      ))}
      <TurnChatLoadingSlot
        apiRetry={apiRetry}
        eligible={showLoading}
        initialElapsedMs={unit.workStatus?.durationMs ?? 0}
      />
    </div>
  );
}

/**
 * A whitelist of sources that can support the rendering of the "background result header".
 *
 * This is deliberately still a whitelist rather than a direct trust schema: `originMeta` is optional on userInputRow,
 * The fourth value may still appear across versions, and the unseen source cannot get the appropriate title semantics and returns to the ordinary assistant.
 * Branching is better than lying about a title.
 *
 * The `backgroundSource` of workflow run is `"workflow"` (CLI side
 * `background-tasks.ts` is reported in the final state of CreateWorkflow, the title is cast by `workflowTaskSubject`),
 * It was originally outside the whitelist, so after a run was completed, the round of** had no title and was reduced to an ordinary one folded by working hours.
 * assistant paragraph** - background result grouping disappears entirely. The title does not need to be localized: it is given by the CLI authority,
 * bash/subagent also transmits directly.
 */
const BACKGROUND_RESULT_TITLE_SOURCES: ReadonlySet<string> = new Set([
  "bash",
  "subagent",
  "workflow",
]);

function resolveBackgroundResultTitle(unit: ConversationTurnRenderUnit): string | undefined {
  if (unit.header?.origin !== "backgroundResult") return undefined;
  const originMeta = unit.header.originMeta;
  if (!originMeta?.workId.trim() || !originMeta.title.trim()) return undefined;
  if (!BACKGROUND_RESULT_TITLE_SOURCES.has(originMeta.backgroundSource)) {
    return undefined;
  }
  return originMeta.title.trim();
}

/**
 * Whether the round starts with a workflow notification card (ToolLayout row).
 *
 * Used in two places: `ConversationBackgroundResultWork` determines whether to render the notification row or the bare title row; the wheel container determines whether
 * Remove wheel crown `pt-14`. There is no visible user row in the background result wheel, and the notification card is the first node in the wheel - if it is retained as usual
 * For padding on the top of the wheel, there will be a blank space of 56px + the previous round pb-5, a total of about 76px, above the card, which is deemed redundant by the user.
 */
function resolveWorkflowNotification(
  unit: ConversationTurnRenderUnit,
): WorkflowRowNotification | undefined {
  if (unit.header?.origin !== "backgroundResult") return undefined;
  return workflowRowNotification(unit.header.originMeta);
}

function ConversationBackgroundResultWork({
  unit,
  apiRetry,
  context,
  onFork,
  onRetry,
  title,
  assistantCopyText,
  assistantCodeCommentCards,
  assistantCodeCommentProjectionEnabled,
  assistantPreviewCardsAutoOpenKey,
}: {
  unit: ConversationTurnRenderUnit;
  apiRetry: ApiRetryState | null;
  context: ConversationRowRenderContext;
  onFork?: (target: ConversationRowTarget) => void;
  onRetry?: (target: ConversationRowTarget) => void;
  title: string;
  assistantCopyText?: string;
  assistantCodeCommentCards: AssistantCodeCommentCard[];
  assistantCodeCommentProjectionEnabled: boolean;
  assistantPreviewCardsAutoOpenKey?: string;
}) {
  const [historyOpen, setHistoryOpen] = useState(unit.assistantHistoryDefaultOpen);
  useEffect(() => {
    setHistoryOpen(unit.assistantHistoryDefaultOpen);
  }, [unit.assistantHistoryDefaultOpen, unit.key]);
  const open =
    !unit.workStatus || unit.isRunning || unit.assistantHistoryDefaultOpen || historyOpen;
  const historySegment: ConversationTurnWorkSegment = {
    key: unit.key,
    flowItems: unit.flowItems,
    assistantWorkRows: unit.assistantWorkRows,
    assistantHistoryRows: unit.assistantHistoryRows,
    assistantFollowingRows: unit.assistantFollowingRows,
    assistantHistoryDefaultOpen: unit.assistantHistoryDefaultOpen,
    ...(unit.workStatus ? { workStatus: unit.workStatus } : {}),
  };
  // The background notification may have results, but the main model has no visible process; the original empty container still occupies the outer gap.
  // Clicking to collapse will jump 20px when display:none is used. The portal and the content share the same visible work item projection.
  const historyItems = useConversationAssistantWorkItems(unit.assistantHistoryRows, context);
  const hasHistory = historyItems.length > 0;
  const hasFollowing = unit.assistantFollowingRows.length > 0;
  const showLoading = shouldShowTurnChatLoading({
    blockedByActiveWork: context.chatLoadingBlockedByActiveWork === true,
    blockedByInteraction: context.chatLoadingBlockedByInteraction === true,
    isLastTurn: unit.isLastTurn,
    isRunning: unit.isRunning,
    rows: unit.assistantWorkRows,
  });
  const latestAssistantTextRow = unit.latestAssistantTextRow;
  const assistantPreviewCards = useAssistantPreviewCardsForAssistantTextRow({
    row: latestAssistantTextRow,
    assistantTextRows: unit.assistantTextRows,
    latestAssistantTextRow,
    workspacePath: context.workspacePath,
    workspaceHomePath: context.workspaceHomePath,
    compactForRemoteControl: context.compactForRemoteControl,
    fileChangesTarget: unit.header?.entityId
      ? { rowId: unit.header.rowId, entityId: unit.header.entityId }
      : null,
    fileChangesState: unit.header?.fileChanges?.state,
    fetchFileChanges: context.fetchFileChanges,
  });

  // The background wake-up round uses the same completion state folding as the normal reply; only the time taken for this wake-up round is counted.
  //
  // When the workflow notification of workflow run has a structured payload, the notification line of the existing tool card syntax is changed to be rendered (replacing the bare title line);
  // Payload absent (batch wheel, old transcript, bash/subagent) → return header row as is.
  const workflowNotification = resolveWorkflowNotification(unit);
  const workflowRunId = unit.header?.originMeta?.workId;
  // Open the run details: host injects onOpenWorkflowRun + and clicks only when the toolCallId is found; when cold recovery cannot be found
  // Links are not rendered within the expanded body. toolCallId uses the projection/journal lookup table, which is the same opening path as the CreateWorkflow tool card.
  const workflowRunSummary =
    workflowNotification && workflowRunId
      ? context.workflowRunByRunId?.get(workflowRunId)
      : undefined;
  const openWorkflowRun =
    workflowNotification &&
    workflowRunId &&
    context.onOpenWorkflowRun &&
    context.sessionId &&
    workflowRunSummary?.toolCallId
      ? () =>
          context.onOpenWorkflowRun?.({
            parentSessionId: context.sessionId!,
            toolCallId: workflowRunSummary.toolCallId!,
            runId: workflowRunId,
            workflowName: title,
          })
      : undefined;
  const workflowPendingQids =
    workflowNotification && workflowRunId
      ? context.workflowRunPendingQuestionsByRunId?.get(workflowRunId)
      : undefined;
  // Product chip → View full size tab. The door is one level looser than `openWorkflowRun`: the product tab only requires
  // (parentSessionId, runId, artifactId), **no need** toolCallId - it does not draw a cause and effect diagram, so there is no need
  // Back to that CreateWorkflow tool line. After cold recovery, the notification row of toolCallId cannot be found, so the product can still be opened.
  const openWorkflowArtifact =
    workflowNotification && workflowRunId && context.onOpenWorkflowArtifact && context.sessionId
      ? (artifactId: string) => {
          // The `contentType` in the payload (only the final notification has a product list): the host determines the html product based on it
          // Directly open the browser tab or open the product tab, so bring it with you if you can. The payload intentionally does not include `sourcePath`
          // (Status frame volume), check the journal to make up for it when the host is absent.
          const contentType =
            workflowNotification.kind === "terminal"
              ? workflowNotification.artifacts?.find((candidate) => candidate.id === artifactId)
                  ?.contentType
              : undefined;
          context.onOpenWorkflowArtifact?.({
            parentSessionId: context.sessionId!,
            runId: workflowRunId,
            artifactId,
            ...(contentType === undefined ? {} : { contentType }),
          });
        }
      : undefined;

  return (
    <Collapsible
      open={open}
      onOpenChange={hasHistory ? setHistoryOpen : undefined}
      // Consistent with the normal working section, the historical gap enters the animation layer to avoid deleting the flex gap after closing the last frame.
      className="history-message flex flex-col [&>*+*:not([data-slot='collapsible-content'])]:mt-5 [&>[data-pixcode-chat-loading-slot]:not(:first-child)]:mt-3"
    >
      {!unit.isRunning && unit.workStatus ? (
        <AssistantHistoryStatus
          segment={historySegment}
          collapsible={hasHistory}
          open={open}
          highspeed={false}
          sourceCommandIds={unit.header?.sourceCommandId ? [unit.header.sourceCommandId] : []}
        />
      ) : null}
      {workflowNotification ? (
        <WorkflowNotificationToolRow
          notification={workflowNotification}
          runName={title}
          testIdKey={unit.key}
          theme={context.theme}
          onOpenRun={openWorkflowRun}
          onOpenArtifact={openWorkflowArtifact}
          pendingQids={workflowPendingQids}
          // The three states of the blank row (docs/dynamic-workflow/transcript-and-notifications.md "The hole row's live state"):
          // run will pass its blank list in the live projection (may be empty = completed / not recorded), if not present, it will be undefined → neutral word.
          holes={
            workflowRunSummary?.run === undefined ? undefined : (workflowRunSummary.run.holes ?? [])
          }
        />
      ) : (
        <div className="flex w-full">
          <div
            data-testid={testId(TID_CHAT_BACKGROUND_RESULT_TITLE, unit.key)}
            className="min-w-0 whitespace-pre-wrap break-words text-left text-ui-base text-[var(--color-foreground-subtle)]"
          >
            {title}
          </div>
        </div>
      )}
      <ConversationAssistantWorkContent
        items={historyItems}
        context={context}
        assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
        historyContainer={{ chunkKey: unit.key, open }}
      />
      {latestAssistantTextRow ? (
        <ConversationTurnRow
          key={`${latestAssistantTextRow.rowId}:${latestAssistantTextRow.entityId ?? ""}`}
          row={latestAssistantTextRow}
          context={context}
          onFork={latestAssistantTextRow.actions?.canFork === true ? onFork : undefined}
          onRetry={latestAssistantTextRow.actions?.canRetry === true ? onRetry : undefined}
          deferAssistantActions
          assistantCopyText={assistantCopyText}
          assistantPreviewCards={assistantPreviewCards}
          assistantPreviewCardsAutoOpenKey={assistantPreviewCardsAutoOpenKey}
          assistantCodeCommentCards={assistantCodeCommentCards}
          assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
        />
      ) : null}
      {hasFollowing ? (
        <ConversationAssistantWorkItems
          rows={unit.assistantFollowingRows}
          context={context}
          assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
        />
      ) : null}
      <TurnChatLoadingSlot
        apiRetry={apiRetry}
        eligible={showLoading}
        initialElapsedMs={unit.workStatus?.durationMs ?? 0}
      />
    </Collapsible>
  );
}

function ConversationTurnGroupImpl({
  unit,
  nowMs = Date.now(),
  apiRetry = null,
  context,
  onFork,
  onRetry,
  onFeedbackChange,
  onEdit,
}: ConversationTurnGroupProps) {
  const isOfficeMode = useIsOfficeMode();
  const { intl } = usePixCodeIntl();
  const visibleUserRows = useMemo(() => unit.visibleUserInputs, [unit.visibleUserInputs]);
  const sourceCommandId = unit.header?.sourceCommandId ?? visibleUserRows[0]?.sourceCommandId;
  const selectHighspeed = useShallow(getHighspeedTurnDependencies);
  const highspeedState = useSyncExternalStore(
    subscribeHighspeedTurns,
    () => selectHighspeed(sourceCommandId),
    () => selectHighspeed(sourceCommandId),
  );
  const highspeedTurn = getHighspeedTurnByCommandId(sourceCommandId);
  // Bug root cause: Historical markers only relied on Renderer memory in the past; records were unavailable after card expiration or cold recovery.
  // Even if the transcript has persisted highspeed metadata, accelerated output will be rendered into normal work hours.
  const isHighspeed = highspeedTurn !== null || visibleUserRows.some((row) => row.highspeed);
  const highspeedExpiresAt = Math.max(
    highspeedTurn?.card.expiresAt ?? Number.NEGATIVE_INFINITY,
    ...visibleUserRows.flatMap((row) => (row.highspeed ? [row.highspeed.expiresAt] : [])),
  );
  // Root cause of the bug: Purple streamer used to only see "Highspeed was used in this round", and the metadata will still be retained after the card expires.
  // Causes Tools that are still executing during the fallback phase to be permanently colored purple. Runtime styles must also obey the card validity period.
  const showHighspeedAnimatedGradient = isHighspeed && unit.isRunning && highspeedExpiresAt > nowMs;
  // Even if the completion statistics arrive first due to the replayable event, you must wait for the entire round to stop generating before you can enter the UI.
  const highspeedMeta = unit.isRunning
    ? undefined
    : visibleUserRows.find((row) => row.highspeed)?.highspeed;
  const highspeedShareTarget = useMemo(() => {
    let target: { cardId: string; metrics: HighspeedShareMetrics } | null = null;
    if (
      highspeedTurn?.metrics &&
      highspeedTurn.metricsPersistedAt !== undefined &&
      highspeedTurn.metrics.regularTps > 0 &&
      highspeedTurn.metrics.highspeedTps !== undefined &&
      highspeedTurn.metrics.highspeedTps > 0
    ) {
      target = {
        cardId: highspeedTurn.card.cardId,
        metrics: aggregateHighspeedCardMetrics(highspeedTurn.card.cardId),
      };
    } else if (unit.highspeedOutputFooterTarget) {
      target = unit.highspeedOutputFooterTarget;
    } else if (
      highspeedMeta?.outputTokens !== undefined &&
      highspeedMeta.outputTokens > 0 &&
      highspeedMeta.highspeedTps !== undefined &&
      highspeedMeta.highspeedTps > 0 &&
      highspeedMeta.regularTps !== undefined &&
      highspeedMeta.regularTps > 0
    ) {
      // Reason for the bug: After cold recovery, the Renderer memory record is empty, but the transcript has been persisted and the complete sharing statistics have been persisted;
      // Relying solely on highspeedTurn will permanently disable the visible history sharing button.
      target = {
        cardId: highspeedMeta.cardId,
        metrics: {
          outputTokens: highspeedMeta.outputTokens,
          // The sharing interface does not require durationMs; if it is missing, it only reduces the local time consumption to 0 and does not block sharing.
          durationMs: highspeedMeta.durationMs ?? 0,
          regularTps: highspeedMeta.regularTps,
          highspeedTps: highspeedMeta.highspeedTps,
          ...(highspeedMeta.savedDurationMs !== undefined
            ? { savedDurationMs: highspeedMeta.savedDurationMs }
            : {}),
        },
      };
    }
    // Cards and historical logos will continue to be retained, but no sharing entrance will be provided when it does not exceed 1.2x or complete time-consuming data is missing.
    return target && isHighspeedShareEligible(target.metrics) ? target : null;
  }, [highspeedMeta, highspeedTurn, highspeedState, unit.highspeedOutputFooterTarget]);
  const [highspeedShareDialogOpen, setHighspeedShareDialogOpen] = useState(false);
  const firstReasoningRowId = useMemo(
    () => unit.assistantWorkRows.find((row) => row.kind === "reasoning")?.rowId,
    [unit.assistantWorkRows],
  );
  const assistantRowContext = useMemo<ConversationRowRenderContext>(
    () => ({
      ...context,
      ...(firstReasoningRowId !== undefined
        ? { messageStreamFirstReasoningRowId: firstReasoningRowId }
        : {}),
    }),
    [context, firstReasoningRowId],
  );
  const latestAssistantTextRow = unit.latestAssistantTextRow;
  const assistantPreviewPptxAutoOpenTarget = context.assistantPreviewPptxAutoOpenTarget;
  const codeCommentCardsEnabled = useAssistantCodeCommentFeatureEnabled();
  const assistantCodeCommentProjectionEnabled =
    codeCommentCardsEnabled &&
    (unit.isRunning ||
      latestAssistantTextRow?.state === "complete" ||
      latestAssistantTextRow?.state === "interrupted");
  // Performance: All consumers of copyText are stuck in the final state - inline actions require row.state === "complete"
  // (ConversationRowView), the tail actions of canRenderAssistantActions also require complete.
  // It is calculated during streaming that no one has read it, but resolveAssistantCopyText wants to merge the entire round of text,
  // The following projectAssistantCodeComments will have to scan the full text again, running in vain every 30ms.
  // Use latestAssistantTextRow.state instead of unit.isRunning as criterion: the round may still be running
  // (The model is adjusting the tool after finishing speaking), but the latest text line has been finalized, and copyText must still be available at that time.
  const assistantTextTerminal =
    latestAssistantTextRow?.state === "complete" || latestAssistantTextRow?.state === "interrupted";
  const assistantRawCopyText = useMemo(
    () => (assistantTextTerminal ? resolveAssistantCopyText(unit) : undefined),
    [
      assistantTextTerminal,
      unit.assistantTextRows,
      unit.assistantWorkRows,
      unit.latestAssistantTextRow,
    ],
  );
  const assistantFileSummaryText = useMemo(
    () => unit.assistantTextRows.map((row) => row.text).join("\n\n"),
    [unit.assistantTextRows],
  );
  const assistantCopyText = useMemo(
    () =>
      assistantCodeCommentProjectionEnabled && assistantRawCopyText !== undefined
        ? projectAssistantCodeComments(assistantRawCopyText, {
            streaming: unit.isRunning,
          }).visibleText
        : assistantRawCopyText,
    [assistantRawCopyText, assistantCodeCommentProjectionEnabled, unit.isRunning],
  );
  const assistantCodeCommentCards = useMemo(
    () =>
      codeCommentCardsEnabled &&
      assistantRawCopyText !== undefined &&
      // The card is consistent with the preview card of pixcode-file-citation: only the main text is projected during streaming,
      // Only the final state row generates cards to avoid running cards appearing first and then being rolled back due to model continuation.
      (latestAssistantTextRow?.state === "complete" ||
        latestAssistantTextRow?.state === "interrupted")
        ? buildAssistantCodeCommentCards(assistantRawCopyText, context.workspacePath, 50, {
            homePath: context.workspaceHomePath,
          })
        : [],
    [
      assistantRawCopyText,
      codeCommentCardsEnabled,
      context.workspaceHomePath,
      context.workspacePath,
      latestAssistantTextRow?.state,
    ],
  );
  const cronAutomationTurnCards = useMemo(
    () => (unit.isRunning ? [] : resolveCronAutomationTurnCards(unit.assistantWorkRows)),
    [unit.assistantWorkRows, unit.isRunning],
  );
  // The tool summary is shown above; the run card below is displayed immediately after connecting to run and cannot wait for the main agent to reply.
  // The dependent join table is kept updated in real time and is deduplicated by the parser by runId. direct start wheel
  // The run card also comes from here: there is no user bubble, no assistant content in that round, the run card is all it shows.
  const workflowRunByToolCallId = context.workflowRunByToolCallId;
  const workflowRunByRunId = context.workflowRunByRunId;
  const workflowGraphByToolCallId = context.workflowGraphByToolCallId;
  const workflowFillGraphByRunId = context.workflowFillGraphByRunId;
  const workflowTurnDigests = useMemo(
    () =>
      resolveWorkflowTurnDigests(unit, {
        byToolCallId: workflowRunByToolCallId,
        byRunId: workflowRunByRunId,
        graphByToolCallId: workflowGraphByToolCallId,
        fillGraphByRunId: workflowFillGraphByRunId,
      }),
    [
      unit,
      workflowFillGraphByRunId,
      workflowGraphByToolCallId,
      workflowRunByRunId,
      workflowRunByToolCallId,
    ],
  );
  // Completion card: In the round when the main agent digests the completed notification, the card is dropped at the end of the round.
  // The same door (end of wheel); the connection only recognizes byRunId - there is no CreateWorkflow row in the notification wheel and can be connected by toolCallId.
  const workflowTurnCompletion = useMemo(
    () =>
      unit.isRunning
        ? undefined
        : resolveWorkflowTurnCompletion(unit.header, { byRunId: workflowRunByRunId }),
    [unit.header, unit.isRunning, workflowRunByRunId],
  );
  const offPeakTurnCards = useMemo(
    () => (unit.isRunning ? [] : resolveOffPeakTurnCards(unit.assistantWorkRows)),
    [unit.assistantWorkRows, unit.isRunning],
  );
  const canRenderAssistantActions =
    !unit.timelineOnly &&
    latestAssistantTextRow?.state === "complete" &&
    assistantCopyText !== undefined;
  // The runtime turnId is not the same as the product turn ID; use the command on the CLI line to attribute the associated delivery, including the header of the clipped input.
  const deliverySourceCommandIds = [
    ...(unit.header?.sourceCommandId ? [unit.header.sourceCommandId] : []),
    ...unit.visibleUserInputs.flatMap((row) => (row.sourceCommandId ? [row.sourceCommandId] : [])),
  ];
  const hasHookActions =
    // Hook action is shared with copy/feedback/fork turn eligibility;
    // timelineOnly maintains the turn (compact/modelChange marker wheel) even with historical legacy
    // didExecute=true Hook row must not expose the icon, otherwise the /compact wheel will be triggered by SessionStart
    // Hook mistakenly displays an unexplainable action bar.
    !unit.timelineOnly &&
    !unit.isRunning &&
    unit.hookInvocations.some((row) => row.executions.some((execution) => execution.didExecute));
  const canRetryLatestAssistant = latestAssistantTextRow?.actions?.canRetry === true;
  const canForkLatestAssistant = latestAssistantTextRow?.actions?.canFork === true;
  const backgroundResultTitle = resolveBackgroundResultTitle(unit);
  const showHighspeedOutputFooter =
    unit.showHighspeedOutputFooter === true && isHighspeed && !unit.timelineOnly && !unit.isRunning;
  const hasAssistantWorkContent = unit.timelineOnly
    ? unit.assistantWorkRows.length > 0
    : unit.assistantWorkRows.length > 0 ||
      unit.workSegments?.some((segment) => segment.workStatus?.state === "running") === true ||
      unit.workStatus?.state === "running";
  const hasAssistantTurnContent =
    hasAssistantWorkContent ||
    Boolean(unit.header?.fileChanges) ||
    canRenderAssistantActions ||
    hasHookActions ||
    showHighspeedOutputFooter ||
    workflowTurnDigests.length > 0;
  const editWorkspaceRewindAvailability = useMemo<EditWorkspaceRewindAvailability>(() => {
    const fileChanges = unit.header?.fileChanges;
    if (!fileChanges || fileChanges.files <= 0) return { enabled: false, reason: "noFiles" };
    if (fileChanges.state === "reverted") return { enabled: false, reason: "reverted" };
    if (unit.isRunning) return { enabled: false, reason: "running" };
    // Row-level canRewindFiles does not contain session lock; pane will only issue file revocation callback (SessionPane) when the lock is closed.
    // workspaceFileRewindEnabled), edit and undo the file and the undo button of the file summary share this door.
    if (unit.header?.actions?.canRewindFiles !== true || !context.applyFileRewind) {
      return { enabled: false, reason: "unavailable" };
    }
    return { enabled: true, reason: "available" };
  }, [
    context.applyFileRewind,
    unit.header?.actions?.canRewindFiles,
    unit.header?.fileChanges,
    unit.isRunning,
  ]);

  // The round at the beginning of the workflow notification card removes the round top padding: the card is only pasted with a regular in-flow spacing of pb-5.
  const startsWithWorkflowNotificationCard =
    backgroundResultTitle !== undefined && resolveWorkflowNotification(unit) !== undefined;
  // Two other sources of the same rule: the hub direct launch wheel and the configuration wheel (docs/dynamic-workflow/presentation.md
  // "The run card"). Their user lines are specification sentences written to the model, which conversationTurnRenderUnits will trim.
  // The line "Settings Adjusted" becomes the first node in the wheel.
  //
  // Bug root cause: `pt-14` is a breath left for the user's bubble, but the criterion has always been "whether there is a wheel" rather than "whether there is a bubble";
  // Without bubbles, this 56px is stacked with a round of pb-5, leaving about 76px of white space above the line (the setting round always falls in the middle of the dialogue, where it is most conspicuous).
  // After the status entry is moved to the input box, Timeline no longer provides top avoidance; first-round user bubbles must also retain pt-14.
  const startsWithoutUserBubble =
    startsWithWorkflowNotificationCard || unit.workflowLaunch !== undefined;

  // Performance: Context changes will bypass all downstream memo bailouts, so the provider's value must remain reference-stable.
  // Previously, this was an inline object literal, which changed its identity every streaming frame (a frame of 30ms on the desktop).
  // As a result, each completed tool card in the current round is followed by a re-render summary line, but none of their props have actually changed.
  // tailRowId is the original value of rowId, taskRunning is Boolean, and the identity of value remains unchanged when the semantics remain unchanged.
  const summaryTailRowId = useMemo(
    () => getAssistantSummaryTailRowId(unit.renderRows, assistantRowContext),
    [unit.renderRows, assistantRowContext],
  );
  const summaryGroupBoundary = useMemo(
    () => ({ taskRunning: unit.isRunning, tailRowId: summaryTailRowId }),
    [unit.isRunning, summaryTailRowId],
  );

  return (
    <SummaryGroupBoundaryContext.Provider value={summaryGroupBoundary}>
      <section
        data-turn-id={unit.turnId}
        data-turn-key={unit.key}
        data-highspeed-gradient={showHighspeedAnimatedGradient ? "true" : undefined}
        className={cn(
          "relative mx-auto flex w-full flex-col gap-5 px-4 @md/conversation:px-6 pb-5",
          startsWithoutUserBubble ? "pt-0" : "pt-14",
          showHighspeedAnimatedGradient && "highspeed-animated-gradient-text",
        )}
      >
        {unit.leadingBoundaryRows.map((row) => (
          <ConversationTurnRow
            key={`${row.rowId}:${row.entityId ?? ""}`}
            row={row}
            context={context}
          />
        ))}
        {hasAssistantTurnContent ? (
          // After deferAssistantActions the toolbar is moved to the file summary,
          // Previously, the hover group only covered the toolbar itself, so it had to be hovered to the invisible button position before it appeared.
          // Here, put the assistant work, summary and toolbar into the same hover container and align them with the old version.
          <div className="group/assistant-turn flex w-full flex-col gap-5">
            {backgroundResultTitle ? (
              <>
                {visibleUserRows.map((row) => (
                  <ConversationTurnRow
                    key={`${row.rowId}:${row.entityId ?? ""}`}
                    row={row}
                    context={context}
                    onEdit={row.actions?.canEdit === true ? onEdit : undefined}
                    editWorkspaceRewindAvailability={editWorkspaceRewindAvailability}
                  />
                ))}
                <ConversationBackgroundResultWork
                  unit={unit}
                  apiRetry={apiRetry}
                  context={assistantRowContext}
                  onFork={canForkLatestAssistant ? onFork : undefined}
                  onRetry={onRetry}
                  title={backgroundResultTitle}
                  assistantCopyText={assistantCopyText}
                  assistantCodeCommentCards={assistantCodeCommentCards}
                  assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
                  assistantPreviewCardsAutoOpenKey={
                    assistantPreviewPptxAutoOpenTarget?.turnId === unit.turnId
                      ? assistantPreviewPptxAutoOpenTarget.key
                      : undefined
                  }
                />
              </>
            ) : (
              <ConversationTurnFlow
                unit={unit}
                apiRetry={apiRetry}
                context={assistantRowContext}
                onFork={canForkLatestAssistant ? onFork : undefined}
                onRetry={onRetry}
                onEdit={onEdit}
                editWorkspaceRewindAvailability={editWorkspaceRewindAvailability}
                assistantCopyText={assistantCopyText}
                assistantCodeCommentCards={assistantCodeCommentCards}
                assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
                highspeed={isHighspeed}
                highspeedMeta={highspeedMeta}
                assistantPreviewCardsAutoOpenKey={
                  assistantPreviewPptxAutoOpenTarget?.turnId === unit.turnId
                    ? assistantPreviewPptxAutoOpenTarget.key
                    : undefined
                }
              />
            )}
            {/* Completion card: What did the run digested in this round do and how much did it cost, followed by the last paragraph of text. */}
            {workflowTurnCompletion === undefined ? null : (
              <ConversationWorkflowCompletion
                completion={workflowTurnCompletion}
                context={context}
                turnKey={unit.key}
              />
            )}
            {/* End-of-Round Summary: The runs left running in this round are ranked after the completion card and before the remaining end-of-round blocks. */}
            <ConversationWorkflowDigests
              context={context}
              digests={workflowTurnDigests}
              turnKey={unit.key}
            />
            {/* Reason for fix: CronCreate/CronUpdate tools themselves are still displayed as normal tool rows; success cards belong to the entire round
              The completed summary of results must wait until the reply is completed before ending with the final text of the assistant. */}
            <CronAutomationTurnCards cards={cronAutomationTurnCards} context={context} />
            <OffPeakTurnCards cards={offPeakTurnCards} context={context} />
            {!isOfficeMode && unit.header?.fileChanges ? (
              <ConversationFileSummaryPanel
                header={unit.header}
                context={context}
                assistantText={assistantFileSummaryText}
              />
            ) : null}
            {unit.browserTurnEndRows.length > 0 ? (
              // Automatically take a screenshot to express the final state of the page at the end of the round; put it in assistant work and it will
              // Interspersed between website preview and file diff summary. It should be the last block of content before the action bar.
              <ConversationAssistantWorkItems
                rows={unit.browserTurnEndRows}
                context={assistantRowContext}
                assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
              />
            ) : null}
            {canRenderAssistantActions && latestAssistantTextRow ? (
              // The file summary is the aggregation result after the entire round is completed; if the toolbar at the end of the round follows
              // The assistant text is rendered inline and will be inserted in front of summary. It reads like summary is not the end of this round.
              <ConversationAssistantTextActions
                rowId={latestAssistantTextRow.rowId}
                entityId={latestAssistantTextRow.entityId}
                text={assistantCopyText}
                createdAt={latestAssistantTextRow.createdAt}
                compactForRemoteControl={context.compactForRemoteControl}
                feedback={readAssistantFeedback(latestAssistantTextRow)}
                sessionId={context.sessionId}
                onFork={canForkLatestAssistant ? onFork : undefined}
                onRetry={canRetryLatestAssistant ? onRetry : undefined}
                onFeedbackChange={onFeedbackChange}
                hookInvocations={unit.hookInvocations}
                turnId={unit.turnId}
                sourceCommandIds={deliverySourceCommandIds}
                sourceMessageId={unit.header?.sourceCommandId}
                className={cn(
                  "flex items-center gap-1",
                  context.compactForRemoteControl
                    ? "opacity-100"
                    : "opacity-0 transition-opacity group-hover/assistant-turn:opacity-100 focus-within:opacity-100 has-[[data-bot-group-delivery]]:opacity-100",
                )}
              />
            ) : (hasHookActions || !unit.isRunning) && !canRenderAssistantActions ? (
              // Conflict merging once connected this header to the else of the Highspeed footer, resulting in duplicate entries for normal replies.
              // Highspeed has no text wheel and loses the entrance; it is only mutually exclusive with the ordinary action bar, and the footer is rendered independently.
              <MessageActions
                className={cn(
                  context.compactForRemoteControl
                    ? "opacity-100"
                    : "opacity-0 transition-opacity group-hover/assistant-turn:opacity-100 focus-within:opacity-100 has-[[data-bot-group-delivery]]:opacity-100",
                )}
              >
                {hasHookActions ? (
                  <ConversationHookDetailsAction rows={unit.hookInvocations} turnId={unit.turnId} />
                ) : null}
                <ConnectedBotGroupDeliveryAction
                  turnId={unit.turnId}
                  sourceCommandIds={deliverySourceCommandIds}
                />
              </MessageActions>
            ) : null}
            {showHighspeedOutputFooter ? (
              <HighspeedOutputFooter
                generatedLabel={intl.formatMessage({ id: "chat.highspeed.generatedBy" })}
                shareLabel={intl.formatMessage({ id: "chat.highspeed.viewAction" })}
                shareAriaLabel={intl.formatMessage({ id: "chat.highspeed.share" })}
                shareEnabled={highspeedShareTarget !== null}
                sharePending={false}
                onShare={() => setHighspeedShareDialogOpen(true)}
              />
            ) : null}
            {highspeedShareTarget ? (
              <HighspeedShareDialog
                metrics={highspeedShareTarget.metrics}
                open={highspeedShareDialogOpen}
                onOpenChange={setHighspeedShareDialogOpen}
              />
            ) : null}
            {unit.assistantTailRows.length > 0 ? (
              // Although turnTailBoundary was previously removed from the work history, it was still rendered within the flow.
              // Make CronCreate, file summary and action bar appear to fall behind the fork dividing line. boundary
              // It must be collected after all turn-local subsidiary UIs before it is the real logical turn end.
              <ConversationAssistantWorkItems
                rows={unit.assistantTailRows}
                context={assistantRowContext}
                assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
              />
            ) : null}
          </div>
        ) : (
          <ConversationTurnFlow
            unit={unit}
            apiRetry={apiRetry}
            context={assistantRowContext}
            onEdit={onEdit}
            editWorkspaceRewindAvailability={editWorkspaceRewindAvailability}
            assistantCopyText={assistantCopyText}
            assistantCodeCommentCards={assistantCodeCommentCards}
            assistantCodeCommentProjectionEnabled={assistantCodeCommentProjectionEnabled}
            highspeed={isHighspeed}
            highspeedMeta={highspeedMeta}
          />
        )}
        {unit.topicPreparations?.length ? (
          <BotTopicPreparation items={unit.topicPreparations} />
        ) : null}
      </section>
    </SummaryGroupBoundaryContext.Provider>
  );
}

export const ConversationTurnGroup = memo(ConversationTurnGroupImpl);
