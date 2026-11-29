import { ComposerStatusRow } from "@/v4/ConversationStatusPanel.js";
import type { SessionLifecycleSnapshot } from "@pixcode/shared";
import {
  WorkspaceHookPendingIndicator,
  WorkspaceMcpPendingIndicator,
} from "@/v4/WorkspaceHookPendingBanner.js";
import { StoreContext } from "@/store/StoreProvider.js";
import { toTelemetryUiMode } from "@/lib/appTelemetry.js";
import { ComposerSubmissionPendingContext } from "@/project-sidebar/index.js";
/* oxlint-disable eslint(max-lines) -- composer centralizes the closing input area wiring (attachment/draft/history/mention). Splitting will break up the closing granularity. */
import { useRemoteProjectReconnect } from "@/hooks/RemoteProjectPresentationContext.js";
import { useOptionalRemoteWorkspaceController } from "@/remote/useRemoteWorkspaceController.js";
import { useOptionalTabStore } from "@/store/TabStoreProvider.js";
import { useRemoteConversationAvailable } from "@/v4/RemoteConversationAvailability.js";
import { getLocalTtftObserver } from "@/v4/telemetry/local-ttft/contract.js";
import { formatConversationWorkDuration } from "@/v4/conversationWorkDuration.js";
/**
 * v4 session composer (composer parity).
 *
 * Shell: ChatPromptEditor (Lexical editor + action menu + drag feedback + sticky base visual),
 * Attachment preview grid/large image preview/error prompt area are also provided.
 *
 * Core: Brand new v4 wiring——
 * - Route/status always reads v4 projection snapshot.inputRouting / control / config / usage;
 * - Send key state machine aligns with old UI: canSend (with text or attachment + routing allowed) / pending spinner /
 *   running+empty draft → Stop (v4 stop command)/pause queue (choice) → clear/retain confirmation box after sending;
 * - For the full link of attachments, see useComposerAttachments (sent via v4 sendText attachments);
 * - mention (@file/artboard, #session,$skill) and slash catalog full set are wired within LexicalChatInput;
 * - Draft per-session persistence (composerDraftStore) + prompt history (promptHistoryStorage);
 * - Toolbar (model/thinking depth/mode/context usage) see V4ComposerToolbar.
 */
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { cn } from "@/components/lib/utils.js";
import { HighspeedComposerBackground } from "@/highspeed/HighspeedActivationVisual.js";
import { useHighspeedComposerEntrance } from "@/highspeed/useHighspeedComposerEntrance.js";
import {
  type HighspeedCardSnapshot,
  type PlanIdentitySnapshot,
  type PixCodeProvider,
} from "@pixcode/shared";
import {
  TID_CHAT_ATTACHMENT_BUTTON,
  TID_CHAT_ATTACHMENT_MENU_ITEM,
  TID_V4_COMPOSER,
  TID_V4_COMPOSER_CLEAR_QUEUE_SEND,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_KEEP_QUEUE_SEND,
  TID_V4_COMPOSER_SEND,
  TID_V4_PAUSED_QUEUE_SEND_DIALOG,
  TID_V4_ATTACHMENT,
  TID_V4_ATTACHMENT_UPLOAD_PROGRESS,
  TID_V4_ATTACHMENT_UPLOAD_RETRY,
  TID_V4_STOP,
  testId,
} from "@pixcode/shared/test-ids";
import type {
  AttachmentRef,
  ConversationSnapshot,
  SessionConfigState,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  ArrowUpIcon,
  ClipboardPenLineIcon,
  InfoIcon,
  RotateCcwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import {
  ChatErrorBanner,
  resolveChatErrorBannerDisplayMessage,
  shouldSuppressChatErrorBanner,
  type ChatErrorBannerModelConfigTarget,
} from "@/ChatErrorBanner.js";
import {
  Attachment,
  Attachments,
  AttachmentInfo,
  AttachmentPreview,
} from "@/components/ai-elements/attachments.js";
import { Button } from "@/components/ui/button.js";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.js";
import { Spinner } from "@/components/ui/spinner.js";
import {
  useComposerVoiceInput,
  useVoiceInputShortcut,
  VoiceInputButton,
} from "@/voice-input/index.js";
import { ImagePreviewDialog } from "@/components/ai-elements/image-preview-dialog.js";
import {
  ChatMediaAttachmentPreviewDialog,
  type ChatMediaAttachmentPreviewTarget,
} from "@/ChatMediaAttachmentPreviewDialog.js";
import type { LexicalChatInputHandle } from "@/LexicalChatInput.js";
import { ChatPromptEditor } from "@/prompt-editor/ChatPromptEditor.js";
import { usePromptEditorDragState } from "@/prompt-editor/usePromptEditorDragState.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { advanceComposerDraftRevision } from "@/v4/composer/composerDraftRevision.js";
import type { AppSlashCommand } from "@/slashCommandHelpers.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { logger } from "@/logger.js";
import { runUserAction, startUserAction } from "@/lib/userActionTelemetry.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";
import type { ComposerMentionPrefill } from "@/store/pixcodeSessionStoreTypes.js";
import { FileDisplayIcon, resolveFileDisplayDescriptor } from "@/lib/fileDisplay.js";
import {
  isImageChatComposerAttachment,
  isPdfChatComposerAttachment,
  isMediaChatComposerAttachment,
  isVideoChatComposerAttachment,
  type ChatComposerAttachment,
} from "@/lib/chatAttachments.js";
import { resolveChatPlaceholderKey } from "@/lib/chatPlaceholder.js";
import {
  resolveChatEnterShortcut,
  resolveChatEnterSubmits,
  shouldAvoidIosInputFocusZoom,
  useIsMobileTextInputViewport,
} from "@/lib/mobileTextInput.js";
import { appendPromptHistoryEntry } from "@/lib/promptHistory.js";
import {
  persistPromptHistoryEntries,
  readPromptHistoryEntries,
} from "@/lib/promptHistoryStorage.js";
import {
  WORKSPACE_FILE_ADD_TO_CHAT_EVENT,
  readWorkspaceFileDragPayload,
  isWorkspaceFileAddToChatEvent,
} from "@/lib/workspaceFileDrag.js";
import { appendWorkspaceFileMentionToComposer } from "@/lib/workspaceFileComposer.js";
import { resolveProviderBaseURL } from "@/lib/registryProviderView.js";
import type { ModelSelectionView } from "@pixcode/services";
import type {
  ModelSelectionState,
  ModelSelectionRefreshResult,
} from "@/hooks/useModelSelectionView.js";
import type { PixCodeUiError } from "@/lib/pixcodeUiError.js";
import {
  resolveComposerAutoFocus,
  type ComposerAutoFocusOptions,
} from "@/v4/composer/composerAutoFocus.js";
import type {
  ComposerDraftContent,
  ComposerSubmissionDraftTransaction,
} from "@/v4/composer/useDraftConfigControl.js";
import { V4_DRAFT_SCOPE_ROOT, type V4ComposerDraft } from "@/v4/composer/composerDraftStore.js";
import {
  resolveOppositeFollowupDelivery,
  resolveFollowupModifierTooltip,
  shouldEnableModifiedEnterSubmit,
  shouldReverseFollowupDeliveryForPointer,
} from "@/v4/composer/followupModeSettings.js";
import { isAppleKeyboardPlatform } from "@/lib/keyboardShortcuts.js";
import { usePrimaryFollowupModifier } from "@/v4/composer/usePrimaryFollowupModifier.js";
import {
  consumeV4ComposerDraftAttachments,
  registerV4ComposerDraftReader,
  consumeV4ComposerDraftWorkspaceTransferRequest,
} from "@/v4/composer/composerDraftWorkspaceTransfer.js";
import {
  buildScopeKey as buildComposerAttachmentScopeKey,
  useComposerAttachments,
} from "@/v4/composer/useComposerAttachments.js";
import { isComposerEditScopeId } from "@/composer-edit-mode/contract.js";
import {
  type RegisterConversationDropTarget,
  type ConversationDropTargetController,
} from "@/v4/composer/conversationDropTarget.js";
import { CodeCommentAttachmentChip } from "@/v4/composer/CodeCommentAttachmentChip.js";
import { removeCodeCommentPreview } from "@/v4/composer/codeCommentPreviewSync.js";
import {
  countComposerPromptContexts,
  serializeComposerPromptContexts,
} from "@/v4/composer/composerPromptContexts.js";
import { useCodeCommentContexts } from "@/v4/composer/useCodeCommentContexts.js";
import { useWebElementContexts } from "@/v4/composer/useWebElementContexts.js";
import {
  webElementScreenshotFiles,
  type WebElementContextComposerAttachment,
} from "@/lib/webElementContext.js";
import {
  PluginUiModelContextChip,
  type ContextImageAttachmentsOptions,
  useContextImageAttachments,
  usePluginUiContextImages,
  usePluginUiModelContexts,
} from "@/plugin-ui/index.js";
import { usePptxElementReferences } from "@/v4/composer/usePptxElementReferences.js";
import { PptxElementReferenceChip } from "@/v4/composer/PptxElementReferenceChip.js";
import { useOpenPptxElementReference } from "@/v4/composer/useOpenPptxElementReference.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import { useConversationSelectionReferences } from "@/v4/composer/useConversationSelectionReferences.js";
import {
  dispatchConversationSelectionEdit,
  recordSentConversationSelections,
} from "@/lib/conversationSelectionReference.js";
import { deleteConversationAnnotationWithUndo } from "@/selection-comment/index.js";
import { V4ComposerCuaEntry } from "@/v4/composer/V4ComposerCuaEntry.js";
import type { ModelConfigSelectGuide } from "@/ModelConfigSelect.js";
import {
  V4ComposerModeSwitch,
  V4ComposerModelControls,
  type ModelSelectionSource,
} from "@/v4/composer/V4ComposerToolbar.js";
import { ComposerStatusSlot } from "@/extension-slots/index.js";
import {
  resolveV4ComposerConfigPickerState,
  type V4ComposerConfigPicker,
} from "@/v4/composer/configPickerState.js";
import { WebElementContextAttachmentChip } from "@/v4/composer/WebElementContextAttachmentChip.js";
import { ElementMentionSyncPlugin } from "@/v4/composer/ElementMentionSyncPlugin.js";
import { ConversationSelectionReferenceChip } from "@/v4/composer/ConversationSelectionReferenceChip.js";
import type { AttachmentPutFn } from "@/v4/composer/attachmentUpload.js";
import { useScopedConversationTelemetrySupervisor } from "@/v4/telemetry/ConversationTelemetryAttachment.js";
import type { ConversationPromptTelemetrySeed } from "@/v4/telemetry/conversationTelemetrySupervisor.js";
import type { ComposerSubmissionConfig } from "@/v4/composer/composerSubmissionConfig.js";
import { buildV4ConversationPromptTelemetryExtraDetail } from "@/v4/telemetry/conversationPromptTelemetry.js";
import { pendingCommandRegistry } from "@/v4/pendingCommandRegistry.js";
import {
  subscribeComposerSubmissionSettled,
  trackUnsettledComposerSubmission,
} from "@/v4/composer/composerSubmissionSettlement.js";
import { resolveAttachableShareContext } from "@/lib/conversationShareContext.js";

const MODEL_SELECTION_LOADING_STATE: ModelSelectionState = { status: "loading" };

export interface ConversationComposerSendOptions {
  /** The original text is for acceptance and recovery reconciliation; the agreement text may have attached file or page context. */
  submittedDraftText?: string;
  /** The configuration copied when clicking send; null means the selection is not completed, and the Host must not complete it from the Session. */
  submission?: ComposerSubmissionConfig | null;
  heldQueueDisposition?: "clearQueueAndSend" | "keepQueueAndSend";
  /** The pause queue ID seen when the send confirmation box is opened; CLI uses it to intercept cross-end addition and deletion races. */
  expectedHeldQueueItemIds?: readonly string[];
  /** Attachment command surface: Serialized attachment (host transfers AttachmentRef and then sends it with v4 sendText/createSession). */
  attachments?: AttachmentRef[];
  /** The number of context attachments carried in the Prompt text; used to prevent accidental consumption of local commands such as /goal. */
  contextAttachmentCount?: number;
  conversationQuotes?: import("@pixcode/shared").ConversationSelectionText[];
  /** renderer-only: After ACK accepted, the real commandId/sessionId will be bound by SessionPane. */
  telemetrySeed?: ConversationPromptTelemetrySeed;
  /** This one-time delivery coverage of busy input does not change the session preference. */
  requestedDelivery?: "startNow" | "queue" | "guide";
  /** After the submission command is created, Composer subscribes to the authoritative projection, covering the closure after ACK is lost. */
  onCommandCreated?: (commandId: string) => void;
  sharedContextRefs?: Array<{ kind: "shared_context_import"; context_id: string }>;
  /** Plug-in UI generation: With sendText persisted, the user message card displays "from plug-in X". */
  source?: import("@pixcode/shared/pixcode-protocol-v4").ConversationInputSource;
}

export type ConversationComposerSendResult = "sent" | "blocked" | "confirmationRequired";

type ComposerSubmit = (
  heldQueueDisposition?: "clearQueueAndSend" | "keepQueueAndSend",
  expectedHeldQueueItemIds?: readonly string[],
  existingTelemetrySeed?: ConversationPromptTelemetrySeed,
  requestedDelivery?: "startNow" | "queue" | "guide",
) => Promise<void>;
function getComposerAttachmentTypeLabel(filename: string, mimeType: string): string {
  const leaf = filename.split(/[\\/]/u).at(-1) ?? filename;
  const dotIndex = leaf.lastIndexOf(".");
  if (dotIndex > 0 && dotIndex < leaf.length - 1) {
    return leaf.slice(dotIndex + 1).toUpperCase();
  }
  return (mimeType.split("/").at(-1) ?? mimeType).toUpperCase();
}

export interface ExternalTextInsertRequest {
  requestId: number;
  text: string;
  mention?: ComposerMentionPrefill;
  mode?: "replace" | "prepend-if-missing";
}

export function restorePersistedComposerDraftIntoInput({
  draft,
  inputApi,
  onEditorStateError,
}: {
  draft: Pick<V4ComposerDraft, "editorStateJson" | "mention" | "text">;
  inputApi: Pick<
    LexicalChatInputHandle,
    "getMarkdown" | "setEditorStateJson" | "setMention" | "setText"
  >;
  onEditorStateError?: (error: unknown) => void;
}): string {
  if (draft.editorStateJson) {
    try {
      inputApi.setEditorStateJson(draft.editorStateJson);
      return inputApi.getMarkdown();
    } catch (error) {
      onEditorStateError?.(error);
    }
  }
  if (draft.mention && draft.text.startsWith(draft.mention.markdown)) {
    // Workspace plugin details uninstall Chat Composer. Structured mentions must be restored from a shared draft fact source,
    // You cannot rely only on one-time insertion events, otherwise it will degenerate into canonical plain text when remounting.
    inputApi.setMention(draft.mention, draft.text.slice(draft.mention.markdown.length));
    return draft.text;
  }
  inputApi.setText(draft.text);
  return draft.text;
}

export function applyExternalTextInsertRequestToComposer({
  appliedRequestId,
  inputApi,
  request,
  requestFocus,
  scheduleDraftPersist,
  updateText,
}: {
  appliedRequestId: number | null;
  inputApi: Pick<
    LexicalChatInputHandle,
    | "getMarkdown"
    | "prependMentionIfMissing"
    | "setMention"
    | "setText"
    | "setTextWithPluginMentions"
  > | null;
  request: ExternalTextInsertRequest | null | undefined;
  requestFocus: () => void;
  scheduleDraftPersist: () => void;
  updateText: (text: string) => void;
}): number | null {
  if (!request || request.requestId === appliedRequestId) {
    return appliedRequestId;
  }
  if (!inputApi) {
    return appliedRequestId;
  }
  if (request.mode === "prepend-if-missing" && request.mention) {
    if (!inputApi.prependMentionIfMissing(request.mention)) {
      return request.requestId;
    }
    // Bug reason: After the installation is completed, if you play back the old prompt saved when you clicked, it will overwrite the user's edits during the installation.
    // The node-level prepend retains the editor's current mention and paragraph structure, and then reads the canonical draft from the editor.
    updateText(inputApi.getMarkdown());
    scheduleDraftPersist();
    requestFocus();
    return request.requestId;
  }
  if (request.mention && request.text.startsWith(request.mention.markdown)) {
    // Root cause: Before the store trial, only canonical text was transmitted, and Lexical could not know that the beginning link was a structured Plugin mention.
    // request also carries display-only node data; sending and draft fact sources still use the request.text original text.
    inputApi.setMention(request.mention, request.text.slice(request.mention.markdown.length));
  } else if (request.text.includes("](plugin://")) {
    // Recommended tasks can combine multiple plug-ins in the text; they are constructed into real mention nodes based on their original positions.
    inputApi.setTextWithPluginMentions(request.text);
  } else {
    inputApi.setText(request.text);
  }
  updateText(request.text);
  scheduleDraftPersist();
  requestFocus();
  return request.requestId;
}

function arePromptHistoryEntriesEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((entry, index) => entry === right[index]);
}

export interface ConversationComposerProps {
  statusContent?: ReactNode;
  queueContent?: ReactNode;

  snapshot: ConversationSnapshot | null;
  /** The real command has been issued and the authoritative input projection has not yet been taken over; directly consume the projection store without saving the display state. */
  inputPending?: boolean;
  /** Draft scope (sessionId; draft state null → "__draft__" scope). */
  lifecycle?: SessionLifecycleSnapshot;
  sessionId?: string | null;
  /** Skill catalog authority; after the draft warm-up is completed, it will be prewarmSessionId, and the task/draft identity will not be changed. */
  skillCatalogSessionId?: string | null;
  pluginUiSessionId?: string | null;
  /** There is no snapshot in the draft state, but you can still createSession for the first time. */
  draftMode?: boolean;
  /** renderer Current draft configuration intent; only overrides late prewarm projections under draftMode. */
  draftConfig?: Partial<SessionConfigState>;
  /** Full Draft owner injected by SessionPane; production paths are no longer directly overridden by the editor for persistent records. */
  composerDraft: V4ComposerDraft;
  rootDraftScopeKey?: string;
  /** Current draft scope incarnation; token is not reused when A₁→B→A₂. */
  composerDraftScopeToken: symbol;
  /** The input hot path only temporarily stores the current scope text and does not trigger parent render or synchronous disk writing. */
  stageComposerContent: (content: ComposerDraftContent) => void;
  /** Effect setup captures one-time life cycle closure; after switching, only the corresponding old scope will still be written back. */
  captureComposerContentLifecycleCommit: () => (content: ComposerDraftContent) => void;
  captureComposerSubmissionDraftTransaction: (
    content: ComposerDraftContent,
  ) => ComposerSubmissionDraftTransaction;
  persistComposerContent: (content: ComposerDraftContent) => void;
  updateComposerContent: (content: ComposerDraftContent) => void;
  replaceComposerDraft: (draft: Omit<V4ComposerDraft, "updatedAt">) => void;
  /** Whether the current Composer can construct a complete Submission; false when empty model or empty Reasoning. */
  submissionReady?: boolean;
  createSubmissionFromComposer?: () => ComposerSubmissionConfig | null;
  /** Only for sending frozen model dimensions; includes the merged value of draft initialization config and explicit intent. */
  telemetryDraftConfig?: Partial<SessionConfigState>;
  /**
   * Empty contextHeader (m5-composer-parity): workspace switching menu + Git branch
   * Switcher, rendered above the editor (same position as old ChatViewComposer contextHeaderContent).
   * Only the draft state is issued by the host; it will be empty after the session is established.
   */
  contextHeader?: ReactNode;
  /** Centered draft layout (old shouldUseCenteredDraftChatLayout): narrow max-w-2xl, remove sticky. */
  centered?: boolean;
  /** For input box layout, see ChatPromptEditor; inline is the single-line form of the Side Pane full view floating window. */
  layout?: "stacked" | "inline";
  /**
   * The working time of the conversation running in a single-line layout (the same value as the "working N seconds" of the streaming message),
   * The placeholder text is changed to "Working {duration}"; when undefined, the original placeholder is used.
   */
  workingDurationMs?: number;
  /**
   * v4 bottom dock blocking interaction id. When it exists, composer only hides and does not uninstall it, retaining drafts, attachments, and editor instances.
   */
  blockingRequestId?: string | null;
  disabled?: boolean;
  modelSelectionPending?: boolean;
  onRetryInitialization?: () => void;
  onRetryError?: () => void;
  /** Highspeed cards available for the current Task; only affects static identification and model locking. */
  highspeedCard?: HighspeedCardSnapshot | null;
  /**
   * Send path draw one-time activation request for new hit registration (value is cardId).
   * The activation effect will only be played when the current card is hit. Composer locks the entry method and then consumes it through callback; switching back, restoring and remounting will not replay.
   */
  highspeedActivationCardId?: string | null;
  onHighspeedActivationApplied?: (cardId: string) => void;
  /**
   * Whether to automatically focus the cursor on the input box after creating a new task/switching session/mounting (on by default).
   * When cutting multiple panes vertically, SessionPane.focused is passed in by the host. Only the focus pane is focused, and the background pane does not grab focus.
   */
  autoFocusEnabled?: boolean;
  /**
   * Whether window-level shortcut keys (voice input) are handled by Composer is determined by SessionPane according to the dialog area where the event target is located.
   * By default, Composer does not respond to such shortcut keys.
   */
  ownsKeyboardShortcut?: (event: KeyboardEvent) => boolean;
  /** Whether the current composer is running in the mobile web remote control shell. */
  isWebRemoteControl?: boolean;
  workspacePath: string;
  workspaceIdentity?: string;
  /** The session cwd of the managed worktree task; Hook the pending entry to allow the settings page to be discovered by worktree (D23). */
  worktreeCwd?: string;
  remoteSessionId?: string;
  /** Select fact that the SessionPane reads atomically from the target Host; Composer does not resolve the Host itself. */
  modelSelectionView?: ModelSelectionView | null;
  modelSelectionState?: ModelSelectionState;
  /** Explicit retry entry for Model Selection after first read failure. */
  modelSelectionReload?: () => void;
  modelSelectionRefresh?: () => Promise<ModelSelectionRefreshResult>;
  /** The draft state uses the preheated session as the attachment transaction carrier. */
  attachmentSessionId?: string | null;
  attachmentPut: AttachmentPutFn;
  onRuntimeRestart?: (listener: () => void) => () => void;
  /** Use it first when transport transport exposes runtime live state, instead of onRuntimeRestart. */
  onRuntimeLifecycle?: (listener: (state: "available" | "unavailable") => void) => () => void;
  provider?: PixCodeProvider;
  /** True visibility determined by the host pane and workspace mask together, for visible-only telemetry. */
  telemetryVisible?: boolean;
  /** Read the package identity when clicking send; the same frozen seed will continue to be reused after the second confirmation. */
  readPlanIdentitySnapshot?: () => PlanIdentitySnapshot;
  onSendText: (
    text: string,
    options?: ConversationComposerSendOptions,
  ) => Promise<ConversationComposerSendResult | void>;
  /** Throw the current input text to the parent component (editUserQuery uses composer text as newText). */
  onTextChange?: (text: string) => void;
  /** Queue withdraws the complete composer occupancy status read by admission; the attachment contains the uploading status. */
  onDraftStateChange?: (state: { hasContent: boolean; busy: boolean }) => void;
  onStop: () => void;
  /** Directory selected model (providerId/modelId); thought/revision is completed by the host from the latest projection. */
  onSelectModel: (
    provider: string,
    model: string,
    sourceModel: ModelSelectionSource | null,
    reasoningLevel?: string,
  ) => void | Promise<void>;
  /** Select the depth of thinking; at the same time, bring the model that the user sees when operating to avoid assigning thought to another model after asynchronous reflow. */
  onSelectThought: (thought: string, modelContext: { provider: string; model: string }) => void;
  onSwitchMode: (mode: string) => void;
  /** When prepare/configOptions fails, the custom provider chooses to go through the workspace recovery chain. */
  onRecoverCustomModelSelection?: (
    value: string,
    sourceModel: ModelSelectionSource | null,
  ) => Promise<void> | void;
  /** The /compact entry of the context usage panel (the host runs the v4 compact command). */
  onSendCompressionCommand?: (command: string) => void;
  /** One-time guidance bubble on model button (e.g. server-side rule switches draft model). */
  modelGuide?: ModelConfigSelectGuide | null;
  /** v4 session-level error (snapshot.control.lastError), displayed above the input box. */
  error?: PixCodeUiError | null;
  onDismissError?: () => void;
  /** There is no restoration action for the model banner available; shell navigation is injected by SessionPane, and the component does not directly operate the tab. */
  onOpenModelSettings?: () => void;
  onOpenModelUpgrade?: () => void;
  modelConfigTarget?: ChatErrorBannerModelConfigTarget;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  /**
   * Whether to listen to the global "join conversation" event (workspace file tree / artboard button).
   * When splitting the screen, only the primary pane is monitored to avoid inserting two copies with one click.
   */
  listenAddToChatEvents?: boolean;
  /**
   * External one-time text prefill requests (Example Prompt, etc.).
   * requestId ensures that backfill can still be triggered even if the same text can be retrieved twice in a row.
   */
  externalTextInsertRequest?: ExternalTextInsertRequest | null;
  onExternalTextInsertApplied?: (requestId: number) => void;
  /**
   * Composer editing mode (docs/ui/composer-edit-mode.md): The draft is switched to the edit scope, and the original draft remains in the original scope;
   * Just switch back to the editing mode to fully restore the original draft. Default = normal scope corresponding to sessionId.
   */
  draftScopeId?: string;
  /** When the current session CLI supports comment comments, the comment list provides the "Edit/Add Comment" entry (open the editing overlay at the text number). */
  selectionCommentEnabled?: boolean;
  /** The editing status bar is rendered at the top of the input box card. */
  editBar?: ReactNode;
  /** Increment when clicking the "Editing Below" placeholder at the original message position: only focus on the input box, without scrolling. */
  editFocusRequest?: number;
  /** Editing actions such as "Conversation + File Reset" in the status bar are incremental: follow the same submission process based on the current content. */
  editSubmitRequest?: number;
  /**
   * Callback after a submission has been accepted, attachments have been handed over, and the draft has been settled (scopeId = draft scope at the time of submission).
   * The composer editing state exits accordingly: it must be adopted later than the attachment, otherwise switching back to the original scope will treat the new attachment as unsent and clean it up.
   */
  onSubmissionSettled?: (scopeId: string) => void;
  /** The secondary screen session does not provide goal capabilities; the protocol layer will still refuse direct calls. */
  suppressGoalCommands?: boolean;
  /** App layer local slash commands (such as `/side`) are assembled by SessionPane according to the access control and then transparently transmitted. */
  appSlashCommands?: readonly AppSlashCommand[];
  /** Expose composer's drop route to the entire conversation pane/desktop draft title bar. */
  onDropTargetControllerChange?: RegisterConversationDropTarget;
}

function formatAttachmentLineCount(attachment: ChatComposerAttachment, locale: string): string {
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  return formatter.format(typeof attachment.lineCount === "number" ? attachment.lineCount : 0);
}

const WEB_ELEMENT_CONTEXT_IMAGE_OPTIONS: ContextImageAttachmentsOptions<WebElementContextComposerAttachment> =
  { toFiles: webElementScreenshotFiles, removeStrategy: "attached" };

function ConversationComposerImpl({
  statusContent,
  queueContent,

  snapshot,
  inputPending = false,
  lifecycle,
  sessionId = null,
  skillCatalogSessionId = sessionId,
  pluginUiSessionId = sessionId,
  draftMode = false,
  draftConfig,
  composerDraft,
  composerDraftScopeToken,
  rootDraftScopeKey,
  stageComposerContent,
  captureComposerContentLifecycleCommit,
  captureComposerSubmissionDraftTransaction,
  updateComposerContent,
  persistComposerContent,
  replaceComposerDraft,
  submissionReady = true,
  createSubmissionFromComposer,
  telemetryDraftConfig,
  contextHeader,
  centered = false,
  layout = "stacked",
  workingDurationMs,
  blockingRequestId = null,
  disabled: disabledProp = false,
  modelSelectionPending = false,
  onRetryInitialization,
  onRetryError,
  highspeedCard = null,
  highspeedActivationCardId = null,
  onHighspeedActivationApplied,
  autoFocusEnabled = true,
  ownsKeyboardShortcut,
  isWebRemoteControl = false,
  workspacePath,
  workspaceIdentity,
  worktreeCwd,
  remoteSessionId,
  modelSelectionView = null,
  modelSelectionState = MODEL_SELECTION_LOADING_STATE,
  modelSelectionReload,
  modelSelectionRefresh,
  attachmentSessionId = null,
  attachmentPut,
  onRuntimeRestart,
  onRuntimeLifecycle,
  provider,
  telemetryVisible = true,
  readPlanIdentitySnapshot,
  onSendText,
  onTextChange,
  onDraftStateChange,
  onStop,
  onSelectModel,
  onSelectThought,
  onSwitchMode,
  onRecoverCustomModelSelection,
  onSendCompressionCommand,
  modelGuide = null,
  error,
  onDismissError,
  onOpenModelSettings,
  onOpenModelUpgrade,
  modelConfigTarget = "local",
  onOpenCodeViewer,
  listenAddToChatEvents = true,
  externalTextInsertRequest = null,
  onExternalTextInsertApplied,
  draftScopeId: draftScopeIdProp,
  selectionCommentEnabled = false,
  editBar,
  editFocusRequest = 0,
  editSubmitRequest = 0,
  onSubmissionSettled,
  suppressGoalCommands = false,
  appSlashCommands,
  onDropTargetControllerChange,
}: ConversationComposerProps) {
  const remoteAvailable = useRemoteConversationAvailable();
  const remoteController = useOptionalRemoteWorkspaceController();
  const reconnectProject = useRemoteProjectReconnect();
  const remoteKind = useOptionalTabStore((state) =>
    state.tabs.find(
      (tab) =>
        tab.kind === "workspace" &&
        (tab.workspaceIdentity?.trim() || tab.workspacePath) ===
          (workspaceIdentity?.trim() || workspacePath),
    ),
  );
  const [targetSelectionPending, setTargetSelectionPending] = useState(false);
  const targetSelectionPendingRef = useRef(false);
  const updateTargetSelectionPending = useCallback((pending: boolean) => {
    targetSelectionPendingRef.current = pending;
    setTargetSelectionPending(pending);
  }, []);
  const disabled = disabledProp || !remoteAvailable || targetSelectionPending;
  const { intl, locale } = usePixCodeIntl();
  const services = useOptionalServices();
  const conversationTelemetry = useScopedConversationTelemetrySupervisor({
    workspacePath,
    ...(workspaceIdentity ? { workspaceIdentity } : {}),
    ...(remoteSessionId ? { remoteSessionId } : {}),
  });
  const draftScopeId =
    draftScopeIdProp ??
    sessionId ??
    (rootDraftScopeKey ? `${V4_DRAFT_SCOPE_ROOT}:${rootDraftScopeKey}` : V4_DRAFT_SCOPE_ROOT);
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const configPickerScopeKey = `${workspaceKey}\0${draftScopeId}`;
  const [reloadText, setReloadText] = useState(false);
  const reloadTextRef = useRef(false);
  const [textPresence, setTextPresence] = useState({ raw: false, trimmed: false });
  const textPresenceRef = useRef(textPresence);
  textPresenceRef.current = textPresence;
  const [pending, setPending] = useState(false);
  const [presentedHighspeedCardId, setPresentedHighspeedCardId] = useState<string | null>(null);
  const [highspeedSweepActive, setHighspeedSweepActive] = useState(false);
  const highspeedCardId = highspeedCard?.cardId ?? null;
  const highspeedEntrance = useHighspeedComposerEntrance({
    cardId: highspeedCardId,
    activationCardId: highspeedActivationCardId,
    onActivationApplied: onHighspeedActivationApplied,
  });
  const highspeedEntranceAnimated = highspeedEntrance === "activation";
  // Resumption of admission (switching back to Task, snapshot recovery, remounting) does not require diffusion and handover, and the model and countdown will be displayed as soon as the card appears.
  const highspeedPresented =
    highspeedCardId !== null &&
    (!highspeedEntranceAnimated || presentedHighspeedCardId === highspeedCardId);
  const handleHighspeedModelTransitionStart = useCallback(() => {
    // Only the identity of the card that has completed the visual handover is recorded, and the validity or sending status of the card is not changed.
    setPresentedHighspeedCardId(highspeedCardId);
  }, [highspeedCardId]);
  useEffect(() => {
    // Sweeping light is an activation effect and is only played once after the handover of a new hit in draw.
    if (!highspeedPresented || !highspeedEntranceAnimated) {
      setHighspeedSweepActive(false);
      return;
    }
    const timer = window.setTimeout(() => setHighspeedSweepActive(true), 1_900);
    return () => window.clearTimeout(timer);
  }, [highspeedEntranceAnimated, highspeedPresented]);
  const [configPickerState, setConfigPickerState] = useState<{
    scopeKey: string;
    activePicker: V4ComposerConfigPicker | null;
  }>(() => ({
    scopeKey: configPickerScopeKey,
    activePicker: null,
  }));
  // fixed key of SessionPane Will cross task/draft Reuse composer,old picker owner
  // So follow the instance into the new scope. Synchronization is reset to zero before submitting a new scope portal to avoid the menu flashing for one frame;
  // Subsequent close events arriving from the old Radix layer are discarded by the scope guard below.
  if (configPickerState.scopeKey !== configPickerScopeKey) {
    setConfigPickerState({
      scopeKey: configPickerScopeKey,
      activePicker: null,
    });
  }
  const activeConfigPicker =
    configPickerState.scopeKey === configPickerScopeKey ? configPickerState.activePicker : null;
  const handleConfigPickerOpenChange = useCallback(
    (picker: V4ComposerConfigPicker, open: boolean) => {
      // Three Radix modals after composer content restores pointer-events for navigation rail
      // The independent open state of the picker will compete in the same pointerdown, and the old layer cannot be dismissed reliably.
      // The closing callback may be later than the opening callback of the sibling picker, only allowing it to clean itself up and avoid accidentally closing the taker.
      setConfigPickerState((current) => {
        if (current.scopeKey !== configPickerScopeKey) {
          return current;
        }
        return {
          scopeKey: current.scopeKey,
          activePicker: resolveV4ComposerConfigPickerState(current.activePicker, picker, open),
        };
      });
    },
    [configPickerScopeKey],
  );
  const [heldQueueConfirmation, setHeldQueueConfirmation] = useState<{
    queueItemIds: readonly string[];
    telemetrySeed: ConversationPromptTelemetrySeed;
    requestedDelivery?: "startNow" | "queue" | "guide";
  } | null>(null);
  const [sendTooltipOpen, setSendTooltipOpen] = useState(false);
  // submit reads the latest text/pending via ref to avoid the callback changing the reference with each input.
  const textRef = useRef("");
  const contentRevisionRef = useRef(0);
  const pendingRef = useRef(false);
  const uiStore = useContext(StoreContext);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  // Points to the latest rendered submit: it will re-read the latest attachments, references and sendable status after waiting for speech recognition.
  const latestSubmitRef = useRef<ComposerSubmit | null>(null);
  // This line was broken once: composer originally read a parallel sharedContextImport prop, but SessionPane never
  // Pass it through (full `sharedContextImport=` zero hits), so the first message never has sharedContextRefs.
  // Now it is deduced from the snapshot that must be obtained. For the reason and boundary, see resolveAttachableShareContext.
  const activeShareContext = resolveAttachableShareContext(snapshot?.sharedContextImport);
  const pendingShareContext = activeShareContext?.status === "pending" ? activeShareContext : null;
  const inputApiRef = useRef<LexicalChatInputHandle | null>(null);
  // Voice input is only available on the desktop (docs/chat/composer-voice-input.md); it is not displayed on the mobile phone remote control.
  // When the input box is unavailable (disabled, or hidden by the approval/Q&A card), voice input is also unavailable: buttons are disabled, shortcut keys are not registered,
  // Recording in progress canceled. Buttons, shortcut keys and hooks share this value.
  const voiceInputBlocked = disabled || blockingRequestId !== null;
  const voiceInput = useComposerVoiceInput({
    inputApiRef,
    sessionId,
    enabled: !isWebRemoteControl,
    blocked: voiceInputBlocked,
  });
  const settleVoiceInput = voiceInput.settle;
  const voiceInputShortcut = useVoiceInputShortcut({
    enabled: voiceInput.available && remoteAvailable && !voiceInputBlocked,
    ownsEvent: ownsKeyboardShortcut,
    inputApiRef,
    state: voiceInput.state,
    toggle: voiceInput.toggle,
  });
  const composerMountedRef = useRef(true);
  useEffect(() => {
    composerMountedRef.current = true;
    return () => {
      composerMountedRef.current = false;
    };
  }, []);
  const commandResolutionCleanupsRef = useRef(new Set<() => void>());
  const reportedErrorKeysRef = useRef(new Set<string>());
  const isMobileTextInputViewport = useIsMobileTextInputViewport();
  const primaryModifierPressed = usePrimaryFollowupModifier();
  const appleKeyboardPlatform = isAppleKeyboardPlatform();
  // Bugfix: After M3 deletes the old ChatView, M5 only restores the false hardcoding on the desktop, and the registered mobile phone remote control
  // The wiring was not patched, causing Enter to be sent by mistake. Restore the old semantics: Enter in the mobile viewport to wrap the line and use the button to send;
  // Desktop still maintains viewport access by resolveChatEnterSubmits Enter sends.
  const enterSubmits = resolveChatEnterSubmits({
    isMobileTextInputViewport,
    preferEnterNewline: isWebRemoteControl,
  });
  // Reason for repair: After the old ChatView was deleted, the iOS anti-focus magnification wiring was not migrated to v4 composer.
  // The mobile web remote control input box will re-trigger Safari's page zoom.
  const avoidIosInputFocusZoom = shouldAvoidIosInputFocusZoom({
    isMobileTextInputViewport,
    isWebRemoteControl,
  });
  // Bugfix: After the mobile phone remote control puts the complete capability description into the absolute positioning placeholder, the three lines of English will be skipped
  // 40px editing area and covering the toolbar. The mobile version uses short copy and is limited to two lines; the desktop version continues to retain the complete prompt.
  const compactMobilePlaceholder = isWebRemoteControl && isMobileTextInputViewport;
  const sendShortcut = resolveChatEnterShortcut({ enterSubmits });
  const updateText = useCallback(
    (next: string) => {
      textRef.current = next;
      const reload = next.trim() === "/reload";
      if (reloadTextRef.current !== reload) {
        reloadTextRef.current = reload;
        setReloadText(reload);
      }
      contentRevisionRef.current += 1;
      advanceComposerDraftRevision(workspacePath, workspaceIdentity);
      const nextPresence = { raw: next.length > 0, trimmed: next.trim().length > 0 };
      const currentPresence = textPresenceRef.current;
      if (
        currentPresence.raw !== nextPresence.raw ||
        currentPresence.trimmed !== nextPresence.trimmed
      ) {
        textPresenceRef.current = nextPresence;
        setTextPresence(nextPresence);
      }
      onTextChange?.(next);
    },
    [onTextChange, workspaceIdentity, workspacePath],
  );

  const initialization = snapshot?.runtimeInitialization;
  const runtimeBlocked =
    (initialization !== undefined && initialization.status !== "ready") ||
    (lifecycle !== undefined && lifecycle.state !== "ready");

  // ── Full attachment link (select/paste/drag/drawboard/pre-upload/access control)──
  const attachmentsApi = useComposerAttachments({
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
    scopeId: draftScopeId,
    attachmentSessionId,
    attachmentPut,
    onRuntimeRestart,
    onRuntimeLifecycle,
    disabled: disabled || runtimeBlocked,
    listenAddToChatEvents: listenAddToChatEvents && !disabled && !runtimeBlocked,
  });
  // Align legacy useChatComposer: window-level dragover will pre-light before pointer enters ChatView
  // The entire chat area and desktop draft title bar; the copy of the workspace payload takes precedence over system attachments.
  const { externalFileDragging, workspaceFileDragging } = usePromptEditorDragState({
    enableExternalFileDrop: true,
    enableWorkspaceFileDrop: true,
  });
  const handleConversationDragOver = useCallback(
    (event: DragEvent<HTMLElement>) => {
      attachmentsApi.handleDragOverComposer(event);
    },
    [attachmentsApi.handleDragOverComposer],
  );
  const handleConversationDragLeave = useCallback(
    (event: DragEvent<HTMLElement>) => {
      attachmentsApi.handleDragLeaveComposer(event);
    },
    [attachmentsApi.handleDragLeaveComposer],
  );
  const handleConversationDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      const workspaceFilePayload = readWorkspaceFileDragPayload(event.dataTransfer);
      if (workspaceFilePayload) {
        // The file tree payload has different semantics from OS File[]: only mentions are inserted and never enter the upload queue.
        event.preventDefault();
        attachmentsApi.handleDropComposer(event);
        appendWorkspaceFileMentionToComposer({
          inputApiRef,
          currentMarkdown: inputApiRef.current?.getMarkdown() ?? textRef.current,
          payload: workspaceFilePayload,
          workspacePath,
          workspaceIdentity,
          onTextChange: updateText,
        });
        return;
      }
      attachmentsApi.handleDropComposer(event);
    },
    [attachmentsApi.handleDropComposer, updateText, workspaceIdentity, workspacePath],
  );
  const conversationDragKind = workspaceFileDragging
    ? "workspace"
    : externalFileDragging
      ? "attachment"
      : (attachmentsApi.composerDragKind ??
        (attachmentsApi.isDraggingOverComposer ? "attachment" : null));
  const dropTargetController = useMemo<ConversationDropTargetController>(
    () => ({
      active: conversationDragKind !== null,
      kind: conversationDragKind,
      onDragOver: handleConversationDragOver,
      onDragLeave: handleConversationDragLeave,
      onDrop: handleConversationDrop,
    }),
    [
      conversationDragKind,
      handleConversationDragLeave,
      handleConversationDragOver,
      handleConversationDrop,
    ],
  );
  useLayoutEffect(
    () => onDropTargetControllerChange?.(dropTargetController),
    [dropTargetController, onDropTargetControllerChange],
  );
  const [attachmentPreviewIndex, setAttachmentPreviewIndex] = useState(0);
  const [attachmentPreviewOpen, setAttachmentPreviewOpen] = useState(false);
  const [pdfAttachmentPreview, setPdfAttachmentPreview] =
    useState<ChatMediaAttachmentPreviewTarget | null>(null);
  const [pdfAttachmentPreviewOpen, setPdfAttachmentPreviewOpen] = useState(false);
  const attachmentPreviewTitle = intl.formatMessage({
    id: "chat.attachments.preview.open",
  });
  const videoAttachmentPreviewTitle = intl.formatMessage({
    id: "chat.attachments.preview.openVideo",
  });
  const hasAttachments = attachmentsApi.hasAttachments;
  const {
    contexts: webElementContexts,
    hasContexts: hasWebElementContexts,
    removeContextByUser: removeWebElementContextByUser,
    clearContextsByUser: clearWebElementContextsByUser,
    removeSentContexts: removeSentWebElementContexts,
  } = useWebElementContexts({
    workspacePath,
    workspaceIdentity,
    // When queue is withdrawn and waiting for ACK, composer is disabled; global add-to-chat should also be blocked at this time.
    // Write the web page context to avoid hitting the new draft in the ACK window after successful authoritative deletion.
    listenAddToChatEvents: listenAddToChatEvents && !disabled,
    scopeId: draftScopeId,
  });
  // The element clicked in design mode (inline) is the element token in the text; the "select element" on ordinary web pages is still the element label above the input box
  const [inlineWebElementContexts, pillWebElementContexts] = useMemo(() => {
    const inline: WebElementContextComposerAttachment[] = [];
    const pill: WebElementContextComposerAttachment[] = [];
    for (const context of webElementContexts) (context.inline ? inline : pill).push(context);
    return [inline, pill];
  }, [webElementContexts]);
  const elementMentions = useMemo(
    () =>
      inlineWebElementContexts.map((context) => ({
        id: context.id,
        label: context.accessibleName || context.text || context.tagName.toLowerCase(),
      })),
    [inlineWebElementContexts],
  );
  const elementMentionPlugin = useMemo(
    () => (
      <ElementMentionSyncPlugin
        mentions={elementMentions}
        onRemovedByUser={(ids) => ids.forEach(removeWebElementContextByUser)}
      />
    ),
    [elementMentions, removeWebElementContextByUser],
  );
  // Screenshot of the design mode element token → The image attachment of this composer (pre-uploaded, sent with the message), but the thumbnail is not displayed in the attachment line: the token is already in the text.
  // The token overwrites/delete/removes when switching sessions (the old scope is removed when switching sessions). Ordinary web page element cards do not have screenshots (Feedback 11-05).
  const webElementScreenshotIds = useContextImageAttachments(
    inlineWebElementContexts,
    attachmentsApi,
    WEB_ELEMENT_CONTEXT_IMAGE_OPTIONS,
  );
  // Screenshots of failed uploads are displayed as usual (!3450 SG-03): Failure will block sending, and users will not be able to see the reason and retry entry if they are hidden.
  const isHiddenWebElementScreenshot = useCallback(
    (attachment: { id: string; uploadStatus?: string }) =>
      webElementScreenshotIds.has(attachment.id) && attachment.uploadStatus !== "failed",
    [webElementScreenshotIds],
  );
  // The context attached to the plug-in UI via ui/update-model-context; received by sessionId and cleared when sent.
  const {
    contexts: pluginUiContexts,
    hasContexts: hasPluginUiContexts,
    removeContext: removePluginUiContext,
    clearContexts: clearPluginUiContexts,
  } = usePluginUiModelContexts({ sessionId: pluginUiSessionId, workspacePath, workspaceIdentity });
  // The image block in the context → the image attachment of this composer, sent with the next round.
  usePluginUiContextImages(pluginUiContexts, attachmentsApi);
  const {
    references: pptxElementReferences,
    hasReferences: hasPptxElementReferences,
    removeReference: removePptxElementReference,
    clearReferences: clearPptxElementReferences,
  } = usePptxElementReferences({
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
    listenAddToChatEvents: listenAddToChatEvents && !disabled,
    scopeId: draftScopeId,
  });
  const openPptxElementReference = useOpenPptxElementReference({
    workspacePath,
    workspaceIdentity,
    remoteSessionId,
    onOpenCodeViewer,
  });
  const {
    references: conversationSelectionReferences,
    limitReason: conversationSelectionLimitReason,
    removeReference: removeConversationSelectionReference,
    clearReferences: clearConversationSelectionReferences,
  } = useConversationSelectionReferences({
    // The session reference in editing state belongs to the edit scope and cannot be shared with the original draft.
    sessionId: draftScopeIdProp ?? sessionId,
    workspaceKey,
    draftScopeKey: rootDraftScopeKey,
    liveSourceRows: draftScopeIdProp ? null : snapshot?.rows,
  });
  const hasConversationSelectionReferences = conversationSelectionReferences.length > 0;

  // ──Draft per-session persistence (not lost when switching sessions/refreshing; mention pill is retained through editorStateJson)──
  const draftScopeRef = useRef(draftScopeId);
  const editorDraftScopeTokenRef = useRef(composerDraftScopeToken);
  const draftTargetRef = useRef({
    workspacePath,
    workspaceIdentity,
    scopeId: draftScopeId,
    scopeToken: composerDraftScopeToken,
  });
  const ownerDraftRef = useRef({
    draft: composerDraft,
    workspacePath,
    workspaceIdentity,
    scopeId: draftScopeId,
  });
  const draftPersistTimerRef = useRef<number | null>(null);
  const activeSubmissionDraftTransactionRef = useRef<ComposerSubmissionDraftTransaction | null>(
    null,
  );

  const snapshotDraftOfEditor = useCallback((): {
    text: string;
    editorStateJson?: string;
  } => {
    let currentText = textRef.current;
    let editorStateJson: string | undefined;
    try {
      const inputApi = inputApiRef.current;
      const editorState = inputApi?.getEditorState();
      if (inputApi && editorState) {
        // Root cause of the bug: The IME candidate phase does not publish text to React, and textRef will temporarily lag behind Lexical.
        // The life cycle flush must directly read the editor facts, otherwise the draft will be lost when compositionend switches tasks or closes the window.
        currentText = inputApi.getMarkdown();
        editorStateJson = JSON.stringify(editorState.toJSON());
      }
    } catch (error) {
      logger.warn(`[v4-composer] Draft editorState serialization failed: ${String(error)}`);
    }
    return currentText.trim()
      ? { text: currentText, ...(editorStateJson ? { editorStateJson } : {}) }
      : { text: "" };
  }, []);

  useEffect(() => {
    // The new scope already contains the project identity; you cannot just match the old bare __draft__ and miss the current editor.
    if (!draftScopeId.startsWith(V4_DRAFT_SCOPE_ROOT)) return;
    return registerV4ComposerDraftReader(workspaceKey, () => ({
      draft: { ...ownerDraftRef.current.draft, ...snapshotDraftOfEditor() },
      attachments: attachmentsApi.attachments,
    }));
  }, [draftScopeId, workspaceKey, snapshotDraftOfEditor, attachmentsApi.attachments]);

  const persistDraftNow = useCallback(
    (scopeId: string) => {
      if (activeSubmissionDraftTransactionRef.current?.matchesTarget(composerDraftScopeToken)) {
        return;
      }
      const content = snapshotDraftOfEditor();
      if (scopeId === draftScopeRef.current) {
        persistComposerContent(content);
        return;
      }
    },
    [composerDraftScopeToken, snapshotDraftOfEditor, persistComposerContent],
  );

  const scheduleDraftPersist = useCallback(() => {
    if (typeof window === "undefined") return;
    stageComposerContent({ text: textRef.current });
    if (draftPersistTimerRef.current !== null) {
      window.clearTimeout(draftPersistTimerRef.current);
    }
    draftPersistTimerRef.current = window.setTimeout(() => {
      draftPersistTimerRef.current = null;
      persistDraftNow(draftScopeRef.current);
    }, 350);
  }, [persistDraftNow, stageComposerContent]);

  // ── Auto focus (new task/switch session/return the cursor to the input box after mounting)──
  // Trigger source: startDraft incremented draftFocusVersion (covering Cmd/Ctrl+N and all "New Task" entries),
  // sessionId→draftScopeId change (switch session/switch draft), and mount. The positioning of the three focuses on the intention; because it meets the needs
  // During the connected session, composer is temporarily disabled, and the focus intent is temporarily stored and will be honored once it becomes editable.
  const draftFocusVersion = usePixCodeSessionStore(
    (state) => state.getWorkspaceState(workspacePath, workspaceIdentity).draftFocusVersion,
  );
  useEffect(() => {
    if (!draftScopeId.startsWith(V4_DRAFT_SCOPE_ROOT)) return;
    const attachments = consumeV4ComposerDraftAttachments(workspaceKey, draftFocusVersion);
    if (attachments) attachmentsApi.restoreDraftAttachments(attachments);
  }, [draftFocusVersion, draftScopeId, workspaceKey, attachmentsApi.restoreDraftAttachments]);
  const pendingFocusRef = useRef(false);
  // Whether this focus is triggered by the program (see flushPendingFocus) allows send_input_focus to filter non-user actions.
  const programmaticFocusRef = useRef(false);
  // The send key and Enter share the same form submit; the button onClick is triggered earlier than submit.
  // This distinguishes the send_trigger of send_click and resets it back to the default shortcut immediately after reading.
  const sendTriggerRef = useRef<"button" | "shortcut">("shortcut");
  // The modifier key is clicked before form submit; only the delivery reversal intention of this beat is saved here, and it is cleared after submit consumption.
  const reversePointerDeliveryRef = useRef(false);
  const appliedExternalTextInsertRequestRef = useRef<number | null>(null);
  // The decision-making parameter is read through ref to avoid pouring autoFocusEnabled/disabled/viewport into the scope effect dependency.
  // Trigger redundant draft replays (disabled changes should not replay drafts).
  const focusOptsRef = useRef<ComposerAutoFocusOptions>({
    autoFocusEnabled,
    disabled,
    isMobileViewport: isMobileTextInputViewport,
  });
  focusOptsRef.current = {
    autoFocusEnabled,
    disabled,
    isMobileViewport: isMobileTextInputViewport,
  };
  const flushPendingFocus = useCallback(() => {
    if (!pendingFocusRef.current) return;
    if (resolveComposerAutoFocus(focusOptsRef.current) !== "focus-now") return;
    if (!inputApiRef.current) return;
    pendingFocusRef.current = false;
    // Programmatic focus and the user clicking on the input box will trigger the same DOM focus event; after setting, handleEditorFocus
    // Consumption to avoid misreporting "switch session/mount refocus/refocus after context block removal" as send_input_focus.
    const focusInput = () => {
      // Connection recovery may occur later than the user opening an overlay such as Git; the old focus intent cannot grab focus and trigger an external closure of the overlay.
      if (document.activeElement?.closest('[data-slot="popover-content"], [role="dialog"]')) return;
      programmaticFocusRef.current = true;
      inputApiRef.current?.focus();
    };
    // Lexical root may be ready one frame later, and focus is queued to the next frame (same timing as draft backfill).
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(focusInput);
    } else {
      focusInput();
    }
  }, []);
  const requestComposerFocus = useCallback(() => {
    if (resolveComposerAutoFocus(focusOptsRef.current) === "skip") return;
    pendingFocusRef.current = true;
    flushPendingFocus();
  }, [flushPendingFocus]);

  const handleCodeCommentRemoved = useCallback(
    (comment: Parameters<typeof removeCodeCommentPreview>[0]) => {
      removeCodeCommentPreview(comment, services?.broadcastService);
    },
    [services?.broadcastService],
  );
  const {
    contexts: codeCommentContexts,
    hasContexts: hasCodeCommentContexts,
    removeContext: removeCodeCommentContext,
    clearContexts: clearCodeCommentContexts,
    getContexts: getCodeCommentContexts,
  } = useCodeCommentContexts({
    // queue withdraws waiting for ACK while composer is disabled; maintains the same write access as the web page context.
    listenAddToChatEvents: listenAddToChatEvents && !disabled,
    onContextRemoved: handleCodeCommentRemoved,
    requestFocus: requestComposerFocus,
    scopeKey: `${workspaceKey}\0${draftScopeId}`,
  });

  // When leaving the edit scope of the composer editing state (cancel, switch targets), discard the uncommitted attachments;
  // Submitted attachments have been adopted and removed during settlement, leaving only the parts that need to be cleaned according to the unsent rules.
  const previousDraftScopeIdRef = useRef(draftScopeId);
  useEffect(() => {
    const previousScopeId = previousDraftScopeIdRef.current;
    previousDraftScopeIdRef.current = draftScopeId;
    if (previousScopeId === draftScopeId || !isComposerEditScopeId(previousScopeId)) return;
    attachmentsApi.clearAttachments(
      undefined,
      buildComposerAttachmentScopeKey(workspacePath, workspaceIdentity, previousScopeId),
    );
  }, [attachmentsApi, draftScopeId, workspaceIdentity, workspacePath]);

  const lastEditFocusRequestRef = useRef(editFocusRequest);
  useEffect(() => {
    if (lastEditFocusRequestRef.current === editFocusRequest) return;
    lastEditFocusRequestRef.current = editFocusRequest;
    // Placeholder clicks are the user's explicit intent: direct focus, not subject to auto-focus policies, and no scrolling of the timeline.
    inputApiRef.current?.focus();
  }, [editFocusRequest]);

  // The last draft has been loaded into Lexical's edit scope; only used for displaying the top content of the edit state.
  const [appliedDraftScopeId, setAppliedDraftScopeId] = useState<string | null>(null);
  // Scope switching: first drop the old scope draft, and then restore the new scope (editorStateJson takes priority, and returns to plain text).
  useEffect(() => {
    const previousTarget = draftTargetRef.current;
    const targetChanged =
      previousTarget.scopeId !== draftScopeId ||
      previousTarget.workspacePath !== workspacePath ||
      previousTarget.workspaceIdentity !== workspaceIdentity;
    let transferredDraft: ReturnType<typeof snapshotDraftOfEditor> | null = null;
    if (
      targetChanged &&
      !activeSubmissionDraftTransactionRef.current?.matchesTarget(previousTarget.scopeToken)
    ) {
      if (draftPersistTimerRef.current !== null) {
        window.clearTimeout(draftPersistTimerRef.current);
        draftPersistTimerRef.current = null;
      }
      const previousDraft = snapshotDraftOfEditor();
      const shouldTransferDraft =
        previousTarget.scopeId.startsWith(V4_DRAFT_SCOPE_ROOT) &&
        draftScopeId.startsWith(V4_DRAFT_SCOPE_ROOT) &&
        consumeV4ComposerDraftWorkspaceTransferRequest({
          sourceWorkspacePath: previousTarget.workspacePath,
          sourceWorkspaceIdentity: previousTarget.workspaceIdentity,
          targetWorkspacePath: workspacePath,
          targetWorkspaceIdentity: workspaceIdentity,
        });
      if (shouldTransferDraft) {
        // Unbinding the project only changes the cwd of the draft; the input text, mention editor state, and attachments in the component continue to be retained.
        replaceComposerDraft({ ...ownerDraftRef.current.draft, ...previousDraft });
        transferredDraft = previousDraft;
      }
    }
    draftScopeRef.current = draftScopeId;
    draftTargetRef.current = {
      workspacePath,
      workspaceIdentity,
      scopeId: draftScopeId,
      scopeToken: composerDraftScopeToken,
    };

    const draft = transferredDraft ?? composerDraft;
    const restoreDraftInto = (api: LexicalChatInputHandle) => {
      // When Composer is reused across sessions, the recovery text is also pushed into the same undo stack, leaving the old session content.
      // Disconnect the old history before backfilling the new scope; the token will be used for promotions, and the text will be used for project unbinding, without ending the editing cycle.
      if (editorDraftScopeTokenRef.current !== composerDraftScopeToken && !transferredDraft) {
        api.clearHistory();
      }
      editorDraftScopeTokenRef.current = composerDraftScopeToken;
      if (!draft) {
        if (textRef.current) {
          api.clear();
          updateText("");
        }
        return;
      }
      updateText(
        restorePersistedComposerDraftIntoInput({
          draft,
          inputApi: api,
          onEditorStateError: (error) => {
            logger.warn(
              `[v4-composer] Draft editorState recovery failed and returned to plain text: ${String(error)}`,
            );
          },
        }),
      );
    };
    let unsubscribeSettled: (() => void) | null = null;
    const applyDraft = () => {
      const api = inputApiRef.current;
      if (api) restoreDraftInto(api);
      // Display the top content of the editing state in the same frame as the draft text (see editPresentationReady); when the input box is not ready
      // There is no text to wait for, and it must be released, otherwise the editing status bar (including "Cancel") will not appear.
      if (isComposerEditScopeId(draftScopeId)) {
        flushSync(() => setAppliedDraftScopeId(draftScopeId));
      }
      if (!api) return;
      // Bug root cause (R3A-B-07): When ACK is lost, the transmission is rejected first, and the submission body is restored to the draft; then the connection is disconnected.
      // SessionPane disappears together with the uninstallation of this component and the settlement subscription in the closure. After reconnecting and re-hanging, the text is backfilled from the draft.
      // The authoritative projection arrives but no one clears it. If the user clicks send again, it will be assigned again. Here, after backfilling, the module-level ledger
      // Claim the unsettled submission of this scope: if the settlement has arrived, it will be cleared synchronously, otherwise it will wait until it arrives.
      const restoredText = draft?.text ?? "";
      const restoredRevision = contentRevisionRef.current;
      unsubscribeSettled = subscribeComposerSubmissionSettled(
        `${workspaceKey}\0${draftScopeId}`,
        (submission) => {
          // Only clear the text that "is indeed that submission and the user has not continued editing on it"; the editor will backfill the text
          // If it is consistent with the original submission after reserialization, it will also be considered unedited.
          if (submission.text !== restoredText) return;
          if (
            contentRevisionRef.current !== restoredRevision &&
            textRef.current !== submission.text
          ) {
            return;
          }
          inputApiRef.current?.clear();
          updateText("");
          updateComposerContent({ text: "" });
        },
      );
      // After the draft is restored, return the cursor to the input box (switch session/switch draft/mount); the connected session will be honored after it becomes editable.
      requestComposerFocus();
    };
    // Lexical root may be ready one frame later; draft resumes in the next frame (same timing as the old initialValue backfill).
    if (typeof requestAnimationFrame === "function") {
      const frame = requestAnimationFrame(applyDraft);
      return () => {
        cancelAnimationFrame(frame);
        unsubscribeSettled?.();
      };
    }
    applyDraft();
    return () => unsubscribeSettled?.();
    // Dependencies converge to scope/workspace: draft recovery should only occur on scope switches or workspace switches.
  }, [
    draftScopeId,
    composerDraftScopeToken,
    persistDraftNow,
    requestComposerFocus,
    snapshotDraftOfEditor,
    updateText,
    updateComposerContent,
    workspaceIdentity,
    workspacePath,
    replaceComposerDraft,
  ]);

  useEffect(() => {
    ownerDraftRef.current = {
      draft: composerDraft,
      workspacePath,
      workspaceIdentity,
      scopeId: draftScopeId,
    };
  }, [composerDraft, draftScopeId, workspaceIdentity, workspacePath]);

  // External prefilling and scope restoration may occur in the same round. If the prefilled effect is executed first, subsequent restores will use the old draft.
  // Overrides the Example Prompt the user just clicked; therefore the single insert request must be applied and confirmed after the scope is restored.
  useEffect(() => {
    if (!externalTextInsertRequest) return;
    const applyRequest = () => {
      const nextAppliedRequestId = applyExternalTextInsertRequestToComposer({
        appliedRequestId: appliedExternalTextInsertRequestRef.current,
        inputApi: inputApiRef.current,
        request: externalTextInsertRequest,
        requestFocus: requestComposerFocus,
        scheduleDraftPersist,
        updateText,
      });
      const applied = nextAppliedRequestId === externalTextInsertRequest.requestId;
      appliedExternalTextInsertRequestRef.current = nextAppliedRequestId;
      if (applied) {
        onExternalTextInsertApplied?.(externalTextInsertRequest.requestId);
      }
      return applied;
    };
    if (applyRequest()) return;
    if (typeof requestAnimationFrame !== "function") return;
    const frame = requestAnimationFrame(applyRequest);
    return () => cancelAnimationFrame(frame);
  }, [
    externalTextInsertRequest,
    onExternalTextInsertApplied,
    requestComposerFocus,
    scheduleDraftPersist,
    updateText,
  ]);

  // Create a new task (including Cmd/Ctrl+N that has been repeated in the draft state, and the scope remains unchanged): startDraft increments the nonce and refocuses.
  const lastFocusVersionRef = useRef(draftFocusVersion);
  useEffect(() => {
    if (lastFocusVersionRef.current === draftFocusVersion) return;
    lastFocusVersionRef.current = draftFocusVersion;
    requestComposerFocus();
  }, [draftFocusVersion, requestComposerFocus]);

  // When switching to the session that needs to be connected, disabled=true, focusing on the intention defer; when the connection is completed, disabled→false is honored once.
  useEffect(() => {
    flushPendingFocus();
  }, [disabled, flushPendingFocus]);

  // Place the current draft before refreshing/closing the window.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const commitLifecycleContent = captureComposerContentLifecycleCommit();
    const flush = () => persistDraftNow(draftScopeRef.current);
    window.addEventListener("pagehide", flush);
    window.addEventListener("blur", flush);
    return () => {
      if (!activeSubmissionDraftTransactionRef.current?.matchesTarget(composerDraftScopeToken)) {
        commitLifecycleContent(snapshotDraftOfEditor());
      }
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("blur", flush);
      if (draftPersistTimerRef.current !== null) {
        window.clearTimeout(draftPersistTimerRef.current);
        draftPersistTimerRef.current = null;
      }
      for (const cleanup of commandResolutionCleanupsRef.current) cleanup();
      commandResolutionCleanupsRef.current.clear();
    };
  }, [
    captureComposerContentLifecycleCommit,
    composerDraftScopeToken,
    persistDraftNow,
    snapshotDraftOfEditor,
  ]);

  // ── prompt history (per-workspace localStorage, ↑/↓ navigation consumed by PromptHistoryPlugin)──
  const [promptHistory, setPromptHistory] = useState<readonly string[]>(() =>
    readPromptHistoryEntries(workspacePath),
  );
  useEffect(() => {
    setPromptHistory(readPromptHistoryEntries(workspacePath));
  }, [workspacePath]);

  const mode = snapshot?.inputRouting.mode ?? "startNow";
  const modifiedEnterSubmits = shouldEnableModifiedEnterSubmit({
    inputRoutingMode: mode,
    isMobileTextInputViewport,
    isWebRemoteControl,
  });
  const canStop = Boolean(snapshot?.control.canStop);
  const modifiedEnterReversesDelivery = modifiedEnterSubmits && canStop;
  const hasText = textPresence.trimmed;
  const hasDraftToSubmit =
    hasText ||
    hasAttachments ||
    hasCodeCommentContexts ||
    hasWebElementContexts ||
    hasPptxElementReferences ||
    hasConversationSelectionReferences ||
    hasPluginUiContexts ||
    Boolean(pendingShareContext);
  const hasComposerDraftContent =
    textPresence.raw ||
    hasAttachments ||
    hasCodeCommentContexts ||
    hasWebElementContexts ||
    hasPptxElementReferences ||
    hasConversationSelectionReferences ||
    hasPluginUiContexts ||
    Boolean(pendingShareContext);
  useEffect(() => {
    onDraftStateChange?.({
      hasContent: hasComposerDraftContent,
      busy: pending,
    });
  }, [hasComposerDraftContent, onDraftStateChange, pending]);
  // choice retains the normal send button; after submission, the SessionPane determines whether to pop up the confirmation box according to the slash semantics.
  // When V4 was refactored, the guide was regarded as "unsubmittable", causing the button and Enter to become invalid at the same time;
  // The guide is the busy input route authorized by the CLI. Whether to ultimately steer or fall back to the queue is determined by the command layer.
  const routingAllowsSend = draftMode || (snapshot !== null && mode !== "reject");
  const attachmentsReady = !attachmentsApi.hasUnreadyAttachments;
  const recoveryCommand = appSlashCommands?.find(
    (command) => command.recovery && command.value === "reload",
  );
  // Panel selection is an AppSlashCommand action and draft is not a parameter; only text submission requires a standalone command.
  const recoveryAvailable = Boolean(recoveryCommand) && remoteAvailable;
  const recoveryAllowed =
    recoveryAvailable &&
    !hasAttachments &&
    !hasCodeCommentContexts &&
    !hasWebElementContexts &&
    !hasPptxElementReferences &&
    !hasConversationSelectionReferences &&
    !hasPluginUiContexts &&
    !pendingShareContext;
  const connectionPendingRef = useRef(false);
  const [connectionPending, setConnectionPending] = useState(false);
  const handleConnectionPendingChange = useCallback((pending: boolean) => {
    connectionPendingRef.current = pending;
    setConnectionPending(pending);
  }, []);
  const canReload = recoveryAllowed && reloadText && remoteAvailable;
  const canSend =
    !connectionPending &&
    !disabled &&
    !pending &&
    hasDraftToSubmit &&
    (canReload || (routingAllowsSend && attachmentsReady && submissionReady && !runtimeBlocked));
  // Old UI state machine: streaming + empty draft → Stop; with draft → send key (enqueue).
  const showStopControl = canStop && !hasDraftToSubmit;

  useEffect(() => {
    if (!canSend) setSendTooltipOpen(false);
  }, [canSend]);

  const submit: ComposerSubmit = useCallback(
    async (
      heldQueueDisposition?: "clearQueueAndSend" | "keepQueueAndSend",
      expectedHeldQueueItemIds?: readonly string[],
      existingTelemetrySeed?: ConversationPromptTelemetrySeed,
      requestedDelivery?: "startNow" | "queue" | "guide",
    ) => {
      // The connection pending enters ref synchronously, covering the frame and shortcut key submission that React has not yet submitted after clicking the menu.
      // Blocks only new input, does not cancel executing or queued messages, and does not clear drafts.
      if (connectionPendingRef.current) return;
      // When sending, it is consistent with clicking to stop: first wait for the final result of speech recognition to be written to the editor, and then read the draft and send it.
      // Repeated sending during the waiting period will be blocked at the pendingRef check below (there is no await before pending is read later).
      // There is no waiting when there is no ongoing voice input, and the synchronization path for normal transmission remains unchanged.
      const voiceSettled = settleVoiceInput("submit");
      if (voiceSettled) {
        // Reason for repair: Composer is reused across sessions. After switching sessions during the waiting period, the old submission closure still holds the sending function of A.
        // And draftScopeRef already points to B, and the editor is being restored to B's draft (runtime log: scope=B, sessionId=A).
        // Continuing execution may cause serial transmission or clearing of the wrong draft, so freeze the target before waiting. If the target changes or has been uninstalled, abort this sending.
        const target = draftTargetRef.current;
        await voiceSettled;
        const current = draftTargetRef.current;
        if (
          !composerMountedRef.current ||
          current.scopeId !== target.scopeId ||
          current.scopeToken !== target.scopeToken ||
          current.workspacePath !== target.workspacePath ||
          current.workspaceIdentity !== target.workspaceIdentity
        ) {
          logger.lifecycle.info("[voice-input] submit aborted", { reason: "target-changed" });
          return;
        }
        // Reason for repair: References to attachments, web page elements, and remoteAvailable / runtimeBlocked in this closure are all clicked on
        // Rendered value; attachments added by the user during the waiting period will be sent with the message (prepareForSend reads the latest storage), but due to the old id list
        // Not handed over and cleaned up (runtime log: closureIds=0, preparedRefs=1). Hand it over to the latest rendered submit for re-reading;
        // At this point, attempt has ended, settle returns undefined, and will not wait again.
        return latestSubmitRef.current?.(
          heldQueueDisposition,
          expectedHeldQueueItemIds,
          existingTelemetrySeed,
          requestedDelivery,
        );
      }
      const submittedAt = performance.timeOrigin + performance.now();
      // IME candidate period textRef has not yet received final onChange; commit must share Lexical snapshot with claim/restore.
      const submittedDraft = snapshotDraftOfEditor();
      const trimmed = submittedDraft.text.trim();
      const submittedQueueItemIds =
        snapshotRef.current?.queue.items.map((item) => item.queueItemId) ?? [];
      const hasPendingAttachments = attachmentsApi.attachments.length > 0;
      const currentCodeCommentContexts = getCodeCommentContexts();
      const hasPendingCodeCommentContexts = currentCodeCommentContexts.length > 0;
      const currentWebElementContexts = webElementContexts;
      const hasPendingWebElementContexts = currentWebElementContexts.length > 0;
      const currentPluginUiContexts = pluginUiContexts;
      const hasPendingPluginUiContexts = currentPluginUiContexts.length > 0;
      const currentPptxElementReferences = pptxElementReferences;
      const hasPendingPptxElementReferences = currentPptxElementReferences.length > 0;
      const currentConversationSelections = conversationSelectionReferences;
      const hasPendingConversationSelections = currentConversationSelections.length > 0;
      const submittedShareContext = pendingShareContext;
      // /reload is a local operation, intercepted before model configuration, queue and message history processing; parameters and attachments are not sent to the model.
      if (/^\/reload(?:\s|$)/.test(trimmed)) {
        if (
          trimmed !== "/reload" ||
          !recoveryCommand ||
          !recoveryAllowed ||
          !remoteAvailable ||
          pendingRef.current
        )
          return;
        const revision = contentRevisionRef.current;
        const scope = draftScopeRef.current;
        pendingRef.current = true;
        setPending(true);
        try {
          const completed = await recoveryCommand.run();
          if (
            completed !== false &&
            scope === draftScopeRef.current &&
            revision === contentRevisionRef.current
          ) {
            inputApiRef.current?.clear();
            updateText("");
            persistDraftNow(scope);
          }
        } finally {
          pendingRef.current = false;
          setPending(false);
        }
        return;
      }
      // After the draft is first accepted, the same composer will be promoted from __draft__ to
      // session scope; if the variable ref is read again after successful cleaning, the scope will be cleared by mistake and the first input will remain in
      // __draft__, the new task will be resumed next time. Freezes the actual submitted scope when sending begins.
      const submissionDraftTransaction = captureComposerSubmissionDraftTransaction(submittedDraft);
      const submittedScopeId = draftScopeRef.current;
      const submittedScopeKey = `${workspaceKey}\0${submittedScopeId}`;
      let cleanupRevision = contentRevisionRef.current;
      const submission = createSubmissionFromComposer?.() ?? null;
      const submittedAttachmentIds = attachmentsApi.attachments.map((item) => item.id);
      const submittedAttachmentScopeKey = attachmentsApi.scopeKey;
      if (
        (!trimmed &&
          !hasPendingAttachments &&
          !hasPendingCodeCommentContexts &&
          !hasPendingWebElementContexts &&
          !hasPendingPptxElementReferences &&
          !hasPendingConversationSelections &&
          !hasPendingPluginUiContexts &&
          !submittedShareContext) ||
        pendingRef.current ||
        targetSelectionPendingRef.current ||
        !remoteAvailable ||
        !submissionReady ||
        runtimeBlocked ||
        (createSubmissionFromComposer !== undefined && submission === null) ||
        attachmentsApi.hasUnreadyAttachments
      ) {
        return;
      }
      const sendAction = startUserAction({
        featureId: "conversation.composer.message",
        action: "send",
        trigger: sendTriggerRef.current === "button" ? "button" : "shortcut",
        workspaceKind: workspaceIdentity?.trim() ? "remote" : "local",
      });
      pendingRef.current = true;
      setPending(true);
      // Bug root cause: Draft intent only saves explicit changes by the user, and the normal inheritance model is in the frozen initialization config.
      // If you read only draftConfig when the prewarm snapshot has not yet arrived, send_btn will mistakenly end up with an empty model/glm.
      const telemetryConfig = telemetryDraftConfig ?? snapshotRef.current?.config ?? draftConfig;
      let telemetrySeed: ConversationPromptTelemetrySeed;
      if (existingTelemetrySeed) {
        // Queue secondary confirmation reuses the seed of the first click: send_click is not re-reported, nor is the send trigger source reset.
        // Ensure send_click and send_result are strictly 1:1.
        telemetrySeed = existingTelemetrySeed;
        if (telemetrySeed.localTtft)
          getLocalTtftObserver()?.confirmation(telemetrySeed.localTtft, false);
      } else {
        const freshSeed: ConversationPromptTelemetrySeed = {
          sendTime: Date.now(),
          localTtft: !workspaceIdentity?.trim()
            ? getLocalTtftObserver()?.start(
                workspacePath,
                (snapshotRef.current !== null &&
                  snapshotRef.current.inputRouting.mode !== "startNow") ||
                  false,
                trimmed.startsWith("/"),
                submittedAt,
              )
            : undefined,
          extraDetail: buildV4ConversationPromptTelemetryExtraDetail({
            // It is frozen together with the first seed sending, and neither the queuing confirmation nor the switching interface during execution can change the ownership of this round.
            uiMode: toTelemetryUiMode(uiStore?.getState().interfaceMode),
            askMode: telemetryConfig?.mode,
            modelName: telemetryConfig?.model,
            configProvider: telemetryConfig?.provider,
            agentProvider: provider,
            providerBaseURL: resolveProviderBaseURL(telemetryConfig?.provider, modelSelectionView),
            planIdentitySnapshot: readPlanIdentitySnapshot?.(),
          }),
        };
        const sendTrigger = sendTriggerRef.current;
        sendTriggerRef.current = "shortcut";
        // recordSendClick backfills sendClickId, and its return value must be used as subsequent seed.
        // Otherwise, the associated key cannot be obtained when settling, and send_result will be skipped as a background task.
        telemetrySeed =
          conversationTelemetry?.recordSendClick({
            sessionId: sessionId ?? null,
            seed: freshSeed,
            trigger: sendTrigger,
          }) ?? freshSeed;
      }
      let promptHistoryBeforeSend: readonly string[] | null = null;
      let promptHistoryAfterAppend: readonly string[] | null = null;
      let promptHistoryWasPersisted = false;
      let editorClearedOptimistically = false;
      let submittedCommandId: string | null = null;
      const claimSubmittedDraft = () => {
        if (draftPersistTimerRef.current !== null) {
          window.clearTimeout(draftPersistTimerRef.current);
          draftPersistTimerRef.current = null;
        }
        // The first promotion will switch scope or rebuild Composer before onSendText returns.
        // If the old scope effect is still allowed to be placed, the new Composer will restore the sent text as a draft.
        // Occupy and hide the draft before submitting; restore the failed path to avoid using waiting time to cover up race conditions.
        activeSubmissionDraftTransactionRef.current = submissionDraftTransaction.claim()
          ? submissionDraftTransaction
          : null;
      };
      const restoreSubmittedDraft = (awaitsAuthority = false) => {
        const result = submissionDraftTransaction.restore();
        const shouldRestoreEditor =
          result.applied && result.current && draftScopeRef.current === submittedScopeId;
        if (result.applied && submittedCommandId && awaitsAuthority) {
          // Transport layer failure does not equate to CLI failure (as does ACK loss). Although the text has been restored to draft,
          // This command is still awaiting an authoritative conclusion; it is registered in the module-level ledger so that composer can close it after uninstalling and re-hanging.
          trackUnsettledComposerSubmission(submittedScopeKey, {
            commandId: submittedCommandId,
            text: submittedDraft.text,
          });
        }
        // Write suppression ends immediately after the text has been restored to the user; the transaction closure is still waiting for late authoritative settlement.
        activeSubmissionDraftTransactionRef.current = null;
        if (editorClearedOptimistically && shouldRestoreEditor) {
          if (submittedDraft.editorStateJson) {
            inputApiRef.current?.setEditorStateJson(submittedDraft.editorStateJson);
          } else {
            inputApiRef.current?.setText(submittedDraft.text);
          }
          updateText(submittedDraft.text);
          // Programmatic recovery is not a new edit by the user; late authoritative should still clear the original text.
          cleanupRevision = contentRevisionRef.current;
          editorClearedOptimistically = false;
        } else if (
          !result.applied &&
          result.current &&
          draftScopeRef.current === submittedScopeId
        ) {
          // The original scope has generated new text during the waiting period; after the claim is released, only the owner flush of the current A₂ will be added.
          persistDraftNow(submittedScopeId);
        }
      };
      const settleSubmittedContent = async () => {
        const result = submissionDraftTransaction.finalize();
        if (!result) return;
        activeSubmissionDraftTransactionRef.current = null;
        if (
          result.applied &&
          result.current &&
          draftScopeRef.current === submittedScopeId &&
          contentRevisionRef.current === cleanupRevision
        ) {
          inputApiRef.current?.clear();
          updateText("");
        }
        // The main text is settled according to the transaction first; if the attachment handover fails or the Promise is late and abnormal, the accepted main text cannot be revived.
        // Settlement is based on the attached scope at the time of submission: the scope may have been removed during the waiting period (composer editing state ends).
        await attachmentsApi.adoptSentAttachments(
          submittedAttachmentIds,
          submittedAttachmentScopeKey,
        );
        attachmentsApi.clearAttachments(submittedAttachmentIds, submittedAttachmentScopeKey);
        currentCodeCommentContexts.forEach(removeCodeCommentContext);
        removeSentWebElementContexts(currentWebElementContexts.map((context) => context.id));
        currentPluginUiContexts.forEach((context) => removePluginUiContext(context.id));
        currentPptxElementReferences.forEach((reference) =>
          removePptxElementReference(reference.id),
        );
        // Sent comments are marked with a gray "Sent" mark in the text; references in the edit scope do not belong to the main timeline.
        if (sessionId && !draftScopeIdProp) {
          recordSentConversationSelections(sessionId, workspaceKey, currentConversationSelections);
        }
        currentConversationSelections.forEach((reference) =>
          removeConversationSelectionReference(reference.id),
        );
        onSubmissionSettled?.(submittedScopeId);
      };
      const subscribeToCommandResolution = (commandId: string) => {
        let active = true;
        let cleanup = () => undefined;
        submittedCommandId = commandId;
        const unsubscribe = pendingCommandRegistry.subscribeResolution(commandId, (resolution) => {
          if (!active) return;
          cleanup();
          if (
            resolution !== "accepted" &&
            resolution !== "duplicate" &&
            resolution !== "authoritative"
          ) {
            // When directly rejected/failed, the claim still holds an empty draft; restore the body first, and then release the transaction.
            restoreSubmittedDraft();
            submissionDraftTransaction.release();
            activeSubmissionDraftTransactionRef.current = null;
            return;
          }
          void settleSubmittedContent().catch((error) => {
            logger.warn("[v4-composer] Transfer of accepted input attachment failed", error);
          });
        });
        cleanup = () => {
          if (!active) return;
          active = false;
          unsubscribe();
          commandResolutionCleanupsRef.current.delete(cleanup);
        };
        commandResolutionCleanupsRef.current.add(cleanup);
      };
      const rollbackPromptHistory = () => {
        if (!promptHistoryWasPersisted || !promptHistoryBeforeSend || !promptHistoryAfterAppend) {
          return;
        }
        const currentPromptHistory = readPromptHistoryEntries(workspacePath);
        if (arePromptHistoryEntriesEqual(currentPromptHistory, promptHistoryAfterAppend)) {
          persistPromptHistoryEntries(workspacePath, promptHistoryBeforeSend);
          setPromptHistory(promptHistoryBeforeSend);
          return;
        }
        setPromptHistory(currentPromptHistory);
      };
      try {
        // Secondary access control: only consume the pre-uploaded ref, and do not fall back to upload when clicking send.
        const readyAttachmentRefs = await attachmentsApi.prepareForSend();
        if (readyAttachmentRefs === null) {
          if (telemetrySeed.localTtft)
            getLocalTtftObserver()?.exclude(telemetrySeed.localTtft, "rejected");
          // send_click has been reported. Failure to settle here will leave unmatched dangling samples, contaminating the denominator of the success rate.
          conversationTelemetry?.settleSendResult({
            seed: telemetrySeed,
            sessionId: sessionId ?? null,
            status: "fail",
            reasonCode: "attachment_not_ready",
          });
          sendAction.fail({ failureStage: "attachment_not_ready" });
          return;
        }
        // The external context does not follow the protocol attachment; press the fixed tail block order of selection -> code comment -> web -> PPTX
        // After serialization, the historical user row can be parsed losslessly in reverse order and the internal prompt block can be hidden.
        //
        // The share handover is not serialized here: the share URL block is purely native to the renderer (CLI/shared
        // There is nothing in it to parse it), its only function is to drive a chip that has been cut off by the product, but the cost is to remove a chip
        // The share URL is inserted into the text sent to the model. Model-side content is passed through the hidden shared_context message
        // inputIntent.sharedContextRefs injection, has nothing to do with the body.
        const promptText = serializeComposerPromptContexts(trimmed, {
          codeComments: currentCodeCommentContexts,
          conversationSelections: [],
          webElements: currentWebElementContexts,
          pptxElements: currentPptxElementReferences,
          pluginUiContexts: currentPluginUiContexts,
        });
        const contextAttachmentCount =
          countComposerPromptContexts({
            codeComments: currentCodeCommentContexts,
            conversationSelections: currentConversationSelections,
            webElements: currentWebElementContexts,
            pptxElements: currentPptxElementReferences,
            pluginUiContexts: currentPluginUiContexts,
          }) + (submittedShareContext ? 1 : 0);
        if (trimmed) {
          promptHistoryBeforeSend = readPromptHistoryEntries(workspacePath);
          promptHistoryAfterAppend = appendPromptHistoryEntry(promptHistoryBeforeSend, trimmed);
          if (!arePromptHistoryEntriesEqual(promptHistoryBeforeSend, promptHistoryAfterAppend)) {
            // After preheating and initializing accepted, SessionPane will immediately promote to the new session.
            // The draft composer may be uninstalled before await is resumed; the write disk cannot be hidden in the React state updater.
            // Here we continue to use the localStorage history of the old UI and do not connect to the input_history database:
            // Synchronize the disk writing before initiating actual sending. If the sending fails, restore to the pre-sending snapshot.
            persistPromptHistoryEntries(workspacePath, promptHistoryAfterAppend);
            promptHistoryWasPersisted = true;
            setPromptHistory(promptHistoryAfterAppend);
          }
        }
        claimSubmittedDraft();
        if (requestedDelivery === "startNow") {
          // Atomic preemption requires waiting for the old turn to exit and submit the new TurnStarted ACK;
          // If the editor also waits for the entire link to be cleared, users will mistakenly think that the shortcut keys are not effective.
          // Clear the visible text first; when the command is rejected, freeze the editor state and restore it to its original state.
          inputApiRef.current?.clear();
          updateText("");
          cleanupRevision = contentRevisionRef.current;
          editorClearedOptimistically = true;
        }
        const sendResult = await onSendText(promptText, {
          submittedDraftText: submittedDraft.text,
          submission,
          ...(currentConversationSelections.length
            ? {
                conversationQuotes: currentConversationSelections.map(
                  ({ text, path, senderName, senderId, messageId, sentAt, comment, agent }) => ({
                    text,
                    path,
                    senderName,
                    senderId,
                    messageId,
                    sentAt,
                    comment,
                    agent,
                  }),
                ),
              }
            : {}),
          telemetrySeed,
          onCommandCreated: subscribeToCommandResolution,
          ...(requestedDelivery ? { requestedDelivery } : {}),
          ...(heldQueueDisposition ? { heldQueueDisposition } : {}),
          ...(expectedHeldQueueItemIds ? { expectedHeldQueueItemIds } : {}),
          ...(readyAttachmentRefs.length > 0 ? { attachments: readyAttachmentRefs } : {}),
          ...(contextAttachmentCount > 0 ? { contextAttachmentCount } : {}),
          ...(submittedShareContext
            ? {
                sharedContextRefs: [
                  {
                    kind: "shared_context_import" as const,
                    context_id: submittedShareContext.contextId,
                  },
                ],
              }
            : {}),
        });
        if (sendResult === "blocked") {
          if (telemetrySeed.localTtft)
            getLocalTtftObserver()?.exclude(telemetrySeed.localTtft, "rejected");
          // The product guard is a normal rejection and should not be expressed by an exception path; rolling back the history that was recorded before sending,
          // At the same time, do not clear editor/draft/attachments, so that users can retry directly after switching modes.
          rollbackPromptHistory();
          restoreSubmittedDraft();
          conversationTelemetry?.settleSendResult({
            seed: telemetrySeed,
            sessionId: sessionId ?? null,
            status: "fail",
            reasonCode: "blocked",
          });
          sendAction.reject({ resultSource: "authority_ack", admissionResult: "rejected" });
          return;
        }
        if (sendResult === "confirmationRequired") {
          if (telemetrySeed.localTtft)
            getLocalTtftObserver()?.confirmation(telemetrySeed.localTtft, true);
          rollbackPromptHistory();
          restoreSubmittedDraft();
          const latestQueueItemIds =
            snapshotRef.current?.queue.items.map((item) => item.queueItemId) ?? [];
          // The first submission freezes the current queue; after cross-end stale, it is replaced with the latest projection and requires the user to reconfirm.
          setHeldQueueConfirmation({
            // Mark queueConfirmed: Reuse the seed after confirmation. Send_cost_ms includes the user's stay on the pop-up window.
            telemetrySeed: { ...telemetrySeed, queueConfirmed: true },
            ...(requestedDelivery ? { requestedDelivery } : {}),
            queueItemIds:
              latestQueueItemIds.length > 0 ? latestQueueItemIds : submittedQueueItemIds,
          });
          sendAction.noop();
          return;
        }
        setHeldQueueConfirmation(null);
        // After the transmission is successful or the ACK is lost, it will be settled by the authoritative projection: clear the content captured in this submission,
        // Prompt history has been written to the disk synchronously before actual sending, to avoid loss of the initial promote or mistakenly clearing the scope.
        await settleSubmittedContent();
        sendAction.complete({ resultSource: "authority_ack", admissionResult: "accepted" });
      } catch (error) {
        rollbackPromptHistory();
        // Settled transactions are not recovered; late authoritative settlement subscriptions are retained only for transmission failures that do not determine the result of the command.
        restoreSubmittedDraft(true);
        if (telemetrySeed.localTtft)
          getLocalTtftObserver()?.exclude(telemetrySeed.localTtft, "failed");
        // The draft that fails to be sent is retained in the input box (not cleared), and only the reason is recorded.
        logger.warn(`[v4-composer] Sending failed: ${String(error)}`);
        // The failure on the ACK side has been settled by SessionPane; what can get here is composer's own link abnormality.
        conversationTelemetry?.settleSendResult({
          seed: telemetrySeed,
          sessionId: sessionId ?? null,
          status: "fail",
          reasonCode: "composer_error",
        });
        sendAction.fail({ failureStage: "composer_send" });
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [
      settleVoiceInput,
      recoveryCommand,
      recoveryAllowed,
      uiStore,
      attachmentsApi,
      captureComposerSubmissionDraftTransaction,
      conversationSelectionReferences,
      conversationTelemetry,
      draftConfig,
      draftScopeIdProp,
      createSubmissionFromComposer,
      submissionReady,
      remoteAvailable,
      runtimeBlocked,
      getCodeCommentContexts,
      telemetryDraftConfig,
      modelSelectionView,
      onSendText,
      pendingShareContext,
      persistDraftNow,
      provider,
      readPlanIdentitySnapshot,
      removeCodeCommentContext,
      removeConversationSelectionReference,
      removePptxElementReference,
      removeSentWebElementContexts,
      removePluginUiContext,
      pluginUiContexts,
      sessionId,
      snapshotDraftOfEditor,
      updateText,
      updateComposerContent,
      webElementContexts,
      pptxElementReferences,
      workspaceIdentity,
      workspaceKey,
      workspacePath,
      onSubmissionSettled,
    ],
  );
  latestSubmitRef.current = submit;

  const lastEditSubmitRequestRef = useRef(editSubmitRequest);
  useEffect(() => {
    if (lastEditSubmitRequestRef.current === editSubmitRequest) return;
    lastEditSubmitRequestRef.current = editSubmitRequest;
    // Share commit transactions with the Send button: draft freezing, attachment gating, failure recovery consistent with successful settlement.
    void submit();
  }, [editSubmitRequest, submit]);

  const handleUserInputClear = useCallback(() => {
    conversationTelemetry?.resetComposerInputStart();
  }, [conversationTelemetry]);

  const handleUserInputPresenceChange = useCallback(
    (presence: { raw: boolean; trimmed: boolean }) => {
      const currentPresence = textPresenceRef.current;
      if (currentPresence.raw === presence.raw && currentPresence.trimmed === presence.trimmed) {
        return;
      }
      textPresenceRef.current = presence;
      setTextPresence(presence);
    },
    [],
  );

  const handleUserInputStart = useCallback(() => {
    conversationTelemetry?.recordComposerInputStart();
    // The recording ends as soon as the user modifies the input box (consistent with clicking to stop), temporary results are no longer written, and the cursor is not moved when the final results are written.
    void settleVoiceInput("user-input");
  }, [conversationTelemetry, settleVoiceInput]);

  // Lexical onChange (the first character is also returned stably, see LexicalChatInput.TextContentPlugin).
  const handleEditorChange = useCallback(
    (value: string) => {
      updateText(value);
      scheduleDraftPersist();
    },
    [scheduleDraftPersist, updateText],
  );

  const handleEditorFocus = useCallback(() => {
    conversationTelemetry?.recordComposerFocus();
    // Programmatic focus does not count as "clicking on the input box"; mark one-time consumption, and subsequent manual focus will be reported as usual.
    if (programmaticFocusRef.current) {
      programmaticFocusRef.current = false;
      return;
    }
    conversationTelemetry?.recordComposerFocusClick({
      sessionId: sessionId ?? null,
    });
  }, [conversationTelemetry, sessionId]);

  // Editor submission (Enter / send key form submit same path). Return false: the editor does not reset itself.
  // Cleared by inputApiRef.clear() after submit succeeds - the draft remains in the input box when it fails.
  const handleEditorSubmit = useCallback(
    (value: string) => {
      textRef.current = value;
      const reverseDelivery = reversePointerDeliveryRef.current;
      reversePointerDeliveryRef.current = false;
      const followupMode = snapshotRef.current?.config.followupMode;
      void submit(
        undefined,
        undefined,
        undefined,
        reverseDelivery && followupMode ? resolveOppositeFollowupDelivery(followupMode) : undefined,
      );
      return false;
    },
    [submit],
  );

  const handleModifiedEditorSubmit = useCallback(
    (value: string) => {
      const followupMode = snapshotRef.current?.config.followupMode;
      textRef.current = value;
      // inputRouting may still be startNow in the early stages of turn startup and cannot be used.
      // Infer idle. The key combination always expresses a single reverse delivery; the CLI naturally startsNow when idle.
      void submit(
        undefined,
        undefined,
        undefined,
        followupMode ? resolveOppositeFollowupDelivery(followupMode) : undefined,
      );
      return false;
    },
    [submit],
  );

  const handleClearQueueSend = useCallback(() => {
    if (!heldQueueConfirmation) return;
    void submit(
      "clearQueueAndSend",
      heldQueueConfirmation.queueItemIds,
      heldQueueConfirmation.telemetrySeed,
      heldQueueConfirmation.requestedDelivery,
    );
  }, [heldQueueConfirmation, submit]);

  const handleKeepQueueSend = useCallback(() => {
    if (!heldQueueConfirmation) return;
    void submit(
      "keepQueueAndSend",
      heldQueueConfirmation.queueItemIds,
      heldQueueConfirmation.telemetrySeed,
      heldQueueConfirmation.requestedDelivery,
    );
  }, [heldQueueConfirmation, submit]);

  const handleStopClick = useCallback(() => {
    runUserAction({
      input: { featureId: "conversation.composer.message", action: "stop", trigger: "button" },
      operation: onStop,
      completed: { resultSource: "optimistic_projection" },
      failureStage: "stop_generation",
    });
  }, [onStop]);

  // The send key is type="submit", which shares handleEditorSubmit with Enter; the DOM event sequence ensures that click is earlier than
  // submit, so only the mark is set here, which is read and reset by submit().
  const handleSendButtonClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      sendTriggerRef.current = "button";
      reversePointerDeliveryRef.current = shouldReverseFollowupDeliveryForPointer({
        enabled: modifiedEnterReversesDelivery,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        isApplePlatform: appleKeyboardPlatform,
      });
    },
    [appleKeyboardPlatform, modifiedEnterReversesDelivery],
  );

  // ── "Join conversation" global event (workspace file tree right click/button) → mention insert ──
  useEffect(() => {
    if (!listenAddToChatEvents || typeof window === "undefined") {
      return;
    }
    const handleWorkspaceFileAddToChat = (event: Event) => {
      if (!isWorkspaceFileAddToChatEvent(event)) {
        return;
      }
      event.preventDefault();
      appendWorkspaceFileMentionToComposer({
        inputApiRef,
        currentMarkdown: inputApiRef.current?.getMarkdown() ?? textRef.current,
        payload: event.detail,
        workspacePath,
        workspaceIdentity,
        onTextChange: updateText,
      });
    };
    window.addEventListener(WORKSPACE_FILE_ADD_TO_CHAT_EVENT, handleWorkspaceFileAddToChat);
    return () => {
      window.removeEventListener(WORKSPACE_FILE_ADD_TO_CHAT_EVENT, handleWorkspaceFileAddToChat);
    };
  }, [listenAddToChatEvents, updateText, workspaceIdentity, workspacePath]);

  // ACK clearing the text and message projection are not at the same time; the submission and pending projection commands together cover the initial handover window.
  // The full view float (single line) uses whole-second summaries when running; tenths of a second are displayed independently at the bottom of the message flow.
  const workingDurationLabel =
    layout === "inline" && canStop
      ? formatConversationWorkDuration(workingDurationMs, intl, locale)
      : null;
  // When switching back to an existing session, the lease is switched first and the snapshot is taken later; unknown history cannot be treated as a new draft.
  // Otherwise, the running input box will flash a new task prompt. Only wait for the current snapshot and do not reuse the previous session state.
  const normalPlaceholder =
    sessionId !== null && snapshot === null
      ? ""
      : workingDurationLabel
        ? intl.formatMessage({ id: "chat.history.workingFor" }, { duration: workingDurationLabel })
        : intl.formatMessage({
            id: resolveChatPlaceholderKey({
              hasHistoryMessages: (snapshot?.rows.totalCount ?? 0) > 0,
              isTaskProcessing: pending || inputPending || canStop,
              // The single-line input box cannot accommodate the complete new task prompt, so the short copy of the mobile phone remote control is used.
              compactNewTask: compactMobilePlaceholder || layout === "inline",
            }),
          });
  const sendTooltipTitle = intl.formatMessage({
    id: mode === "enqueue" ? "chat.queue.enqueue" : "chat.send",
  });
  const modifierTooltip = resolveFollowupModifierTooltip({
    enabled: modifiedEnterReversesDelivery,
    canSend,
    modifierPressed: primaryModifierPressed,
    followupMode: snapshot?.config.followupMode,
    isApplePlatform: appleKeyboardPlatform,
  });
  const resolvedSendTooltipTitle = modifierTooltip
    ? intl.formatMessage({ id: modifierTooltip.titleId })
    : sendTooltipTitle;
  const resolvedSendTooltipShortcut = modifierTooltip?.shortcut ?? sendShortcut;
  const stopTooltipTitle = intl.formatMessage({ id: "chat.stop" });
  const visibleError = error && !shouldSuppressChatErrorBanner(error) ? error : null;

  useEffect(() => {
    if (!visibleError || !conversationTelemetry || !telemetryVisible) return;
    const telemetryKey = [
      visibleError.taskId ?? sessionId ?? "",
      visibleError.code ?? "",
      visibleError.traceId ?? "",
      visibleError.message,
    ].join(":");
    if (reportedErrorKeysRef.current.has(telemetryKey)) return;
    reportedErrorKeysRef.current.add(telemetryKey);
    // The error is only exposed after suppression and actually enters render; the same composer mounts the same key once.
    conversationTelemetry.reportVisibleChatError({
      errorKey: telemetryKey,
      displayMessage: resolveChatErrorBannerDisplayMessage(visibleError, intl),
      error: visibleError,
    });
  }, [conversationTelemetry, intl, sessionId, telemetryVisible, visibleError]);

  const attachmentAction = useMemo(
    () => ({
      label: intl.formatMessage({ id: "chat.composer.attachment" }),
      menuItemTestId: TID_CHAT_ATTACHMENT_MENU_ITEM,
      onSelect: () =>
        runUserAction({
          input: {
            featureId: "conversation.composer.attachment",
            action: "add",
            trigger: "button",
          },
          operation: attachmentsApi.openAttachmentPicker,
          completed: { resultSource: "local_commit" },
          failureStage: "attachment_picker",
        }),
      testId: TID_CHAT_ATTACHMENT_BUTTON,
    }),
    [intl, attachmentsApi.openAttachmentPicker],
  );

  // ── Attachment preview grid ──
  const composerAttachments = attachmentsApi.attachments;
  const orderedComposerAttachments = useMemo(() => {
    // Media groups (pictures/videos) are given priority, followed by files; the order of addition within the group is maintained.
    const media: (typeof composerAttachments)[number][] = [];
    const files: (typeof composerAttachments)[number][] = [];
    for (const attachment of composerAttachments) {
      (isMediaChatComposerAttachment(attachment) ? media : files).push(attachment);
    }
    return [...media, ...files];
  }, [composerAttachments]);
  const composerMediaPreviewItems = useMemo(
    () =>
      composerAttachments.flatMap((attachment) =>
        attachment.objectUrl && isMediaChatComposerAttachment(attachment)
          ? [
              {
                alt: attachment.filename,
                filename: attachment.filename,
                mediaType: attachment.mimeType,
                src: attachment.objectUrl,
              },
            ]
          : [],
      ),
    [composerAttachments],
  );
  // Hidden element screenshots will not be included in the DOM attachment line; leave "File Name: Upload Status" on the root node of the input box, and E2E will use this to determine whether the screenshot is ready.
  const hiddenElementScreenshotsMarker = useMemo(
    () =>
      composerAttachments
        .filter((item) => isHiddenWebElementScreenshot(item))
        .map((item) => `${item.filename}:${item.uploadStatus ?? "ready"}`)
        .join(" "),
    [composerAttachments, isHiddenWebElementScreenshot],
  );
  const attachmentsTopContentNode = useMemo(() => {
    // The screenshots of element tokens are hidden attachments: when they are the only ones left, the entire row will not be rendered, otherwise the gap of the card will raise the input box by a length when the screenshot is late.
    const hasVisibleComposerAttachments = composerAttachments.some(
      (item) => !isHiddenWebElementScreenshot(item),
    );
    if (
      !hasVisibleComposerAttachments &&
      codeCommentContexts.length === 0 &&
      pillWebElementContexts.length === 0 &&
      pptxElementReferences.length === 0 &&
      conversationSelectionReferences.length === 0 &&
      pluginUiContexts.length === 0
    ) {
      return null;
    }
    return (
      <div className="flex max-w-full flex-col items-start gap-2">
        {hasVisibleComposerAttachments ? (
          <Attachments
            variant="inline"
            className="flex max-w-full flex-wrap gap-2"
            data-composer-file-attachments-row="true"
          >
            {orderedComposerAttachments.map((attachment) => {
              const isClipboardTextAttachment = attachment.sourceKind === "clipboard-text";
              const isMediaAttachment = isMediaChatComposerAttachment(attachment);
              const isVideoAttachment = isVideoChatComposerAttachment(attachment);
              const isPdfAttachment = isPdfChatComposerAttachment(attachment);
              const mediaType = attachment.objectUrl
                ? attachment.mimeType
                : attachment.mimeType.startsWith("image/")
                  ? "application/octet-stream"
                  : attachment.mimeType;
              const canPreviewImageAttachment =
                Boolean(attachment.objectUrl) && isImageChatComposerAttachment(attachment);
              const canPreviewVideoAttachment = Boolean(attachment.objectUrl) && isVideoAttachment;
              const canPreviewPdfAttachment = Boolean(attachment.objectUrl) && isPdfAttachment;
              const fileDisplayDescriptor = resolveFileDisplayDescriptor(
                attachment.localPath ?? attachment.filename,
              );
              const uploadStatusLabel =
                attachment.uploadStatus === "uploading"
                  ? intl.formatMessage(
                      { id: "chat.attachments.upload.uploading" },
                      { progress: String(attachment.uploadProgress) },
                    )
                  : attachment.uploadStatus === "failed"
                    ? intl.formatMessage(
                        { id: "chat.attachments.upload.failed" },
                        { message: attachment.uploadError ?? "unknown" },
                      )
                    : intl.formatMessage({
                        id: `chat.attachments.upload.${attachment.uploadStatus}`,
                      });
              const showUploadStatus =
                !attachment.localZeroCopy &&
                (attachment.uploadStatus !== "ready" || attachment.showComplete);
              return (
                <Attachment
                  key={attachment.id}
                  variant={isMediaAttachment ? "grid" : "inline"}
                  data-composer-attachment-kind={
                    isVideoAttachment
                      ? "video"
                      : isMediaAttachment
                        ? "image"
                        : isPdfAttachment
                          ? "pdf"
                          : "file"
                  }
                  data-testid={testId(TID_V4_ATTACHMENT, attachment.id)}
                  data-upload-status={attachment.uploadStatus}
                  className={cn(
                    isMediaAttachment
                      ? "relative size-12 overflow-hidden rounded-lg bg-surface after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:border after:border-border after:content-['']"
                      : "h-12 w-fit max-w-full min-w-0 gap-2 rounded-lg border border-border bg-surface p-1.5 pr-6 [--attachment-bg:var(--color-surface)] hover:bg-surface-hover",
                    isHiddenWebElementScreenshot(attachment) && "hidden",
                  )}
                  data={{
                    id: attachment.id,
                    type: "file",
                    filename: attachment.filename,
                    ...(isClipboardTextAttachment
                      ? {
                          description: intl.formatMessage(
                            {
                              id: "chat.attachments.clipboardText.description",
                            },
                            {
                              lineCount: formatAttachmentLineCount(attachment, locale),
                            },
                          ),
                          displayName: intl.formatMessage({
                            id: "chat.attachments.clipboardText",
                          }),
                          sourceKind: "clipboard-text" as const,
                        }
                      : {}),
                    mediaType,
                    url: attachment.objectUrl ?? "",
                  }}
                  onRemove={() => attachmentsApi.removeAttachment(attachment.id)}
                  // Attachments support non-image formats, and PDFs are supported through independent PdfViewer.
                  // Other files display type icons and file names to prevent ordinary files such as doc from being treated as images and failing to render.
                  // Pictures and videos are entered into the gallery before sending in the order they were added.
                  // Ensure that the same set of media can be navigated continuously.
                  onOpen={
                    canPreviewImageAttachment || canPreviewVideoAttachment
                      ? () => {
                          const previewIndex = composerMediaPreviewItems.findIndex(
                            (item) => item.src === attachment.objectUrl,
                          );
                          if (previewIndex < 0) return;
                          setAttachmentPreviewIndex(previewIndex);
                          setAttachmentPreviewOpen(true);
                        }
                      : canPreviewPdfAttachment
                        ? () => {
                            setPdfAttachmentPreview({
                              filename: attachment.filename,
                              mediaType: "application/pdf",
                              url: attachment.objectUrl,
                            });
                            setPdfAttachmentPreviewOpen(true);
                          }
                        : undefined
                  }
                  openLabel={
                    canPreviewVideoAttachment
                      ? videoAttachmentPreviewTitle
                      : canPreviewImageAttachment
                        ? attachmentPreviewTitle
                        : canPreviewPdfAttachment
                          ? intl.formatMessage({ id: "chat.attachments.preview.openPdf" })
                          : undefined
                  }
                >
                  <div
                    className={cn(
                      "relative shrink-0",
                      isMediaAttachment ? "size-full" : "size-9 rounded-md bg-background",
                    )}
                  >
                    <AttachmentPreview
                      className={cn(
                        isMediaAttachment ? "size-full rounded-none" : "size-9 rounded-md",
                      )}
                      fallbackIcon={
                        isClipboardTextAttachment ? (
                          <ClipboardPenLineIcon className="size-3.5 text-muted-foreground" />
                        ) : (
                          <FileDisplayIcon
                            src={fileDisplayDescriptor.fileIconSrc}
                            size={16}
                            className="size-4 shrink-0"
                          />
                        )
                      }
                    />
                    {showUploadStatus && isMediaAttachment ? (
                      <span
                        data-testid={testId(TID_V4_ATTACHMENT_UPLOAD_PROGRESS, attachment.id)}
                        role={attachment.uploadStatus === "failed" ? "alert" : "status"}
                        aria-label={uploadStatusLabel}
                        className="absolute inset-0 grid place-items-center rounded-lg bg-background/85 text-[7px] font-semibold text-foreground"
                      >
                        <svg
                          aria-hidden="true"
                          className="absolute inset-0 size-full -rotate-90 text-brand"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="stroke-border"
                            cx="12"
                            cy="12"
                            fill="none"
                            pathLength="100"
                            r="9"
                            strokeWidth="2"
                          />
                          <circle
                            className={
                              attachment.uploadStatus === "failed"
                                ? "stroke-destructive"
                                : "stroke-current"
                            }
                            cx="12"
                            cy="12"
                            fill="none"
                            pathLength="100"
                            r="9"
                            strokeDasharray={`${attachment.uploadProgress} 100`}
                            strokeLinecap="round"
                            strokeWidth="2"
                          />
                        </svg>
                        <span className="relative">
                          {attachment.uploadStatus === "failed"
                            ? "!"
                            : `${attachment.uploadProgress}%`}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  {!isMediaAttachment ? (
                    isClipboardTextAttachment ? (
                      <AttachmentInfo className="max-w-48 text-ui-base text-foreground" />
                    ) : (
                      <div className="min-w-0 max-w-40 flex-1">
                        <span
                          className="block truncate text-ui-base font-medium text-foreground"
                          title={attachment.filename}
                        >
                          {attachment.sourceKind === "topic-history"
                            ? intl.formatMessage(
                                { id: "chat.attachments.topicHistory" },
                                { count: attachment.messageCount ?? 0 },
                              )
                            : attachment.filename}
                        </span>
                        <span className="block truncate text-ui-sm font-normal text-foreground-subtle">
                          {getComposerAttachmentTypeLabel(attachment.filename, attachment.mimeType)}
                        </span>
                      </div>
                    )
                  ) : null}
                  {showUploadStatus && !isMediaAttachment ? (
                    <span
                      data-testid={testId(TID_V4_ATTACHMENT_UPLOAD_PROGRESS, attachment.id)}
                      role={attachment.uploadStatus === "failed" ? "alert" : "status"}
                      title={uploadStatusLabel}
                      className={cn(
                        "max-w-28 truncate text-ui-sm font-normal text-foreground-subtle",
                        attachment.uploadStatus === "failed" && "text-destructive",
                      )}
                    >
                      {attachment.uploadStatus === "uploading"
                        ? `${attachment.uploadProgress}%`
                        : uploadStatusLabel}
                    </span>
                  ) : null}
                  {attachment.uploadStatus === "failed" ? (
                    <button
                      type="button"
                      data-testid={testId(TID_V4_ATTACHMENT_UPLOAD_RETRY, attachment.id)}
                      aria-label={intl.formatMessage({
                        id: "chat.attachments.upload.retry",
                      })}
                      title={uploadStatusLabel}
                      className="grid size-5 shrink-0 place-items-center rounded-md text-destructive hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-input-border-focused"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        attachmentsApi.retryAttachment(attachment.id);
                      }}
                    >
                      <RotateCcwIcon className="size-3" />
                    </button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    data-composer-attachment-remove={attachment.id}
                    aria-label={intl.formatMessage({
                      id: "chat.attachments.remove",
                    })}
                    className="absolute right-0.5 top-0.5 z-20 size-3.5 rounded-full bg-primary p-0 text-primary-foreground opacity-0 transition-opacity hover:bg-primary/80 hover:text-primary-foreground group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      attachmentsApi.removeAttachment(attachment.id);
                    }}
                  >
                    <XIcon className="size-2.5" />
                  </Button>
                </Attachment>
              );
            })}
          </Attachments>
        ) : null}
        {codeCommentContexts.length > 0 ||
        pillWebElementContexts.length > 0 ||
        pptxElementReferences.length > 0 ||
        conversationSelectionReferences.length > 0 ||
        pluginUiContexts.length > 0 ? (
          <div
            className="flex max-w-full flex-wrap items-center gap-2"
            data-composer-context-attachments-row="true"
          >
            <CodeCommentAttachmentChip
              comments={codeCommentContexts}
              onRemove={removeCodeCommentContext}
              onRemoveAll={clearCodeCommentContexts}
            />
            <WebElementContextAttachmentChip
              contexts={pillWebElementContexts}
              onRemove={removeWebElementContextByUser}
              onRemoveAll={clearWebElementContextsByUser}
            />
            <PluginUiModelContextChip
              contexts={pluginUiContexts}
              onRemove={removePluginUiContext}
              onRemoveAll={clearPluginUiContexts}
            />
            <PptxElementReferenceChip
              references={pptxElementReferences}
              onOpen={onOpenCodeViewer ? openPptxElementReference : undefined}
              onRemove={removePptxElementReference}
              onRemoveAll={clearPptxElementReferences}
            />
            <ConversationSelectionReferenceChip
              references={conversationSelectionReferences}
              // The text number corresponds to the main composer scope; the list in the edit scope (edit scope) is not numbered to avoid misalignment with the text.
              numbered={!draftScopeIdProp}
              onRemove={(id) => {
                deleteConversationAnnotationWithUndo({
                  sessionId: draftScopeIdProp ?? sessionId,
                  workspaceKey,
                  draftScopeKey: rootDraftScopeKey,
                  id,
                  formatMessage: (messageId) => intl.formatMessage({ id: messageId }),
                });
                // It has been deleted from the storage; here only the over-limit prompt in the hook is cleared synchronously.
                removeConversationSelectionReference(id);
              }}
              onEdit={
                // The number corresponds to the main timeline text; references in the edit scope are not marked on the main timeline.
                selectionCommentEnabled && sessionId && !draftScopeIdProp
                  ? (id, fallback) =>
                      dispatchConversationSelectionEdit({ sessionId, workspaceKey, id, fallback })
                  : undefined
              }
              onRemoveAll={clearConversationSelectionReferences}
            />
          </div>
        ) : null}
      </div>
    );
  }, [
    attachmentPreviewTitle,
    attachmentsApi,
    clearCodeCommentContexts,
    clearConversationSelectionReferences,
    clearWebElementContextsByUser,
    clearPluginUiContexts,
    clearPptxElementReferences,
    codeCommentContexts,
    composerAttachments,
    composerMediaPreviewItems,
    orderedComposerAttachments,
    isHiddenWebElementScreenshot,
    intl,
    locale,
    removeCodeCommentContext,
    removeConversationSelectionReference,
    removeWebElementContextByUser,
    removePluginUiContext,
    removePptxElementReference,
    conversationSelectionReferences,
    pendingShareContext,
    pillWebElementContexts,
    pluginUiContexts,
    pptxElementReferences,
    onOpenCodeViewer,
    openPptxElementReference,
    draftScopeIdProp,
    rootDraftScopeKey,
    selectionCommentEnabled,
    sessionId,
    workspaceKey,
  ]);
  // The root cause of the bug: the draft text is loaded into Lexical one frame (rAF) late, but the status bar and attachment row are rendered immediately with the scope switch;
  // When editing multiple lines, the queue panel will first move up due to the status bar, and then move up due to the next frame (two jumps, reproduced by B09g frame-by-frame sampling).
  // When entering the edit scope, wait until the main text is loaded before displaying the top content so that the height change only occurs once.
  const editPresentationReady =
    !isComposerEditScopeId(draftScopeId) || appliedDraftScopeId === draftScopeId;
  const topContentNode = !editPresentationReady ? null : editBar && attachmentsTopContentNode ? (
    <div className="flex w-full max-w-full flex-col gap-2">
      {editBar}
      {attachmentsTopContentNode}
    </div>
  ) : (
    (editBar ?? attachmentsTopContentNode)
  );

  // Send/stop control cluster (aligned with old ChatViewComposer.submitControlNode structure:
  // model/thought/usage cluster on the left + stop or send on the right).
  // useMemo: composer re-renders frequently with streaming snapshots, and the control cluster is only rebuilt when semantic dependencies change.
  // Avoid rebuilding the Tooltip/Select subtree for each token batch.
  const composerUsage = snapshot?.usage ?? null;
  const composerPhase = snapshot?.control.phase ?? null;
  const handleSelectModelTrace = useCallback(
    (
      nextProvider: string,
      nextModel: string,
      sourceModel: ModelSelectionSource | null,
      reasoningLevel?: string,
    ) =>
      runUserAction({
        input: {
          featureId: "conversation.composer.config",
          action: "change_model",
          trigger: "select",
        },
        operation: () =>
          reasoningLevel === undefined
            ? onSelectModel(nextProvider, nextModel, sourceModel)
            : onSelectModel(nextProvider, nextModel, sourceModel, reasoningLevel),
        completed: { resultSource: "optimistic_projection" },
        failureStage: "model_change",
      }),
    [onSelectModel],
  );
  const submitControlNode = useMemo(
    () => (
      <div className="flex min-w-0 items-center gap-1">
        {!remoteAvailable ? (
          <span
            data-testid="remote-send-unavailable"
            className="max-w-40 text-right text-ui-sm text-foreground-subtle"
          >
            {intl.formatMessage({ id: "remote.conversation.sendUnavailable" })}
          </span>
        ) : null}
        {remoteAvailable ? (
          <span className="flex min-w-0 shrink items-center gap-1 overflow-hidden empty:hidden">
            {/* Extension slot composer.status: Immediately to the left of the usage ring (docs/plugins/extension-host.md §6).
                Scope uses a valid session: Draft takes the warm-up session, which comes from the same source as the plugin UI. */}
            <ComposerStatusSlot
              workspacePath={workspacePath}
              workspaceIdentity={workspaceIdentity}
              sessionId={pluginUiSessionId ?? null}
            />
            <V4ComposerModelControls
              workspacePath={workspacePath}
              workspaceIdentity={workspaceIdentity}
              modelSelectionView={modelSelectionView}
              modelSelectionState={modelSelectionState}
              modelSelectionReload={modelSelectionReload}
              modelSelectionRefresh={modelSelectionRefresh}
              sessionId={sessionId ?? null}
              phase={composerPhase}
              provider={provider}
              isWebRemoteControl={isWebRemoteControl}
              isMobileViewport={isMobileTextInputViewport}
              draftMode={draftMode}
              draftConfig={draftConfig}
              usage={composerUsage}
              disabled={disabled || runtimeBlocked}
              modelSelectionPending={modelSelectionPending}
              onConnectionPendingChange={handleConnectionPendingChange}
              modelLocked={highspeedCard !== null}
              highspeedPresented={highspeedPresented}
              highspeedEntranceAnimated={highspeedEntranceAnimated}
              highspeedSweepActive={highspeedSweepActive}
              highspeedExpiresAt={highspeedCard?.expiresAt}
              highspeedModel={highspeedCard?.model}
              activeConfigPicker={activeConfigPicker}
              onConfigPickerOpenChange={handleConfigPickerOpenChange}
              onSelectModel={handleSelectModelTrace}
              onSelectThought={onSelectThought}
              onSwitchMode={onSwitchMode}
              onRecoverCustomModelSelection={onRecoverCustomModelSelection}
              onSendCompressionCommand={onSendCompressionCommand}
              modelGuide={modelGuide}
            />
          </span>
        ) : null}
        {voiceInput.available && remoteAvailable ? (
          <VoiceInputButton
            state={voiceInput.state}
            onToggle={voiceInput.toggle}
            subscribeLevel={voiceInput.subscribeLevel}
            permissionGuide={voiceInput.permissionGuide}
            shortcut={voiceInputShortcut}
            disabled={voiceInputBlocked}
          />
        ) : null}
        {showStopControl ? (
          <ControlHintTooltip title={stopTooltipTitle} shortcut="Esc">
            <Button
              type="button"
              variant="secondary"
              size="icon-md"
              onClick={handleStopClick}
              data-testid={TID_V4_STOP}
              className="rounded-full"
              aria-label={stopTooltipTitle}
            >
              <SquareIcon className="size-4 fill-current" />
              <span className="sr-only">{stopTooltipTitle}</span>
            </Button>
          </ControlHintTooltip>
        ) : (
          <ControlHintTooltip
            title={resolvedSendTooltipTitle}
            shortcut={resolvedSendTooltipShortcut}
            open={Boolean(modifierTooltip) || sendTooltipOpen}
            onOpenChange={setSendTooltipOpen}
          >
            <Button
              type="submit"
              size="icon-md"
              disabled={!canSend}
              onClick={handleSendButtonClick}
              data-testid={TID_V4_COMPOSER_SEND}
              aria-label={resolvedSendTooltipTitle}
              className="cursor-pointer gap-1 rounded-full bg-brand text-ui-base text-foreground-inverse hover:bg-brand/80"
            >
              {pending ? <Spinner className="size-4" /> : <ArrowUpIcon className="size-4" />}
              <span className="sr-only">{resolvedSendTooltipTitle}</span>
            </Button>
          </ControlHintTooltip>
        )}
      </div>
    ),
    [
      canSend,
      activeConfigPicker,
      composerPhase,
      voiceInput.available,
      voiceInput.state,
      voiceInput.toggle,
      voiceInput.subscribeLevel,
      voiceInput.permissionGuide,
      voiceInputShortcut,
      voiceInputBlocked,
      composerUsage,
      disabled,
      modelSelectionPending,
      handleConnectionPendingChange,
      runtimeBlocked,
      draftConfig,
      draftMode,
      handleStopClick,
      handleSendButtonClick,
      handleConfigPickerOpenChange,
      highspeedCard,
      highspeedEntranceAnimated,
      highspeedPresented,
      highspeedSweepActive,
      isWebRemoteControl,
      mode,
      handleSelectModelTrace,
      modelSelectionReload,
      modelSelectionRefresh,
      modelSelectionState,
      modelSelectionView,
      onSelectThought,
      onRecoverCustomModelSelection,
      onSendCompressionCommand,
      onSwitchMode,
      modelGuide,
      pending,
      provider,
      modifierTooltip,
      resolvedSendTooltipShortcut,
      resolvedSendTooltipTitle,
      sendTooltipOpen,
      remoteAvailable,
      sendShortcut,
      sendTooltipTitle,
      sessionId,
      pluginUiSessionId,
      showStopControl,
      stopTooltipTitle,
      workspaceIdentity,
      workspacePath,
    ],
  );

  // Bottom left: Mode selection + Hook / MCP + CUA entry. followupMode is synchronized to the CLI from the app settings page.
  // No local switches are exposed in composer; the background entry only consumes the same snapshot and does not maintain the second task state.
  // memo captures the entire snapshot so that stable send callbacks in the shared lexical environment also hold the old history; only the display fields are captured.
  const workspaceHookAdmission = snapshot?.workspaceHookAdmission;
  const workspaceMcpAdmission = snapshot?.workspaceMcpAdmission;
  const leadingActionsNode = useMemo(
    () => (
      <>
        <V4ComposerModeSwitch
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          provider={provider}
          draftConfig={draftConfig}
          disabled={disabled || runtimeBlocked}
          activeConfigPicker={activeConfigPicker}
          onConfigPickerOpenChange={handleConfigPickerOpenChange}
          onSwitchMode={onSwitchMode}
        />
        {sessionId && workspaceHookAdmission ? (
          <WorkspaceHookPendingIndicator
            key={JSON.stringify([sessionId, workspaceHookAdmission.bundleDigest])}
            sessionId={sessionId}
            workspacePath={workspacePath}
            workspaceIdentity={workspaceIdentity}
            worktreeCwd={worktreeCwd}
            admission={workspaceHookAdmission}
          />
        ) : null}
        {sessionId && workspaceMcpAdmission ? (
          <WorkspaceMcpPendingIndicator
            key={JSON.stringify([
              workspaceIdentity,
              workspacePath,
              sessionId,
              workspaceMcpAdmission.bundleDigest,
            ])}
            sessionId={sessionId}
            workspacePath={workspacePath}
            workspaceIdentity={workspaceIdentity}
            admission={workspaceMcpAdmission}
          />
        ) : null}
        {/* Reason for the bug: The attachment gallery rebase once covered the entire section of leadingActions, and accidentally deleted the CUA resident entry of staging.
            The portal itself continues to be responsible for platform, remote and setting visibility, and does not need to be repeatedly determined by composer. */}
        <V4ComposerCuaEntry
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          remoteSessionId={remoteSessionId}
          isWebRemoteControl={isWebRemoteControl}
          currentSessionBusy={canStop}
        />
      </>
    ),
    [
      activeConfigPicker,
      canStop,
      disabled,
      runtimeBlocked,
      draftConfig,
      handleConfigPickerOpenChange,
      isWebRemoteControl,
      onSwitchMode,
      provider,
      remoteSessionId,
      sessionId,
      workspaceHookAdmission,
      workspaceMcpAdmission,
      workspaceIdentity,
      workspacePath,
      worktreeCwd,
    ],
  );
  const isBlockedByInteraction = blockingRequestId !== null;

  // v4 pendingInteractions is in the bottom dock blocking state; composer must remain mounted.
  // Hide only in visual and accessibility trees to avoid losing draft and editor internal state when permissions/Q&A cards appear.

  return (
    // The outer bottom dock is responsible for sticky and horizontal main column width; composer itself organizes error prompts and input shells.
    // centered (centered draft layout, m5): narrow max-w-2xl (old
    // draft file of getChatViewComposerWidthClassName), positioned by the host's centered container.
    // When there is contextHeader (draft state), the inner input surface is the same card as the old ChatViewComposer:
    // rounded-2xl bg-surface shadow-xl/5; session state returns to opaque page background color.
    // Although the error banner is placed in front of the contextHeader, it cannot share the same rounded surface with the input area.
    // It will be visually mistaken for the title bar of the input card; after narrowing the surface boundary to the workspace header and editor, the desktop and mobile phones
    // The web still shares the same DOM order, while restoring a separate hierarchy between error prompts and input cards.
    <div
      data-testid={TID_V4_COMPOSER}
      data-input-routing={mode}
      aria-hidden={isBlockedByInteraction ? true : undefined}
      style={isBlockedByInteraction ? { display: "none" } : undefined}
      className={cn(
        "chat-composer-region z-20 w-full shrink-0 @container/composer",
        centered && "max-w-2xl",
      )}
    >
      {/* The same version of the old ChatViewComposer hides the file input (web/no native picker platform fallback). */}
      <input
        ref={attachmentsApi.attachmentInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={attachmentsApi.handleAttachmentInputChange}
      />
      {visibleError ? (
        // Only displaying attachment errors will miss the session-level lastError. After the task fails, the reason should also be displayed above the input box.
        // The old ChatErrorBanner shell is reused here and only receives the current error that has been normalized by the SessionPane.
        // The error banner is independent of the input surface and precedes the contextHeader shared by desktop and mobile.
        <div className="mb-6 w-full shrink-0">
          <ChatErrorBanner
            error={visibleError}
            remoteKind={
              remoteKind?.kind === "workspace" ? remoteKind.remoteTarget?.kind : undefined
            }
            onReconnect={
              reconnectProject || remoteController
                ? () => {
                    const request = reconnectProject
                      ? reconnectProject(workspaceKey)
                      : remoteController?.dispatch({ type: "reconnect-workspace", workspaceKey });
                    void request?.catch((error: unknown) =>
                      logger.warn("[v4-composer] Project reconnection failed", { error }),
                    );
                  }
                : undefined
            }
            onRetry={onRetryError}
            onDismiss={onDismissError}
            onOpenModelSettings={onOpenModelSettings}
            onOpenUpgrade={onOpenModelUpgrade}
            modelConfigTarget={modelConfigTarget}
          />
        </div>
      ) : null}
      {initialization?.status === "failed" ? (
        // During initialization, only execution is limited and no additional prompts are displayed; errors and retries are displayed only when it fails.
        // Shares visual specifications with session errors, and retains the original retry callback independently if initialization fails.
        <div
          data-testid="v4-session-initialization"
          role="alert"
          className="mb-2 flex w-full flex-wrap items-center gap-2 rounded-xl border-[0.5px] border-border bg-surface backdrop-blur-md py-2 pl-3 pr-2 text-ui-base text-foreground"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <InfoIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 truncate font-medium">
              {intl.formatMessage({ id: "chat.initialization.failed" })}
            </span>
          </div>
          {onRetryInitialization ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="v4-session-initialization-retry"
              onClick={onRetryInitialization}
            >
              {intl.formatMessage({ id: "chat.initialization.retry" })}
            </Button>
          ) : null}
        </div>
      ) : null}
      {/* Consistent with the actual rendering conditions of the banner, it only hides the entrance and does not clear the task status. */}
      {!visibleError && initialization?.status !== "failed" ? (
        <ComposerStatusRow key={JSON.stringify([workspaceIdentity, workspacePath, sessionId])}>
          {statusContent}
        </ComposerStatusRow>
      ) : null}
      {/* The negative bottom margin of the queue is used to connect the input box; it must be adjacent to the input box to avoid blocking the state capsule. */}
      {queueContent}

      <div
        data-composer-element-screenshots={hiddenElementScreenshotsMarker || undefined}
        data-highspeed-composer={highspeedCard ? "true" : undefined}
        data-highspeed-entrance={highspeedCard ? highspeedEntrance : undefined}
        className={cn(
          "chat-composer-input-surface relative w-full",
          contextHeader && "rounded-2xl bg-surface shadow-xl/5",
          highspeedCard && "highspeed-composer-surface",
          highspeedPresented && "highspeed-placeholder-presented",
        )}
      >
        {highspeedCard ? (
          <HighspeedComposerBackground
            key={highspeedCard.cardId}
            animated={highspeedEntranceAnimated}
            onModelTransitionStart={handleHighspeedModelTransitionStart}
          />
        ) : null}
        {contextHeader ? (
          // Same wrapper as the old ChatViewComposer contextHeaderContent (workspace menu + Git branch).
          <div className="relative z-10 p-1.5 flex min-w-0 flex-wrap items-center gap-0">
            <ComposerSubmissionPendingContext.Provider value={updateTargetSelectionPending}>
              {contextHeader}
            </ComposerSubmissionPendingContext.Provider>
          </div>
        ) : null}
        {conversationSelectionLimitReason ? (
          <div
            role="alert"
            className="relative z-10 mb-2 w-full rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-ui-base text-foreground"
          >
            {intl.formatMessage({
              id: `chat.selections.limit.${conversationSelectionLimitReason}`,
            })}
          </div>
        ) : null}
        <ChatPromptEditor
          extraPlugins={elementMentionPlugin}
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          taskId={sessionId}
          skillCatalogSessionId={skillCatalogSessionId}
          placeholder={
            remoteAvailable
              ? normalPlaceholder
              : intl.formatMessage({ id: "remote.conversation.sendUnavailable" })
          }
          disabled={disabled || (mode === "reject" && !recoveryAvailable)}
          submitting={pending}
          submitDisabled={
            pending ||
            connectionPending ||
            (!canReload &&
              (runtimeBlocked || !routingAllowsSend || !attachmentsReady || !submissionReady))
          }
          allowSubmitWhenEmpty={
            // The send button already treats code comments as sendable context, but the same state was missed here,
            // When the empty text is only attached with code comments, Enter is judged as empty by the editor, and the send button must be clicked instead.
            hasCodeCommentContexts ||
            hasAttachments ||
            hasWebElementContexts ||
            hasPptxElementReferences ||
            hasConversationSelectionReferences ||
            hasPluginUiContexts
          }
          enterSubmits={enterSubmits}
          onModifiedSubmit={modifiedEnterSubmits ? handleModifiedEditorSubmit : undefined}
          submitLabel={sendTooltipTitle}
          showSlashButton
          // @ is the main entrance of Plugin / File / Conversation / Artboard; # Conversation and $ / ¥ / ￥ Skills
          // Still compatible with triggering by MentionPlugin, but no longer displayed repeatedly in + menu.
          showMentionButton
          topContent={topContentNode}
          attachmentAction={runtimeBlocked ? undefined : attachmentAction}
          inputTestId={TID_V4_COMPOSER_INPUT}
          inputApiRef={inputApiRef}
          promptHistory={promptHistory}
          avoidIosInputFocusZoom={avoidIosInputFocusZoom}
          compactPlaceholder={compactMobilePlaceholder}
          // Bugfix reason: The command catalog must come completely from the CLI workspace slash catalog; the UI only
          // The secondary pane hides goals according to product capabilities and does not add any built-in commands or aliases.
          excludedSlashCommandNames={suppressGoalCommands ? ["goal"] : undefined}
          appSlashCommands={appSlashCommands?.filter((command) =>
            command.recovery ? recoveryAvailable : !runtimeBlocked,
          )}
          enableMentionPanel
          leadingActions={leadingActionsNode}
          submitControl={submitControlNode}
          layout={layout}
          className="p-0"
          shellClassName={
            highspeedCard
              ? "relative z-10 !rounded-none !border-0 !bg-transparent !transition-none hover:!border-transparent focus-within:!border-transparent focus-within:!bg-transparent"
              : undefined
          }
          onChange={handleEditorChange}
          onUserInputClear={handleUserInputClear}
          onUserInputPresenceChange={handleUserInputPresenceChange}
          onUserInputStart={handleUserInputStart}
          onFocus={handleEditorFocus}
          onSubmit={handleEditorSubmit}
          onWhiteboardMentionSelected={attachmentsApi.handleWhiteboardMentionSelected}
          onPaste={attachmentsApi.handlePaste}
        />
        {attachmentsApi.attachmentError ? (
          <p className="flex items-start gap-2 p-3 text-ui-base text-warning">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <span>{attachmentsApi.attachmentError}</span>
          </p>
        ) : null}
      </div>
      <ImagePreviewDialog
        initialIndex={attachmentPreviewIndex}
        items={composerMediaPreviewItems}
        onOpenChange={setAttachmentPreviewOpen}
        open={attachmentPreviewOpen}
      />
      <ChatMediaAttachmentPreviewDialog
        attachment={pdfAttachmentPreview}
        open={pdfAttachmentPreviewOpen}
        onOpenChange={(open) => {
          setPdfAttachmentPreviewOpen(open);
          if (!open) setPdfAttachmentPreview(null);
        }}
      />
      <Dialog
        open={heldQueueConfirmation !== null}
        onOpenChange={(open) => {
          if (!open && !pendingRef.current) {
            if (heldQueueConfirmation?.telemetrySeed.localTtft)
              getLocalTtftObserver()?.exclude(
                heldQueueConfirmation.telemetrySeed.localTtft,
                "cancelled",
              );
            setHeldQueueConfirmation(null);
          }
        }}
      >
        <DialogContent
          data-testid={TID_V4_PAUSED_QUEUE_SEND_DIALOG}
          showCloseButton={false}
          className="max-w-xl gap-6 p-6 sm:p-8"
        >
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-md"
              disabled={pending}
              aria-label={intl.formatMessage({ id: "common.close" })}
              className="absolute top-4 right-4"
            >
              <XIcon className="size-5" />
            </Button>
          </DialogClose>
          <DialogHeader className="gap-3 pr-8">
            <DialogTitle className="text-xl font-semibold sm:text-2xl">
              {intl.formatMessage({ id: "chat.queue.sendConfirm.title" })}
            </DialogTitle>
            <DialogDescription className="text-ui-base sm:text-ui-lg">
              {intl.formatMessage(
                { id: "chat.queue.sendConfirm.description" },
                {
                  count: String(heldQueueConfirmation?.queueItemIds.length ?? 0),
                },
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3 sm:gap-3">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              data-testid={TID_V4_COMPOSER_CLEAR_QUEUE_SEND}
              disabled={pending}
              className="min-w-32 rounded-full"
              onClick={handleClearQueueSend}
            >
              {intl.formatMessage({ id: "chat.queue.sendConfirm.clear" })}
            </Button>
            <Button
              type="button"
              size="lg"
              data-testid={TID_V4_COMPOSER_KEEP_QUEUE_SEND}
              disabled={pending}
              className="min-w-32 rounded-full"
              onClick={handleKeepQueueSend}
            >
              {pending ? <Spinner className="size-4" /> : null}
              {intl.formatMessage({ id: "chat.queue.sendConfirm.keep" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const ConversationComposer = memo(ConversationComposerImpl);
