import { CollapsedChangeSummary } from "@/ToolCallBlocks/renderers.js";
import { SummaryGroupBoundaryContext } from "@/v4/conversationRowContext.js";
import { ConsecutiveSummaryGroup } from "@/ToolCallBlocks/ToolSummaryRow.js";
/* oxlint-disable eslint(max-lines) -- Share's read-only Row/turn presentation shared with Desktop needs to be kept at the same security boundary.
 * Security boundary constraints: This file is directly referenced by the anonymous public sharing page (packages/web/src/share), new dependencies must be considered
 * Exposed page bundle size and running environment without Desktop host (window.pixcode/PlatformProvider/tab store);
 * Desktop-specific capabilities (such as open-with subtree) are always injected by the consumer through components and are not allowed to be statically imported. */
import { ToolPresentation } from "@/ToolCallBlocks/ToolPresentation.js";
import {
  useToolPresentationCapabilities,
  ToolPresentationCapabilitiesProvider,
} from "@/ToolCallBlocks/presentationCapabilities.js";
import { toolCallRowToLegacyNode } from "@/v4/toolCallRowAdapter.js";
import type { ShareToolPresentationPayload } from "@pixcode/shared";
import {
  createContext,
  Fragment,
  memo,
  type ComponentType,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ArchiveIcon,
  ArrowRightLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  GitBranchIcon,
  GoalIcon,
  InfoIcon,
} from "lucide-react";
import {
  conversationShareContentEnvelopeSchema,
  decodeConversationShareContentBlocks,
  type Locale,
} from "@pixcode/shared";
import type {
  ArtifactRow,
  AssistantTextRow,
  ConversationRow,
  ReasoningRow,
  TimelineMarkerRow,
  ToolCallRow,
  UserInputRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import { TID_V4_ROW, testId } from "@pixcode/shared/test-ids";
import type { ModelSelectionView } from "@pixcode/services";
import { resolveProviderLabel } from "@/lib/registryProviderView.js";
import { formatModelChangeLabel } from "@/v4/composer/modelTriggerDisplay.js";
import { MessageResponse, type MessageFileLinkTarget } from "@/components/ai-elements/message.js";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible.js";
import { TooltipProvider } from "@/components/ui/tooltip.js";
import {
  ConversationShareWorkflow,
  hasConversationShareWorkflowDisplay,
} from "@/v4/ConversationShareWorkflow.js";
import { ConversationUserInputBody } from "@/v4/ConversationUserInputBody.js";
import { ConversationUserInputContent } from "@/v4/ConversationUserInputContent.js";
import { PluginReferenceIconProvider } from "@/v4/pluginReferenceIconContext.js";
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
import {
  buildConversationTurnRenderUnits,
  type ConversationTurnRenderUnit,
} from "@/v4/conversationTurnRenderUnits.js";
import type { AssistantWorkRow, ConversationTurnFlowItem } from "@/v4/conversationTurnFlowItems.js";
import type { ConversationTurnWorkSegment } from "@/v4/conversationTurnWorkSegments.js";
import { formatConversationWorkDuration } from "@/v4/conversationWorkDuration.js";
import { normalizeConversationShareMarkdown } from "@/v4/conversationShareMarkdown.js";
import {
  DEFAULT_CODE_PREVIEW_SETTINGS,
  type CodePreviewSettings,
} from "@/lib/codePreviewSettings.js";
import { PixCodeIntlProvider, usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { Theme } from "@/useTheme.js";
import { FileDisplayIcon, resolveFileDisplayDescriptor } from "@/lib/fileDisplay.js";
import { formatAttachmentSize } from "@/lib/chatAttachmentMetadata.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import { isAbsoluteFilePath, joinFilePath } from "@/lib/path.js";
// Only type reference, erased at build time: static import OpenSplitButton will replace its entire open-with subtree
// (platform hooks, tab store, workspace-file-tree/model, editorPreference) enter anonymous
// The page bundle is exposed, so the open action component is instead injected by the Desktop consumer via artifactOpenAction.
import type { OpenSplitButtonTarget } from "@/OpenSplitButton.js";

import { ConversationShareContent } from "@/v4/ConversationShareContent.js";
import { logger } from "@/logger.js";

export interface ConversationShareReadonlyTimelineProps {
  contentBlocks?: readonly unknown[];
  rows: readonly ConversationRow[];
  locale?: Locale;
  theme?: Theme;
  codePreviewSettings?: CodePreviewSettings;
  artifactUrls?: ReadonlyMap<string, string>;
  artifactNames?: ReadonlyMap<string, string>;
  artifactWorkspaceRelativePaths?: ReadonlyMap<string, string>;
  workspacePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  /**
   * The artifact injected on the desktop side opens the action component (the implementation is OpenSplitButton).
   * Publicly shared pages are not uploaded: firstly, the public page does not have the ability to be opened locally, and secondly, to avoid open-with subtrees entering the public page bundle.
   */
  artifactOpenAction?: ConversationShareArtifactOpenAction;
  /**
   * The number of rows that this build does not recognize and has been skipped (see decodeConversationShareRows).
   *
   * >0 displays a neutral prompt at the top of the timeline. Must be reminded: Shared content flows across versions, old client/old landing page
   * When the image encounters a new row kind, it will silently lose a few rows. The user cannot discover it by himself - he will think that the sharer has posted these.
   */
  unsupportedRowCount?: number;
}

/** Injection contract: The "with local open action" component provided on the Desktop side is aligned with the key props of OpenSplitButton. */
export type ConversationShareArtifactOpenAction = ComponentType<{
  target: OpenSplitButtonTarget;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
}>;

interface ReadonlyLabels {
  artifactPreview: string;
  unsupportedRows: string;
}

/** Divider icon (aligns with legacy synthetic-timeline dividers: size-3.5 subtle). */
const MARKER_ARCHIVE_ICON = (
  <ArchiveIcon
    aria-hidden="true"
    className="size-3.5 shrink-0 text-[var(--color-foreground-subtle)]"
  />
);
const MARKER_FORK_ICON = (
  <GitBranchIcon
    aria-hidden="true"
    className="size-3.5 shrink-0 text-[var(--color-foreground-subtle)]"
  />
);
const MARKER_GOAL_ICON = (
  <GoalIcon
    aria-hidden="true"
    className="size-3.5 shrink-0 text-[var(--color-foreground-subtle)]"
  />
);
const MARKER_MODEL_ICON = (
  <ArrowRightLeftIcon
    aria-hidden="true"
    className="size-3.5 shrink-0 text-[var(--color-foreground-subtle)]"
  />
);

/**
 * System mark divider shell: thin horizontal lines on both sides + centered "icon + copywriting" pill, visually aligned with the old version
 * ChatMessage synthetic-timeline dividers (same as fork / compaction / goal).
 * Running (compression/verification in progress) hides icons and copywriting and uses animated-gradient-text streamer (same as the old version).
 */
function MarkerDividerRow({
  rowId,
  markerType,
  markerStatus,
  markerOrigin,
  markerSourceCommandId,
  icon,
  label,
  running = false,
  onClick,
}: {
  rowId: number;
  markerType: TimelineMarkerRow["marker"]["type"];
  markerStatus: string;
  markerOrigin?: string;
  markerSourceCommandId?: string;
  icon: ReactNode;
  label: ReactNode;
  running?: boolean;
  /** If passed in, the entire line can be clicked (fork → jump to the parent session); it is not passed as a static separator line. */
  onClick?: () => void;
}) {
  const clickable = Boolean(onClick);
  const rowClassName =
    "flex w-full items-center gap-3 px-4 py-2 text-ui-base text-[var(--color-foreground-subtle)]";
  const inner = (
    <>
      <div aria-hidden="true" className="h-px min-w-8 flex-1 bg-border/50" />
      <span className="inline-flex min-w-0 shrink items-center justify-center gap-1.5 text-center leading-5">
        {running ? null : icon}
        <span
          className={`min-w-0 break-words${running ? " animated-gradient-text font-medium" : ""}${clickable ? " underline-offset-4 group-hover/marker:underline" : ""}`}
        >
          {label}
        </span>
      </span>
      <div aria-hidden="true" className="h-px min-w-8 flex-1 bg-border/50" />
    </>
  );
  if (onClick) {
    // The entire row of <button> (aligned with the old fork divider): hover becomes brighter + the copy is underlined to indicate clickability.
    return (
      <button
        type="button"
        data-row-id={rowId}
        data-row-kind="timelineMarker"
        data-marker-type={markerType}
        data-status={markerStatus}
        data-origin={markerOrigin}
        data-source-command-id={markerSourceCommandId}
        data-testid={testId(TID_V4_ROW, String(rowId))}
        onClick={onClick}
        className={`group/marker ${rowClassName} text-left transition-colors hover:text-[var(--color-foreground)]`}
      >
        {inner}
      </button>
    );
  }
  return (
    <div
      data-row-id={rowId}
      data-row-kind="timelineMarker"
      data-marker-type={markerType}
      data-status={markerStatus}
      data-origin={markerOrigin}
      data-source-command-id={markerSourceCommandId}
      data-testid={testId(TID_V4_ROW, String(rowId))}
      className={rowClassName}
    >
      {inner}
    </div>
  );
}

/**
 * timelineMarker row rendering: compact/forkNotice/goalVerify/modelChange draws dividers.
 * modelChange visibility = ruling (the rounds actually sent after the switch fall into the separation, including
 * model-only continuation wheel); goalSet/forkCreated has been discontinued in the projection layer (invisible rows are cleared),
 * retryNotice·checkpointRestored has no UI, and the default branch is not rendered.
 *
 * Move this security boundary file from ConversationRowView: the shared read-only page was originally self-drawn with no icon and no from→to
 * Simplified separation line, long-term inconsistency with App dialogue page; both ends share this component, Office mode, model directory, fork jump
 * When the host capability is injected by the caller, this component does not read the store.
 */
export const ConversationTimelineMarkerDivider = memo(function ConversationTimelineMarkerDivider({
  row,
  isOfficeMode = false,
  modelSelectionView = null,
  onNavigateToRow,
}: {
  row: TimelineMarkerRow;
  isOfficeMode?: boolean;
  /** Model directory; read-only pages have no directory, provider name falls back to ID. */
  modelSelectionView?: ModelSelectionView | null;
  /** fork jumps to the parent session; read-only pages are not passed. */
  onNavigateToRow?: (sessionId: string, rowId: number) => void;
}) {
  const { intl } = usePixCodeIntl();
  const marker = row.marker;
  const view = useMemo((): {
    icon: ReactNode;
    label: ReactNode;
    running: boolean;
  } | null => {
    switch (marker.type) {
      case "compact": {
        const running = marker.status === "running";
        const automaticOptimization = isOfficeMode && marker.origin === "auto";
        const scope = automaticOptimization ? "chat.contextOptimization" : "chat.contextCompaction";
        const statusMessage =
          marker.status === "running"
            ? "started"
            : marker.status === "noop"
              ? "skipped"
              : marker.status === "cancelled"
                ? "interrupted"
                : marker.status === "failed"
                  ? "failed"
                  : marker.origin === "auto" && !automaticOptimization
                    ? "completedAuto"
                    : "completed";
        return {
          icon: MARKER_ARCHIVE_ICON,
          label: intl.formatMessage({ id: `${scope}.${statusMessage}` }),
          running,
        };
      }
      case "forkNotice":
        return {
          icon: MARKER_FORK_ICON,
          label: intl.formatMessage({ id: "chat.message.fork.derivedFrom" }),
          running: false,
        };
      case "modelChange": {
        // The marker already carries the complete provider/model tuple, but the old rendering only reads the model.
        // And there is no subscription to the provider snapshot, resulting in no difference in the model with the same name, and the name is not refreshed after the directory is hydrated.
        // This preserves the provider ID fallback and lets existing markers be updated with the catalog.
        const fromProvider = resolveProviderLabel(marker.fromProvider, modelSelectionView);
        const toProvider = resolveProviderLabel(marker.toProvider, modelSelectionView);
        const to = formatModelChangeLabel(marker.toProvider, toProvider, marker.toModel, intl);
        if (marker.fromProvider === undefined || marker.fromModel === undefined) {
          return {
            // source-less represents the model fact used for the first time, not a model switch, so no switch arrows are shown.
            icon: null,
            label: intl.formatMessage({ id: "chat.modelChange.using" }, { model: to }),
            running: false,
          };
        }
        return {
          icon: MARKER_MODEL_ICON,
          label: intl.formatMessage(
            { id: "chat.modelChange.switched" },
            {
              from: formatModelChangeLabel(
                marker.fromProvider,
                fromProvider,
                marker.fromModel,
                intl,
              ),
              to,
            },
          ),
          running: false,
        };
      }
      case "goalVerify": {
        const running = marker.outcome === "running";
        // pass→Complete; notSatisfied/failed→Unfinished (the old version of failed_closed will still be classified as "unfinished").
        const statusId =
          marker.outcome === "running"
            ? "chat.goalVerification.checking"
            : marker.outcome === "pass"
              ? "chat.goalVerification.complete"
              : "chat.goalVerification.incomplete";
        return {
          icon: MARKER_GOAL_ICON,
          running,
          // innerText is in the form of "The 1st iteration·Goal verification is in progress" and is aligned with the goal-timeline standby e2e assertion.
          label: (
            <>
              <span>
                {intl.formatMessage(
                  { id: "chat.summaryPanel.goalIterationValue" },
                  { count: String(marker.iteration) },
                )}
              </span>
              <span aria-hidden="true"> · </span>
              {intl.formatMessage({ id: statusId })}
            </>
          ),
        };
      }
      default:
        return null;
    }
  }, [intl, isOfficeMode, marker, modelSelectionView]);

  // Fork jumps to the parent session (Tier 1): It can only be clicked when forkNotice and the host provides onNavigateToRow.
  // Switch to marker.parentSessionId (rowId is reserved for Tier 2 precision scrolling, currently always 0).
  const handleClick = useMemo(() => {
    if (marker.type !== "forkNotice" || !onNavigateToRow) {
      return undefined;
    }
    return () => onNavigateToRow(marker.parentSessionId, marker.parentRowId);
  }, [marker, onNavigateToRow]);

  if (!view) {
    return null;
  }
  return (
    <MarkerDividerRow
      rowId={row.rowId}
      markerType={marker.type}
      markerStatus={
        marker.type === "compact"
          ? marker.status
          : marker.type === "goalVerify"
            ? marker.outcome
            : marker.type === "forkNotice"
              ? "created"
              : "applied"
      }
      markerOrigin={marker.type === "compact" ? marker.origin : undefined}
      markerSourceCommandId={row.sourceCommandId}
      icon={view.icon}
      label={view.label}
      running={view.running}
      onClick={handleClick}
    />
  );
});

const EMPTY_ARTIFACT_URLS: ReadonlyMap<string, string> = new Map();
const EMPTY_ARTIFACT_NAMES: ReadonlyMap<string, string> = new Map();
const EMPTY_ARTIFACT_WORKSPACE_RELATIVE_PATHS: ReadonlyMap<string, string> = new Map();
const EMPTY_ATTACHMENTS: readonly unknown[] = [];

interface ArtifactOpenContextValue {
  artifactWorkspaceRelativePaths: ReadonlyMap<string, string>;
  workspacePath: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  openAction?: ConversationShareArtifactOpenAction;
}

const ArtifactOpenContext = createContext<ArtifactOpenContextValue | null>(null);

function resolveImportedArtifactPath(
  workspacePath: string,
  workspaceRelativePath: string | undefined,
): string | null {
  // Trade-off: Here we only check the shape (.pixcode-share/<dir>/shared-artifacts/<file> four paragraphs), deliberately not
  // Segment 2 is cross-referenced with the shareId of the imported record. Metadata is written by the local import service (conversationShareService
  // Use sanitizeFileSegment(share_id) as the directory name when downloading), which is self-consistent; if you compare it on the UI side, you have to copy it.
  // The sanitize rules of the service layer, drifting on both sides will cause legal imports to silently lose the open button, and the benefit is only to prevent
  // Consistency noise like "pointing to another share directory" - the path is still restricted to the workspace
  // In .pixcode-share/*/shared-artifacts/, there is no unauthorized reading and amplification.
  const normalizedPath = workspaceRelativePath?.trim();
  if (!normalizedPath || isAbsoluteFilePath(normalizedPath)) {
    return null;
  }

  const segments = normalizedPath.replace(/\\/g, "/").split("/");
  if (
    segments.length !== 4 ||
    segments.some((segment) => !segment || segment === "." || segment === "..") ||
    segments[0] !== ".pixcode-share" ||
    segments[2] !== "shared-artifacts"
  ) {
    return null;
  }

  return joinFilePath(workspacePath, segments.join("/"));
}

function UserInputAttachment({
  attachment,
  artifactUrls,
}: {
  attachment: NonNullable<UserInputRow["attachments"]>[number];
  artifactUrls: ReadonlyMap<string, string>;
}) {
  const [failedPreviewUrl, setFailedPreviewUrl] = useState<string>();
  const url = artifactUrls.get(attachment.ref.split("/").at(-1) ?? "");
  const previewUrl = attachment.previewRef
    ? artifactUrls.get(attachment.previewRef.split("/").at(-1) ?? "")
    : undefined;
  const imageSrc = attachment.mime.startsWith("image/") ? (previewUrl ?? url) : undefined;
  // Bug root cause: read-only sharing draws all input attachments as file pills, and loses the display of uploaded images.
  // Reuse the public manifest address to retrieve images; the original host file is not read, and the original attachment download entry is retained in case of failure.
  if (imageSrc && failedPreviewUrl !== imageSrc) {
    return (
      <a
        href={url}
        target={url ? "_blank" : undefined}
        rel={url ? "noopener noreferrer" : undefined}
        aria-disabled={url ? undefined : "true"}
        title={attachment.fileName}
        className="block size-24 max-w-full overflow-hidden rounded-lg border border-border bg-surface hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused"
      >
        <img
          src={imageSrc}
          alt={attachment.fileName}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-contain"
          onError={() => {
            setFailedPreviewUrl(imageSrc);
            // The signed download address may contain credentials, and the diagnostic only logs the MIME and does not output the URL or attachment name.
            logger.warn("[share-input-image] preview failed", { mime: attachment.mime });
          }}
        />
      </a>
    );
  }
  return (
    <a
      href={url}
      target={url ? "_blank" : undefined}
      rel={url ? "noopener noreferrer" : undefined}
      aria-disabled={url ? undefined : "true"}
      className="flex max-w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-ui-sm text-foreground hover:bg-surface-hover"
      data-v4-user-input-attachment-pill="true"
    >
      <FileTextIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 max-w-64 truncate">{attachment.fileName}</span>
      <span className="shrink-0 text-foreground-subtlest">
        {formatAttachmentSize(attachment.bytes)}
      </span>
    </a>
  );
}

function UserInputPresentation({
  row,
  artifactUrls,
}: {
  row: UserInputRow;
  artifactUrls: ReadonlyMap<string, string>;
}) {
  const attachments = row.attachments ?? [];
  return (
    <div className="flex flex-col items-end" data-conversation-share-row-kind="userInput">
      {attachments.length > 0 ? (
        <div
          className="mb-2 flex w-full max-w-xl flex-wrap items-start justify-end gap-2"
          data-v4-user-input-attachments="true"
        >
          {attachments.map((attachment, index) => (
            <UserInputAttachment
              key={`${attachment.ref}-${index}`}
              attachment={attachment}
              artifactUrls={artifactUrls}
            />
          ))}
        </div>
      ) : null}
      <div
        data-v4-user-input-bubble="true"
        className="flex max-w-full flex-col gap-2 rounded-xl rounded-tr-xs border border-border bg-surface px-4 py-3 text-ui-base text-foreground @min-[624px]/conversation:max-w-xl"
      >
        <ConversationUserInputBody contentText={row.text} rowId={row.rowId}>
          <ConversationUserInputContent
            text={row.text}
            attachments={row.attachments ?? EMPTY_ATTACHMENTS}
          />
        </ConversationUserInputBody>
      </div>
    </div>
  );
}

const AssistantTextPresentation = memo(function AssistantTextPresentation({
  row,
  theme,
  codePreviewSettings,
  artifactNames,
  onOpenExternalUrl,
}: {
  row: AssistantTextRow;
  theme: Theme;
  codePreviewSettings: CodePreviewSettings;
  artifactNames: ReadonlyMap<string, string>;
  onOpenExternalUrl: (url: string) => void;
}) {
  const markdown = useMemo(
    () => normalizeConversationShareMarkdown(row.text, artifactNames),
    [artifactNames, row.text],
  );
  return (
    <div data-conversation-share-row-kind="assistantText" className="group/assistant-row">
      <div data-conversation-selectable="true" className="w-full text-ui-base">
        <MessageResponse
          streaming={false}
          theme={theme}
          codePreviewSettings={codePreviewSettings}
          renderPixCodeFileCitations={false}
          onOpenExternalUrl={onOpenExternalUrl}
        >
          {markdown}
        </MessageResponse>
      </div>
    </div>
  );
});

const ReasoningPresentation = memo(function ReasoningPresentation({ row }: { row: ReasoningRow }) {
  const durationSeconds =
    row.durationMs === undefined ? undefined : Math.max(1, Math.ceil(row.durationMs / 1000));
  return (
    <div data-conversation-share-row-kind="reasoning">
      <Reasoning
        className="w-full"
        isStreaming={false}
        autoCollapseKey={row.state}
        {...(durationSeconds === undefined ? {} : { duration: durationSeconds })}
      >
        <ReasoningTrigger streamingText={row.text} />
        <div data-conversation-selectable="true">
          <ReasoningContent>{row.text}</ReasoningContent>
        </div>
      </Reasoning>
    </div>
  );
});

const ToolSnapshotContext = createContext<ReadonlyMap<number, ShareToolPresentationPayload>>(
  new Map(),
);
function toolNodeWithSnapshot(
  row: ToolCallRow,
  snapshot: ShareToolPresentationPayload | undefined,
  resourceUrl: (ref: string) => string | undefined,
) {
  const node = toolCallRowToLegacyNode(row);
  if (!snapshot) return node;
  const images = snapshot.images?.flatMap((image) => {
    const src = resourceUrl(image.resource_id);
    return src ? [{ src, mimeType: image.mime_type }] : [];
  });
  node.toolCall.raw = {
    ...(node.toolCall.raw as Record<string, unknown>),
    ...(snapshot.display ? { display: snapshot.display } : {}),
    ...(images?.length ? { sharedImages: images, sharedImageSrc: images[0]!.src } : {}),
    ...(snapshot.app_name ? { cuaApp: { name: snapshot.app_name } } : {}),
  };
  return node;
}
const ToolCallPresentation = memo(function ToolCallPresentation({
  row,
  theme,
  codePreviewSettings,
  artifactNames: _artifactNames,
  onOpenExternalUrl,
}: {
  row: ToolCallRow;
  theme: Theme;
  codePreviewSettings: CodePreviewSettings;
  artifactNames: ReadonlyMap<string, string>;
  onOpenExternalUrl: (url: string) => void;
}) {
  const snapshots = useContext(ToolSnapshotContext);
  const { resourceUrl } = useToolPresentationCapabilities();
  const snapshot = snapshots.get(row.rowId);
  const node = useMemo(
    () => toolNodeWithSnapshot(row, snapshot, resourceUrl ?? (() => undefined)),
    [row, snapshot, resourceUrl],
  );
  if (hasConversationShareWorkflowDisplay(row))
    return (
      <div data-conversation-share-row-kind="toolCall" data-conversation-selectable="true">
        <ConversationShareWorkflow row={row} theme={theme} />
      </div>
    );
  return (
    <div data-conversation-share-row-kind="toolCall" data-conversation-selectable="true">
      <ToolPresentation
        toolCallNode={node}
        theme={theme}
        codePreviewSettings={codePreviewSettings}
        onOpenBrowserUrl={onOpenExternalUrl}
        authoritativeAgentType={snapshot?.agent_type}
        showTodoToolCalls={false}
      />
    </div>
  );
});

/** Aligned with AssistantPreviewCards of main text: same set of chat.previewCards.* Subtitle vocabulary. */
const ARTIFACT_SUBTITLE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  pdf: "chat.previewCards.pdf",
  docx: "chat.previewCards.docx",
  xlsx: "chat.previewCards.xlsx",
  pptx: "chat.previewCards.pptx",
  md: "chat.previewCards.markdown",
  text: "chat.previewCards.text",
  html: "chat.previewCards.htmlWebsite",
};

const ArtifactPresentation = memo(function ArtifactPresentation({
  row,
  url,
  previewLabel,
}: {
  row: ArtifactRow;
  url?: string;
  previewLabel: string;
}) {
  const { intl } = usePixCodeIntl();
  const artifactOpenContext = useContext(ArtifactOpenContext);
  const OpenAction = artifactOpenContext?.openAction;
  // Keep the same visual as AssistantPreviewCards: 44px icon base + true file type icon + medium bold title + type subtitle.
  const descriptor = resolveFileDisplayDescriptor(row.displayName);
  const subtitleMessageId = ARTIFACT_SUBTITLE_MESSAGE_IDS[row.artifactType];
  const typeLabel = subtitleMessageId
    ? intl.formatMessage({ id: subtitleMessageId })
    : row.artifactType.toUpperCase();
  const localPath =
    artifactOpenContext && !url
      ? resolveImportedArtifactPath(
          artifactOpenContext.workspacePath,
          artifactOpenContext.artifactWorkspaceRelativePaths.get(row.artifactVersionId),
        )
      : null;
  const previewSource: CodeViewerSource | null =
    artifactOpenContext && localPath
      ? {
          type: "file",
          title: row.displayName,
          path: localPath,
          workspacePath: artifactOpenContext.workspacePath,
          ...(artifactOpenContext.workspaceIdentity
            ? { workspaceIdentity: artifactOpenContext.workspaceIdentity }
            : {}),
          ...(artifactOpenContext.workspaceRemoteSessionId
            ? { workspaceRemoteSessionId: artifactOpenContext.workspaceRemoteSessionId }
            : {}),
        }
      : null;
  return (
    // ReadonlyTurn already provides the same horizontal inset as the text. Adding px-4 here will make the resource card indent 16px more on both sides.
    <div data-conversation-share-row-kind="artifact" className="py-1">
      <div className="flex w-full items-center gap-3 rounded-xl border border-card-border bg-card p-3 pr-4 text-foreground">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-md bg-background text-foreground-subtle">
          {descriptor ? (
            <FileDisplayIcon src={descriptor.fileIconSrc} size={24} />
          ) : (
            <FileTextIcon className="size-6" aria-hidden="true" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-ui-base font-medium leading-5">{row.displayName}</p>
          <p className="truncate text-ui-base leading-5 text-foreground-subtlest">
            {typeLabel} · {formatAttachmentSize(row.sizeBytes)}
          </p>
        </div>
        {url ? (
          // The same vision as the OpenSplitButton on the right side of the text card (h-7 rounded stroke + input background color);
          // The resource URL actually triggers the download, and the original "Preview file" copy will mislead users; the sharing page only retains the "Download file" action.
          // data-share-preview-button is a structural markup for testing assertions: semantic locking does not rely on Tailwind-like strings.
          <div
            data-share-preview-button="true"
            className="flex h-7 shrink-0 items-center overflow-hidden rounded-lg border border-border bg-input transition-all hover:border-border-hover"
          >
            <button
              type="button"
              className="flex h-7 items-center gap-1 px-2 text-ui-sm text-foreground"
              onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
            >
              {previewLabel}
            </button>
          </div>
        ) : previewSource && OpenAction ? (
          <OpenAction
            target={{
              type: "file",
              path: previewSource.path,
              title: row.displayName,
              label: row.displayName,
              previewSource,
            }}
            onOpenFileLink={artifactOpenContext?.onOpenFileLink}
            onOpenCodeViewer={artifactOpenContext?.onOpenCodeViewer}
          />
        ) : null}
      </div>
    </div>
  );
});

function renderReadonlyRow(
  row: ConversationRow,
  theme: Theme,
  codePreviewSettings: CodePreviewSettings,
  artifactUrls: ReadonlyMap<string, string>,
  artifactNames: ReadonlyMap<string, string>,
  labels: ReadonlyLabels,
  onOpenExternalUrl: (url: string) => void,
): ReactNode {
  switch (row.kind) {
    case "userInput":
      return <UserInputPresentation key={row.rowId} row={row} artifactUrls={artifactUrls} />;
    case "assistantText":
      return (
        <AssistantTextPresentation
          key={row.rowId}
          row={row}
          theme={theme}
          codePreviewSettings={codePreviewSettings}
          artifactNames={artifactNames}
          onOpenExternalUrl={onOpenExternalUrl}
        />
      );
    case "reasoning":
      return <ReasoningPresentation key={row.rowId} row={row} />;
    case "toolCall":
      return (
        <ToolCallPresentation
          key={row.rowId}
          row={row}
          theme={theme}
          codePreviewSettings={codePreviewSettings}
          artifactNames={artifactNames}
          onOpenExternalUrl={onOpenExternalUrl}
        />
      );
    case "artifact":
      return (
        <ArtifactPresentation
          key={row.rowId}
          row={row}
          url={artifactUrls.get(row.artifactVersionId)}
          previewLabel={labels.artifactPreview}
        />
      );
    case "timelineMarker":
      // The sharing page was originally self-drawn with no icons and only two simplified dividing lines with "context compressed/model switched".
      // It is inconsistent with the App dialog page; instead, the divider component of the App is shared, and the entire line of unrecognized types is still not rendered.
      return (
        <div key={row.rowId} data-conversation-share-row-kind="timelineMarker">
          <ConversationTimelineMarkerDivider row={row} />
        </div>
      );
    case "subagent":
    case "hookInvocation":
    case "turnHeader":
      return null;
  }
}

function ReadonlyAssistantWorkItems({
  rows,
  theme,
  codePreviewSettings,
  artifactUrls,
  artifactNames,
  labels,
  onOpenExternalUrl,
  historyOpen,
}: {
  rows: readonly AssistantWorkRow[];
  theme: Theme;
  codePreviewSettings: CodePreviewSettings;
  artifactUrls: ReadonlyMap<string, string>;
  artifactNames: ReadonlyMap<string, string>;
  labels: ReadonlyLabels;
  onOpenExternalUrl: (url: string) => void;
  /** When passed in, the content contained in the outer process is rendered; like the App, the container is only mounted when there are visible work items. */
  historyOpen?: boolean;
}) {
  const { intl } = usePixCodeIntl();
  const summaryBoundary = useContext(SummaryGroupBoundaryContext);
  const items = useMemo(
    () => buildAssistantWorkRenderItems(rows, { messageStreamShowReasoning: true }),
    [rows],
  );
  // The same fix as the App dialog page (2ce7dc9c9c): when all process lines are hidden by projection (such as only Todo), the original one is still mounted.
  // CollapsibleContent + pt-5 + empty list, leaving blank space; when the projection is empty, the entire block will not be rendered.
  if (items.length === 0) return null;
  const renderItem = (item: ConversationAssistantWorkRenderItem) =>
    item.kind === "row" ? (
      renderReadonlyRow(
        item.row,
        theme,
        codePreviewSettings,
        artifactUrls,
        artifactNames,
        labels,
        onOpenExternalUrl,
      )
    ) : (
      <ToolCallPresentation
        key={item.key}
        row={item.row}
        theme={theme}
        codePreviewSettings={codePreviewSettings}
        artifactNames={artifactNames}
        onOpenExternalUrl={onOpenExternalUrl}
      />
    );
  const content = (
    <div
      className="flex flex-col gap-1"
      data-conversation-share-work-items
      data-conversation-work-items
    >
      {groupConsecutiveAssistantSummaries(items).map((group) => {
        if (group.items.length < 2) return renderItem(group.items[0]!);
        const last = group.items.at(-1)!;
        const active = getActiveAssistantSummaryItem(group.items);
        const current = active ?? last;
        const iconItem = getAssistantSummaryIconItem(group.items);
        const completed = !(
          summaryBoundary.taskRunning && summaryBoundary.tailRowId === last.row.rowId
        );
        const statistics = formatAssistantSummaryStatistics(
          group.items,
          intl,
          undefined,
          completed,
        );
        const changes = getAssistantSummaryChangeFiles(group.items);
        return (
          <ConsecutiveSummaryGroup
            key={group.key}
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
  if (historyOpen === undefined) return content;
  return (
    <CollapsibleContent
      // Keeps the same logo draw borders as the main conversation, doesn't change the content left alignment.
      className="-mx-1 -mb-1 px-1 pb-1"
      data-history-open={String(historyOpen)}
    >
      <div className="pt-5">{content}</div>
    </CollapsibleContent>
  );
}

function ReadonlyHistoryStatus({
  segment,
  open,
  locale,
}: {
  segment: ConversationTurnWorkSegment;
  open: boolean;
  locale: Locale;
}) {
  const { intl } = usePixCodeIntl();
  const duration = formatConversationWorkDuration(segment.workStatus?.durationMs, intl, locale);
  const label =
    segment.workStatus?.state === "interrupted"
      ? intl.formatMessage({ id: "chat.history.stopped" })
      : segment.workStatus?.state === "running"
        ? intl.formatMessage({ id: "chat.history.workingFor" }, { duration: duration ?? "" })
        : duration
          ? intl.formatMessage({ id: "chat.history.workedFor" }, { duration })
          : intl.formatMessage({ id: "chat.history.worked" });
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          data-conversation-share-history-trigger="true"
          data-history-open={String(open)}
          className="group/history-message inline-flex max-w-full items-center gap-2 text-left text-ui-base text-foreground-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused"
        >
          <span className="truncate">{label}</span>
          {!segment.assistantHistoryDefaultOpen ? (
            <ChevronRightIcon
              aria-hidden="true"
              className={`size-4 shrink-0 text-foreground-subtlest opacity-70 transition-transform ${open ? "rotate-90" : "rotate-0"}`}
            />
          ) : null}
        </button>
      </CollapsibleTrigger>
    </div>
  );
}

function ReadonlySegment({
  segment,
  turnRunning,
  locale,
  theme,
  codePreviewSettings,
  artifactUrls,
  artifactNames,
  labels,
  onOpenExternalUrl,
}: {
  segment: ConversationTurnWorkSegment;
  turnRunning: boolean;
  locale: Locale;
  theme: Theme;
  codePreviewSettings: CodePreviewSettings;
  artifactUrls: ReadonlyMap<string, string>;
  artifactNames: ReadonlyMap<string, string>;
  labels: ReadonlyLabels;
  onOpenExternalUrl: (url: string) => void;
}) {
  // The outer process storage is independently controlled by the work section and cannot be hidden or forced to expand by internal tool groups.
  const [historyOpen, setHistoryOpen] = useState(segment.assistantHistoryDefaultOpen);
  useEffect(() => {
    setHistoryOpen(segment.assistantHistoryDefaultOpen);
  }, [segment.assistantHistoryDefaultOpen, segment.key]);
  // The same criterion as the App dialogue page: the entry follows the status of the work segment, rather than "whether there is a folding process." Originally there were only
  // assistantHistory is displayed, causing only the text wheel to lack "Worked N", which is inconsistent with the App.
  const showStatus =
    !turnRunning && segment.workStatus !== undefined && segment.workStatus.state !== "running";
  const open = turnRunning || segment.assistantHistoryDefaultOpen || historyOpen;
  const firstAssistantFlowItemIndex = segment.flowItems.findIndex(
    (flowItem) => flowItem.kind !== "userInput",
  );
  return (
    <Collapsible
      open={open}
      onOpenChange={turnRunning || segment.assistantHistoryDefaultOpen ? undefined : setHistoryOpen}
      className="history-message flex flex-col [&>*+*:not([data-slot='collapsible-content'])]:mt-5"
    >
      {segment.flowItems.map((item: ConversationTurnFlowItem, index) => {
        let content: ReactNode;
        if (item.kind === "userInput") {
          content = <UserInputPresentation row={item.row} artifactUrls={artifactUrls} />;
        } else if (item.kind === "assistantText") {
          content = (
            <AssistantTextPresentation
              row={item.row}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactNames={artifactNames}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          );
        } else if (item.kind === "assistantHistory") {
          content = (
            <ReadonlyAssistantWorkItems
              rows={item.rows}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactUrls={artifactUrls}
              artifactNames={artifactNames}
              labels={labels}
              onOpenExternalUrl={onOpenExternalUrl}
              historyOpen={open}
            />
          );
        } else {
          content = (
            <ReadonlyAssistantWorkItems
              rows={item.rows}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactUrls={artifactUrls}
              artifactNames={artifactNames}
              labels={labels}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          );
        }
        const showHistoryStatus = showStatus && index === firstAssistantFlowItemIndex;
        return (
          <Fragment key={`${segment.key}:${item.kind}:${index}`}>
            {showHistoryStatus ? (
              <ReadonlyHistoryStatus segment={segment} open={open} locale={locale} />
            ) : null}
            {content}
          </Fragment>
        );
      })}
      {showStatus && firstAssistantFlowItemIndex < 0 ? (
        <ReadonlyHistoryStatus segment={segment} open={open} locale={locale} />
      ) : null}
    </Collapsible>
  );
}

function fallbackWorkSegment(unit: ConversationTurnRenderUnit): ConversationTurnWorkSegment {
  return {
    key: unit.key,
    flowItems: unit.flowItems,
    assistantWorkRows: unit.assistantWorkRows,
    assistantHistoryRows: unit.assistantHistoryRows,
    assistantFollowingRows: unit.assistantFollowingRows,
    assistantHistoryDefaultOpen: unit.assistantHistoryDefaultOpen,
    ...(unit.workStatus ? { workStatus: unit.workStatus } : {}),
  };
}

function ReadonlyTurn({
  unit,
  locale,
  theme,
  codePreviewSettings,
  artifactUrls,
  artifactNames,
  labels,
  onOpenExternalUrl,
}: {
  unit: ConversationTurnRenderUnit;
  locale: Locale;
  theme: Theme;
  codePreviewSettings: CodePreviewSettings;
  artifactUrls: ReadonlyMap<string, string>;
  artifactNames: ReadonlyMap<string, string>;
  labels: ReadonlyLabels;
  onOpenExternalUrl: (url: string) => void;
}) {
  const segments = unit.workSegments?.length ? unit.workSegments : [fallbackWorkSegment(unit)];
  return (
    <SummaryGroupBoundaryContext.Provider
      value={{
        taskRunning: unit.isRunning,
        tailRowId: getAssistantSummaryTailRowId(unit.renderRows, {
          messageStreamShowReasoning: true,
        }),
      }}
    >
      <section
        data-conversation-share-turn={unit.turnId}
        className="mx-auto flex w-full flex-col gap-5 px-4 pb-5 pt-14 @md/conversation:px-6 [content-visibility:auto] [contain-intrinsic-size:0_420px]"
      >
        {unit.leadingBoundaryRows.map((row) =>
          renderReadonlyRow(
            row,
            theme,
            codePreviewSettings,
            artifactUrls,
            artifactNames,
            labels,
            onOpenExternalUrl,
          ),
        )}
        <div className="group/assistant-turn flex w-full flex-col gap-5">
          {unit.timelineOnly ? (
            // Consistent with the App dialog page: only the maintenance wheel of the divider (such as compression) directly renders the marker without going through the working section.
            // Otherwise, there will be an extra "Worked N" above the dividing line.
            <ReadonlyAssistantWorkItems
              rows={unit.assistantWorkRows}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactUrls={artifactUrls}
              artifactNames={artifactNames}
              labels={labels}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          ) : (
            segments.map((segment) => (
              <ReadonlySegment
                key={segment.key}
                segment={segment}
                turnRunning={unit.isRunning}
                locale={locale}
                theme={theme}
                codePreviewSettings={codePreviewSettings}
                artifactUrls={artifactUrls}
                artifactNames={artifactNames}
                labels={labels}
                onOpenExternalUrl={onOpenExternalUrl}
              />
            ))
          )}
          {unit.browserTurnEndRows.length > 0 ? (
            <ReadonlyAssistantWorkItems
              rows={unit.browserTurnEndRows}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactUrls={artifactUrls}
              artifactNames={artifactNames}
              labels={labels}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          ) : null}
          {unit.assistantTailRows.length > 0 ? (
            <ReadonlyAssistantWorkItems
              rows={unit.assistantTailRows}
              theme={theme}
              codePreviewSettings={codePreviewSettings}
              artifactUrls={artifactUrls}
              artifactNames={artifactNames}
              labels={labels}
              onOpenExternalUrl={onOpenExternalUrl}
            />
          ) : null}
        </div>
      </section>
    </SummaryGroupBoundaryContext.Provider>
  );
}

export function ConversationShareReadonlyTimeline(props: ConversationShareReadonlyTimelineProps) {
  return (
    <PixCodeIntlProvider initialLocale={props.locale ?? "en-US"}>
      <ConversationShareReadonlyTimelineContent {...props} />
    </PixCodeIntlProvider>
  );
}

function ConversationShareReadonlyTimelineContent({
  rows,
  contentBlocks,
  locale = "en-US",
  theme = "system",
  codePreviewSettings = DEFAULT_CODE_PREVIEW_SETTINGS,
  artifactUrls = EMPTY_ARTIFACT_URLS,
  artifactNames = EMPTY_ARTIFACT_NAMES,
  artifactWorkspaceRelativePaths = EMPTY_ARTIFACT_WORKSPACE_RELATIVE_PATHS,
  workspacePath,
  workspaceIdentity,
  workspaceRemoteSessionId,
  onOpenFileLink,
  onOpenCodeViewer,
  artifactOpenAction,
  unsupportedRowCount = 0,
}: ConversationShareReadonlyTimelineProps) {
  const { intl } = usePixCodeIntl();
  const rowsById = new Map(rows.map((row) => [row.rowId, row] as const));
  const allBlocks = decodeConversationShareContentBlocks(contentBlocks).filter((block) => {
    const row = rowsById.get(block.fallback_row_id);
    return (
      row?.productTurnId === block.product_turn_id &&
      row.kind === (block.type === "tool-presentation" ? "toolCall" : "assistantText")
    );
  });
  const toolSnapshots = new Map(
    allBlocks.flatMap((block) =>
      block.type === "tool-presentation" &&
      rows.some(
        (row) =>
          row.kind === "toolCall" &&
          row.rowId === block.fallback_row_id &&
          row.productTurnId === block.product_turn_id,
      )
        ? [[block.fallback_row_id, block.payload] as const]
        : [],
    ),
  );
  const blocks = allBlocks
    .filter((block) => block.type === "workflow")
    .filter((block) =>
      rows.some(
        (row) =>
          row.rowId === block.fallback_row_id &&
          row.kind === "assistantText" &&
          row.productTurnId === block.product_turn_id,
      ),
    );
  const envelopes = (contentBlocks ?? []).flatMap((raw) => {
    const parsed = conversationShareContentEnvelopeSchema.safeParse(raw);
    return parsed.success &&
      rows.some(
        (row) =>
          row.kind === "assistantText" &&
          row.rowId === parsed.data.fallback_row_id &&
          row.productTurnId === parsed.data.product_turn_id,
      )
      ? [parsed.data]
      : [];
  });
  const claimed = new Set(envelopes.map((block) => block.fallback_row_id));
  const claimedResources = new Set(allBlocks.flatMap((block) => block.resource_ids));
  const fallbacks = new Map(
    rows.flatMap((row) => (row.kind === "assistantText" ? [[row.rowId, row.text] as const] : [])),
  );
  const allUnits = buildConversationTurnRenderUnits(rows);
  const units = new Map(
    buildConversationTurnRenderUnits(
      rows.filter(
        (row) =>
          !claimed.has(row.rowId) &&
          !(row.kind === "artifact" && claimedResources.has(row.artifactVersionId)),
      ),
    ).map((unit) => [unit.key, unit]),
  );

  const openShareExternalUrl = useCallback((url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
      if (/^(localhost|127\..*|0\.0\.0\.0|\[::1\])$/iu.test(parsed.hostname)) return;
      window.open(parsed.toString(), "_blank", "noopener,noreferrer");
    } catch {
      // External links come from untrusted Markdown; they remain inoperable when parsing fails and are not handed over to unknown protocols by the browser.
    }
  }, []);
  const labels: ReadonlyLabels = {
    artifactPreview: intl.formatMessage({ id: "conversationShare.readonly.artifactPreview" }),
    unsupportedRows: intl.formatMessage({ id: "conversationShare.readonly.unsupportedRows" }),
  };
  const artifactOpenContext = useMemo<ArtifactOpenContextValue | null>(() => {
    if (
      !workspacePath ||
      artifactWorkspaceRelativePaths.size === 0 ||
      (!onOpenFileLink && !onOpenCodeViewer) ||
      !artifactOpenAction
    ) {
      return null;
    }

    return {
      artifactWorkspaceRelativePaths,
      workspacePath,
      openAction: artifactOpenAction,
      ...(workspaceIdentity ? { workspaceIdentity } : {}),
      ...(workspaceRemoteSessionId ? { workspaceRemoteSessionId } : {}),
      ...(onOpenFileLink ? { onOpenFileLink } : {}),
      ...(onOpenCodeViewer ? { onOpenCodeViewer } : {}),
    };
  }, [
    artifactOpenAction,
    artifactWorkspaceRelativePaths,
    onOpenCodeViewer,
    onOpenFileLink,
    workspaceIdentity,
    workspacePath,
    workspaceRemoteSessionId,
  ]);
  return (
    <ToolSnapshotContext.Provider value={toolSnapshots}>
      <ToolPresentationCapabilitiesProvider
        value={{
          readonly: true,
          resourceUrl: (ref) => artifactUrls.get(ref),
          normalizeOutputText: (text) => normalizeConversationShareMarkdown(text, artifactNames),
        }}
      >
        <TooltipProvider delayDuration={0}>
          <PluginReferenceIconProvider value={null}>
            <ArtifactOpenContext.Provider value={artifactOpenContext}>
              <div
                className="@container/conversation flex flex-col"
                data-conversation-share-timeline
              >
                {unsupportedRowCount > 0 ? (
                  // Neutral information semantics, no yellow warning: There is nothing wrong with the sharing itself, but this build does not recognize a few lines.
                  <div
                    data-conversation-share-unsupported-notice="true"
                    className="mx-4 mb-2 flex items-center gap-2 rounded-md border border-border/60 px-3 py-2 text-ui-xs text-foreground-subtle"
                  >
                    <InfoIcon aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="min-w-0 break-words">{labels.unsupportedRows}</span>
                  </div>
                ) : null}
                {allUnits.map((original) => {
                  const unit = units.get(original.key);
                  const turnBlocks = blocks.filter(
                    (block) =>
                      block.product_turn_id === original.header?.productTurnId &&
                      !(
                        block.payload.unavailable &&
                        !block.payload.run &&
                        block.payload.artifacts.length === 0
                      ),
                  );
                  // Known but hidden placeholder blocks still claim the summary to avoid placeholder text appearing as fallback after deleting the card.
                  const fallbackBlocks = envelopes.filter(
                    (block) =>
                      block.product_turn_id === original.header?.productTurnId &&
                      !blocks.some((known) => known.id === block.id),
                  );
                  return (
                    <Fragment key={original.key}>
                      {unit ? (
                        <ReadonlyTurn
                          unit={unit}
                          locale={locale}
                          theme={theme}
                          codePreviewSettings={codePreviewSettings}
                          artifactUrls={artifactUrls}
                          artifactNames={artifactNames}
                          labels={labels}
                          onOpenExternalUrl={openShareExternalUrl}
                        />
                      ) : null}
                      {turnBlocks.length ? (
                        <div className="min-w-0 px-4 pb-5 @md/conversation:px-6">
                          <ConversationShareContent
                            blocks={turnBlocks}
                            fallbacks={fallbacks}
                            artifactUrls={artifactUrls}
                            locale={locale}
                            onOpenResource={
                              artifactOpenContext && onOpenFileLink
                                ? (id) => {
                                    const path = workspacePath
                                      ? resolveImportedArtifactPath(
                                          workspacePath,
                                          artifactWorkspaceRelativePaths.get(id),
                                        )
                                      : null;
                                    if (path && workspacePath)
                                      onOpenFileLink({
                                        path,
                                        label: artifactNames.get(id) ?? path,
                                        workspacePath,
                                        workspaceIdentity,
                                        workspaceRemoteSessionId,
                                      });
                                  }
                                : undefined
                            }
                          />
                        </div>
                      ) : null}
                      {fallbackBlocks.map((block) => (
                        <div
                          key={block.id}
                          className="px-4 pb-5 @md/conversation:px-6"
                          data-share-content-fallback={block.id}
                        >
                          <MessageResponse>
                            {fallbacks.get(block.fallback_row_id) ?? ""}
                          </MessageResponse>
                        </div>
                      ))}
                    </Fragment>
                  );
                })}
              </div>
            </ArtifactOpenContext.Provider>
          </PluginReferenceIconProvider>
        </TooltipProvider>
      </ToolPresentationCapabilitiesProvider>
    </ToolSnapshotContext.Provider>
  );
}
