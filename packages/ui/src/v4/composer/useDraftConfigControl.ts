import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { usePixCodeAgentService } from "@/hooks/usePixCodeAgentService.js";
import { toast } from "@/components/ui/toast.js";
/* eslint-disable max-lines -- Composer draft owner simultaneously closes the selection, text, and submission life cycles, maintaining a single state boundary. */
// The current edit is held by Composer; enter the existing Session to restore permissions/Plan from the current snapshot, and only respond to new changes online.
// The Renderer intent is saved immediately when the menu is clicked. Prewarm and Submission only consume it and do not overwrite it in reverse.
//
// Workspace presentation Hydration only provides mode and slash commands; model candidates, capabilities and preferred values
// Unified from target Host ModelSelectionView.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PIXCODE_AGENT_PROVIDER, resolveExecutionState } from "@pixcode/shared";
import type {
  DraftModelMigrationNotice,
  DraftModelMigrationRule,
  PixCodeConfigOption,
  ModelSelection,
  PixCodeProvider,
  PixCodeSlashCommand,
} from "@pixcode/shared";
import type { SessionConfigState } from "@pixcode/shared/pixcode-protocol-v4";
import type { IModelSelectionService } from "@pixcode/services";
import { completeNewModelSelection } from "@pixcode/provider";
import {
  useModelSelectionServiceView,
  type ModelSelectionRead,
} from "@/hooks/useModelSelectionView.js";
import { submissionModeSchema } from "@pixcode/shared/pixcode-protocol-v4";
import { prepareWorkspaceWithPixCodeSessionService } from "@/hooks/useWorkspacePrepare.js";
import { usePixCodeSessionService } from "@/hooks/usePixCodeSessionService.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { parseModelPickerValue } from "@/lib/pixcodeSessionProjection.js";
import {
  isSameModelSelection,
  replaceComposerRecentModelSelection,
  resolveDraftInitialModelSelection,
} from "@/lib/composerRecent.js";
import { initializeNewTaskDraft } from "@/v4/composer/newTaskDraft.js";
import { useComposerClientNamespace, useOptionalServices } from "@/hooks/useServices.js";
import { resolveComposerScope, composerScopeKey } from "@/v4/composer/composerDraftStore.js";
import {
  decideDraftModelMigration,
  markDraftModelMigrationNoticeShown,
  readDraftModelMigrationMarker,
  shouldShowDraftModelMigrationNotice,
  writeDraftModelMigrationMarker,
  type DraftModelMigrationSource,
} from "@/v4/composer/draftModelMigration.js";
import {
  clearV4ComposerDraft,
  persistV4ComposerDraft,
  readV4ComposerDraft,
  V4_DRAFT_SCOPE_ROOT,
  type V4ComposerDraft,
} from "@/v4/composer/composerDraftStore.js";
import { resolveAppFollowupMode } from "@/v4/composer/followupModeSettings.js";
import { isComposerEditScopeId } from "@/composer-edit-mode/contract.js";
import { logger } from "@/logger.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";

/** Directory hydration solo (per workspaceKey): draft, existing session and strict mode dual mount share one RPC. */
const workspaceCatalogHydrationFlights = new Map<string, Promise<void>>();

export function applyDraftModelSelection(
  current: Partial<SessionConfigState>,
  model: ModelSelection,
): Partial<SessionConfigState> {
  const next = {
    ...current,
    modelSelection: {
      providerId: model.providerId,
      modelId: model.modelId,
      ...(model.options ? { options: { ...model.options } } : {}),
    },
    provider: model.providerId,
    model: model.modelId,
  };
  // thought is a subsidiary configuration of the model. Keeping the source after cutting the model will allow the barrier to be configured before the launch.
  // After the target model has been successfully cut, it will be written again as "same model explicit cut thought" and must be cleared first.
  delete next.thought;
  return next;
}

export function shouldHydrateWorkspaceCatalog(params: {
  configOptions: readonly PixCodeConfigOption[];
  sessionId: string | null;
  slashCommands: readonly PixCodeSlashCommand[];
}): boolean {
  const hasModePresentation = params.configOptions.some(
    (option) => option.category === "mode" && option.type === "select",
  );
  // slashCommands belong to the workspace identity and will not be restored with the existing session projection.
  // Therefore, existing sessions must be hydrated independently as long as the directory is empty; the mode directory is no longer provided indirectly through the model directory.
  return params.slashCommands.length === 0 || !hasModePresentation;
}

export type ComposerDraftContent = Pick<V4ComposerDraft, "text" | "editorStateJson" | "mention">;

export interface ComposerSubmissionDraftTransactionResult {
  current: boolean;
  applied: boolean;
}

export interface ComposerSubmissionDraftTransaction {
  claim: () => boolean;
  restore: () => ComposerSubmissionDraftTransactionResult;
  finalize: () => ComposerSubmissionDraftTransactionResult | null;
  release: () => void;
  matchesTarget: (scopeToken: symbol) => boolean;
}

export interface DraftConfigControl {
  modelSelectionRead: ModelSelectionRead;
  /** Renderer configuration submitted next time; the current permissions will be restored, and only the corresponding fields will be synchronized for online authorization. */
  draftConfig: Partial<SessionConfigState>;
  /** The draft has selected config (partial); createdSession is carried by buildDraftCreateConfigPayload. */
  draftConfigRef: React.RefObject<Partial<SessionConfigState>>;
  /** Initialization config frozen in the current draft life cycle; only used when prewarm/createSession is established. */
  resolveInitialDraftConfig: () => Partial<SessionConfigState> | undefined;
  composerDraft: V4ComposerDraft;
  /** Current scope incarnation; Root promotion uses the same token, leaving and returning will generate a new token. */
  composerDraftScopeToken: symbol;
  /** The input hot path only temporarily stores the text and does not trigger parent render or localStorage. */
  stageComposerContent: (content: ComposerDraftContent) => void;
  /** Capture one-time life cycle closure for effect setup; only write back the scope incarnation after switching. */
  captureComposerContentLifecycleCommit: () => (content: ComposerDraftContent) => void;
  /** The scope when the sending transaction is bound and submitted; neither failure recovery nor successful settlement can be written to the scope that is subsequently switched. */
  captureComposerSubmissionDraftTransaction: (
    content: ComposerDraftContent,
  ) => ComposerSubmissionDraftTransaction;
  /** Ordinary saving only saves the existing text buffer and does not publish the full page configuration update. */
  persistComposerContent: (content: ComposerDraftContent) => void;
  updateComposerContent: (content: ComposerDraftContent) => void;
  replaceComposerDraft: (draft: Omit<V4ComposerDraft, "updatedAt">) => void;
  /** After the new task is accepted, atomically transfer the current complete Root Draft to the real Session scope. */
  promoteComposerDraft: (createdSessionId: string) => boolean;
  /** Capture original intent before submission; only call return function after authoritative accepted. */
  captureAcceptedModelSelection: (
    selection: ModelSelection,
    expectedSelection?: ModelSelection,
  ) => () => void;
  handleDraftSelectModel: (modelProvider: string, model: string, reasoningLevel?: string) => void;
  handleDraftSelectThought: (thought: string) => void;
  handleDraftSwitchMode: (mode: string) => void;
  /** Composer editing submission has been settled: the model and mode of the editing state are retained when exiting the editing state and returning to the original draft (Plan is not retained). */
  keepEditConfigOnExit: (editScopeId: string) => void;
  /** After the warm-up identity is ready, observe the new authorization of the draft it belongs to, without changing the root scope of Composer. */
  observeDraftPermissionGrant: (
    sourceSessionId: string,
    config: Partial<SessionConfigState>,
  ) => void;
  /** The server-side rule migrates the bubble copy table when the draft model opened this time and the device has not prompted the rule version. */
  modelMigrationNotice: DraftModelMigrationNotice | null;
  /** Called when the bubble is actually displayed; the same rule version will no longer prompt after that. */
  markModelMigrationNoticeShown: () => void;
  dismissModelMigrationNotice: () => void;
}

interface ComposerDraftPersistenceTarget {
  scopeKey: string;
  incarnation: symbol;
  contentRevision: { current: number };
  baseDraft: V4ComposerDraft;
  persist: (draft: V4ComposerDraft) => boolean;
}

interface ComposerState {
  scopeKey: string;
  incarnation: symbol;
  workspaceKey: string;
  draft: V4ComposerDraft;
  /** edit = edit scope of composer editing state: content and configuration are pre-filled when entering the editing state, and do not follow the Session snapshot. */
  initialization: "new-task" | "session" | "promotion" | "edit";
  observedConfig?: {
    sourceSessionId?: string;
    permissionGrantId?: string;
    planTransitionId?: string;
  };
  promotedSessionId?: string;
  /** The source and original selection of the model when the Root draft is opened this time; only they participate in server-side draft model migration. */
  migration?: { source: DraftModelMigrationSource; base: ModelSelection };
}

function hasSameComposerDraftContent(left: V4ComposerDraft, right: V4ComposerDraft): boolean {
  return (
    left.text === right.text &&
    left.editorStateJson === right.editorStateJson &&
    left.mention === right.mention
  );
}

export function useDraftConfigControl(params: {
  workspacePath: string;
  workspaceIdentity?: string;
  provider?: PixCodeProvider;
  /** Session switching restores text/models, permissions and Plan using the current snapshot. */
  sessionId: string | null;
  /** Only the first projection matching the current Session can be used for initialization; null means the recovery has not been completed. */
  sessionConfig?: Partial<SessionConfigState> | null;
  /** The provider registry is allowed to pull up the Agent only after it has passed the renderer readiness access control. */
  agentStartupAllowed?: boolean;
  modelSelectionService: IModelSelectionService | null;
  /** Composer editing state: The draft is switched to the edit scope of the Session, and the original draft remains in the original scope. */
  editScopeId?: string | null;
}): DraftConfigControl {
  const { intl } = usePixCodeIntl();
  const {
    workspacePath,
    workspaceIdentity,
    provider,
    sessionId,
    sessionConfig,
    agentStartupAllowed = true,
    modelSelectionService,
    editScopeId = null,
  } = params;
  const workspaceKey = workspaceIdentity?.trim() || workspacePath;
  const displayProvider = provider ?? PIXCODE_AGENT_PROVIDER;
  const agentService = usePixCodeAgentService(workspacePath, null, workspaceIdentity);
  useEffect(() => {
    const subscription = agentService.onDynamicPluginStartupDegraded({
      workspacePath,
      workspaceIdentity,
    })(() => {
      toast(intl.formatMessage({ id: "plugins.startupTimeout" }), {
        variant: "warning",
        durationMs: 10_000,
        dedupeKey: `plugins-startup:${workspaceKey}`,
      });
    });
    return () => subscription.dispose();
  }, [agentService, intl, workspacePath, workspaceIdentity, workspaceKey]);
  const pixcodeSessionService = usePixCodeSessionService(workspacePath, null, workspaceIdentity);
  const { settings: sharedSettings } = useSettings();
  const appFollowupMode = resolveAppFollowupMode(sharedSettings);
  const scopeId = sessionId === null ? V4_DRAFT_SCOPE_ROOT : (editScopeId ?? sessionId);
  const clientNamespace = useComposerClientNamespace();
  const draftProjectId = usePixCodeSessionStore(
    (state) => state.workspaces[workspaceKey]?.draftProjectId,
  );
  const rootScope = useMemo(
    () => resolveComposerScope(draftProjectId, workspaceIdentity, clientNamespace),
    [draftProjectId, workspaceIdentity, clientNamespace],
  );
  const draftFocusVersion = usePixCodeSessionStore((state) =>
    sessionId === null ? (state.workspaces[workspaceKey]?.draftFocusVersion ?? 0) : 0,
  );
  // New Task can reuse the same pane; when there is no text, Recent must be retrieved again, and you cannot just clear the disk and leave the old memory.
  const scopeKey = JSON.stringify([
    workspaceKey,
    scopeId,
    draftFocusVersion,
    sessionId === null ? composerScopeKey(rootScope) : null,
  ]);
  const navigationInitialization = usePixCodeSessionStore((state) => {
    const workspace = state.workspaces[workspaceKey];
    return workspace?.activeTaskId === sessionId &&
      workspace?.composerInitialization?.taskId === sessionId
      ? workspace.composerInitialization
      : undefined;
  });
  const loadedScope = useMemo<ComposerState>(() => {
    const saved = readV4ComposerDraft(workspacePath, workspaceIdentity, scopeId, rootScope);
    return {
      scopeKey,
      incarnation: Symbol(scopeKey),
      workspaceKey,
      draft: saved ?? { text: "", updatedAt: 0, ...navigationInitialization?.config },
      initialization: isComposerEditScopeId(scopeId)
        ? "edit"
        : sessionId === null || (!saved && navigationInitialization)
          ? "new-task"
          : "session",
      // The initialized text draft is the migration source opened this time; the old draft lacking mode will be initialized by Recent later.
      ...(sessionId === null && saved?.mode && saved.modelSelection
        ? { migration: { source: "rootDraft" as const, base: saved.modelSelection } }
        : {}),
    };
  }, [scopeKey]);
  const [storedState, setStoredState] = useState(loadedScope);
  const stagedContentRef = useRef<
    | (ComposerDraftPersistenceTarget & {
        content: Pick<V4ComposerDraft, "text" | "editorStateJson" | "mention">;
      })
    | null
  >(null);
  // The original scope state before entering the composer editing state.
  // Bug root cause: Press "session" to reload when exiting the editing state and returning to the original scope, observedConfig is empty, first frame snapshot
  // The mode/Plan of the draft will be overwritten with the current configuration of the Session (Plan changes from true to false after canceling the edit in PA158-05).
  // The editing state only temporarily borrows composer, and the observation progress of the original scope is not interrupted, so the state before entering is used when exiting;
  // The draft is stored first (the latest text has been placed when leaving the scope), and the memory draft before entering is used when it is not placed.
  // It is only overwritten when entering the editing state, and is not cleared during render: the same switch may be rendered multiple times, and clearing will cause subsequent renders to
  // Fall back to reinitialization.
  const suspendedStateRef = useRef<ComposerState | null>(null);
  const suspended = suspendedStateRef.current;
  // Submit the settled edit scope key (docs/ui/composer-edit-mode.md "Toolbar configuration for exiting edit mode").
  // Bug root cause: Exiting the editing mode only restores the draft before entering. The model changed in the editing mode is replaced by the old model after submission. The next message
  // Quietly revert to the old model. When the submission is successful, switch to the model and mode in the same rendering as the exit, and do not change it after exiting to avoid a frame flashback;
  // Cancel without marking, restore all. The scope of each edit has a new nonce, and the old mark will not hit the next edit.
  const keptEditScopeKeyRef = useRef<string | null>(null);
  // The first is the address migration of the same pane, and new edits during it are retained; the second configuration is not retained when changing pages or uninstalling.
  let currentState: ComposerState =
    storedState.scopeKey === scopeKey
      ? storedState
      : storedState.initialization === "edit" && suspended?.scopeKey === scopeKey
        ? {
            ...suspended,
            draft: withKeptEditConfig(
              loadedScope.draft.updatedAt > 0 ? loadedScope.draft : suspended.draft,
              keptEditScopeKeyRef.current === storedState.scopeKey ? storedState.draft : null,
            ),
          }
        : storedState.workspaceKey === workspaceKey && storedState.promotedSessionId === sessionId
          ? {
              ...storedState,
              scopeKey,
              // Root→session promotion is the address migration of the same pane; sending transactions must use the same incarnation.
              incarnation: storedState.incarnation,
              initialization: "promotion",
              observedConfig: undefined,
              promotedSessionId: undefined,
            }
          : loadedScope;
  if (
    storedState.scopeKey !== scopeKey &&
    currentState.initialization === "edit" &&
    storedState.initialization !== "edit"
  ) {
    suspendedStateRef.current = storedState;
  }
  let draft = currentState.draft;
  // View only parses the selection at the beginning of this render; migration determination must confirm that the input of View is the original selection.
  const modelSelectionInput = draft.modelSelection;
  const modelSelectionRead = useModelSelectionServiceView(
    modelSelectionService,
    true,
    "remote-waiting",
    {
      selection: modelSelectionInput ?? null,
    },
  );
  const modelSelectionView =
    modelSelectionRead.state.status === "ready" ? modelSelectionRead.state.view : null;
  if (currentState.initialization === "new-task" && !draft.mode && modelSelectionView) {
    const initialized = initializeNewTaskDraft(
      draft,
      workspacePath,
      workspaceIdentity,
      modelSelectionView,
      rootScope,
    );
    draft = initialized.draft;
    if (sessionId === null && initialized.recentModelSelection)
      currentState = {
        ...currentState,
        migration: { source: "recent", base: initialized.recentModelSelection },
      };
  }
  // The empty configuration initializes the permissions first, and the old logic permanently skips model initialization because the mode already exists.
  // Only fills first available selections for Root drafts without model intent; does not reset body, permissions, or plan,
  // It also does not replace expired old selections, existing Sessions, or shared imported configurations.
  if (sessionId === null && !draft.modelSelection && modelSelectionView) {
    const selection = resolveDraftInitialModelSelection(modelSelectionView, null).selection;
    if (selection) draft = { ...draft, modelSelection: selection };
  }
  // The mode/Plan of the edit scope is the submitted configuration for this edit and cannot be overwritten by the initialization of the first frame of the Session snapshot.
  if (sessionId && sessionConfig && currentState.initialization !== "edit") {
    const previous = currentState.observedConfig;
    const observedConfig = {
      permissionGrantId: sessionConfig.permissionGrant?.interactionId,
      planTransitionId: sessionConfig.planTransition?.toolCallId,
    };
    const firstSnapshot = !previous;
    const mode = submissionModeSchema.safeParse(sessionConfig.mode);
    const currentMode = mode.success && mode.data !== "plan" ? mode.data : "build";
    const currentPlan = resolveExecutionState(sessionConfig).planEnabled;
    if (firstSnapshot && currentState.initialization === "session") {
      // The old model was retained while the draft body existed, causing transfers confirmed while away to be revoked when sent back.
      // Ordinary session configuration is subject to Session and the main text is retained; new tasks and message editing scope do not use this recovery branch.
      draft = {
        ...draft,
        mode: currentMode,
        planEnabled: currentPlan,
        modelSelection: sessionConfig.modelSelection,
      };
    } else if (previous) {
      // Only new associations that appear after this opening are processed; the latest snapshot value is used, and fixed yolo/Plan cannot be deduced from historical events.
      const permissionChanged =
        observedConfig.permissionGrantId &&
        observedConfig.permissionGrantId !== previous.permissionGrantId;
      const planChanged =
        observedConfig.planTransitionId &&
        observedConfig.planTransitionId !== previous.planTransitionId;
      if (permissionChanged || planChanged)
        draft = {
          ...draft,
          ...(permissionChanged ? { mode: currentMode } : {}),
          ...(planChanged ? { planEnabled: currentPlan } : {}),
        };
    }
    if (
      firstSnapshot ||
      observedConfig.permissionGrantId !== previous.permissionGrantId ||
      observedConfig.planTransitionId !== previous.planTransitionId
    ) {
      currentState = { ...currentState, observedConfig };
    }
  }
  if (draft !== currentState.draft) currentState = { ...currentState, draft };
  if (currentState !== storedState) setStoredState(currentState);
  const stateRef = useRef(currentState);
  stateRef.current = currentState;
  // Reason: Pressing revision to clear the draft will permanently write an empty selection if it is temporarily unavailable. Only the current result is derived here,
  // Text/mode auto-save continues to save the original intent in the draft; display is retained when the read is not ready, and submission is blocked by View access.
  // When the first configuration of an existing session has not been restored, the View of null selection is only the default value of the new task and cannot be displayed in this session.
  // The configuration of the edit scope has been explicitly preset when entering the editing state, without waiting for the Session snapshot (docs/ui/composer-edit-mode.md).
  const sessionConfigPending =
    sessionId !== null && currentState.initialization !== "edit" && !currentState.observedConfig;
  const effectiveSelection =
    modelSelectionView && !sessionConfigPending
      ? (modelSelectionView.effectiveSelection ?? undefined)
      : draft.modelSelection;
  const draftConfig = useMemo<Partial<SessionConfigState>>(
    () => ({
      mode:
        currentState.initialization === "session" && !currentState.observedConfig
          ? undefined
          : draft.mode,
      planEnabled: draft.planEnabled ?? false,
      modelSelection: effectiveSelection,
      provider: effectiveSelection?.providerId ?? "",
      model: effectiveSelection?.modelId ?? "",
      thought: effectiveSelection?.options?.reasoningLevel ?? "",
    }),
    [
      draft.mode,
      draft.planEnabled,
      effectiveSelection,
      currentState.initialization,
      currentState.observedConfig,
    ],
  );
  const draftConfigRef = useRef(draftConfig);
  draftConfigRef.current = draftConfig;
  const createDraftPersistence = useCallback(
    (targetScopeId = stateRef.current.promotedSessionId ?? scopeId) => {
      const workspace = usePixCodeSessionStore
        .getState()
        .getWorkspaceState(workspacePath, workspaceIdentity);
      return (value: V4ComposerDraft) => {
        const current = usePixCodeSessionStore
          .getState()
          .getWorkspaceState(workspacePath, workspaceIdentity);
        // Bug root cause: After automatic saving no longer triggers parent render, the old closure may write back the closed group ownership.
        // The same draft reads the latest intent from the unique owner; ownership of the original scope is still frozen when a new draft/project has taken over.
        const placement =
          current.draftFocusVersion === workspace.draftFocusVersion &&
          current.draftProjectId === workspace.draftProjectId
            ? current
            : workspace;
        return persistV4ComposerDraft(
          workspacePath,
          workspaceIdentity,
          targetScopeId,
          scopeId === V4_DRAFT_SCOPE_ROOT
            ? {
                ...value,
                projectId:
                  placement.draftProjectId !== undefined
                    ? placement.draftProjectId
                    : value.projectId,
                // undefined is an explicit revocation of the grouping and cannot fall back to the taskGroupId in the old body snapshot.
                taskGroupId: placement.draftTaskGroupId,
              }
            : value,
          rootScope,
        );
      };
    },
    [workspacePath, workspaceIdentity, scopeId, rootScope],
  );
  const draftPersistence = createDraftPersistence();
  const draftPersistenceRef = useRef(draftPersistence);
  draftPersistenceRef.current = draftPersistence;
  const incarnation = currentState.incarnation;
  const scopeContentRevisionRef = useRef(new Map<string, { current: number }>());
  const promotedRevisionSourceKey =
    currentState.initialization === "promotion" && storedState.scopeKey !== scopeKey
      ? storedState.scopeKey
      : scopeKey;
  const scopePersistenceTarget = useMemo<ComposerDraftPersistenceTarget>(() => {
    const contentRevision = scopeContentRevisionRef.current.get(promotedRevisionSourceKey) ?? {
      current: 0,
    };
    scopeContentRevisionRef.current.set(scopeKey, contentRevision);
    return {
      scopeKey,
      incarnation,
      contentRevision,
      baseDraft: stateRef.current.draft,
      persist: createDraftPersistence(),
    };
  }, [createDraftPersistence, incarnation, promotedRevisionSourceKey, scopeKey]);
  const bumpScopeContentRevision = useCallback((target: ComposerDraftPersistenceTarget) => {
    target.contentRevision.current += 1;
  }, []);
  const persistDraft = useCallback(
    (value: V4ComposerDraft) => draftPersistenceRef.current(value),
    [],
  );
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (navigationInitialization)
      usePixCodeSessionStore
        .getState()
        .consumeComposerInitialization(workspacePath, navigationInitialization, workspaceIdentity);
  }, [scopeKey, navigationInitialization, workspacePath, workspaceIdentity]);
  const isCurrentScope = useCallback(
    () =>
      mountedRef.current &&
      stateRef.current.scopeKey === scopeKey &&
      stateRef.current.incarnation === incarnation &&
      (sessionId !== null ||
        (usePixCodeSessionStore.getState().getWorkspaceState(workspacePath, workspaceIdentity)
          .draftFocusVersion ?? 0) === draftFocusVersion),
    [scopeKey, incarnation, sessionId, workspacePath, workspaceIdentity, draftFocusVersion],
  );
  const mergeStagedContent = useCallback(
    (current: V4ComposerDraft): V4ComposerDraft => {
      const staged = stagedContentRef.current;
      if (!staged || staged.scopeKey !== scopeKey) return current;
      return {
        ...current,
        editorStateJson: undefined,
        mention: undefined,
        ...staged.content,
      };
    },
    [scopeKey],
  );
  useEffect(() => {
    if (!hasSameComposerDraftContent(scopePersistenceTarget.baseDraft, currentState.draft)) {
      bumpScopeContentRevision(scopePersistenceTarget);
    }
    scopePersistenceTarget.baseDraft = currentState.draft;
    scopePersistenceTarget.persist = draftPersistenceRef.current;
    const pending = stagedContentRef.current;
    if (pending?.scopeKey === scopeKey) {
      pending.baseDraft = currentState.draft;
      pending.persist = draftPersistenceRef.current;
    }
  }, [currentState.draft, scopeKey, scopePersistenceTarget]);
  useEffect(
    () => () => {
      const pending = stagedContentRef.current;
      if (!pending || pending.scopeKey !== scopeKey) return;
      pending.persist({
        ...pending.baseDraft,
        editorStateJson: undefined,
        mention: undefined,
        ...pending.content,
      });
      stagedContentRef.current = null;
    },
    [scopeKey],
  );
  const lastPersistedDraftRef = useRef<V4ComposerDraft | null>(null);
  useEffect(() => {
    if (
      draft.mode &&
      draft !== lastPersistedDraftRef.current &&
      stateRef.current.draft === draft &&
      stateRef.current.scopeKey === scopeKey
    ) {
      persistDraft(mergeStagedContent(draft));
      lastPersistedDraftRef.current = draft;
    }
  }, [draft, scopeKey, persistDraft, mergeStagedContent]);
  const updateComposerDraft = useCallback(
    (update: (current: V4ComposerDraft) => V4ComposerDraft) => {
      // Delayed editor callbacks from the old scope cannot write to the session just switched to.
      if (!isCurrentScope()) return;
      const previous = mergeStagedContent(stateRef.current.draft);
      const next = update(previous);
      if (!hasSameComposerDraftContent(previous, next)) {
        bumpScopeContentRevision(scopePersistenceTarget);
      }
      const staged = stagedContentRef.current;
      if (staged?.scopeKey === scopeKey) stagedContentRef.current = null;
      const nextState = { ...stateRef.current, draft: next };
      stateRef.current = nextState;
      scopePersistenceTarget.baseDraft = next;
      scopePersistenceTarget.persist = draftPersistenceRef.current;
      const selection =
        next.modelSelection === previous.modelSelection
          ? draftConfigRef.current.modelSelection
          : next.modelSelection;
      draftConfigRef.current = {
        mode: next.mode,
        planEnabled: next.planEnabled ?? false,
        modelSelection: selection,
        provider: selection?.providerId ?? "",
        model: selection?.modelId ?? "",
        thought: selection?.options?.reasoningLevel ?? "",
      };
      setStoredState(nextState);
      persistDraft(next);
      lastPersistedDraftRef.current = next;
    },
    [isCurrentScope, mergeStagedContent, persistDraft, scopePersistenceTarget],
  );
  const updateDraftConfig = useCallback(
    (update: (current: Partial<SessionConfigState>) => Partial<SessionConfigState>) => {
      const next = update(draftConfigRef.current);
      const mode = submissionModeSchema.safeParse(next.mode);
      updateComposerDraft((current) => ({
        ...current,
        mode: mode.success ? mode.data : current.mode,
        modelSelection: next.modelSelection,
        // Explicit selections made during the import wait directory are also valid selections and can no longer be overridden by default initialization.
        ...(current.mode ? {} : { mode: mode.success ? mode.data : "build" }),
      }));
    },
    [updateComposerDraft],
  );

  // ── Server-side draft model migration (docs/chat/draft-model-migration.md)──
  // The rules are read once each time the Root draft is opened; the Host is cached at server intervals, and reading will also trigger the refresh of expired snapshots.
  const clientConfigService = useOptionalServices()?.clientConfigService ?? null;
  const [migrationRule, setMigrationRule] = useState<{
    incarnation: symbol;
    rule: DraftModelMigrationRule | null | "unknown";
  } | null>(null);
  useEffect(() => {
    if (sessionId !== null || !clientConfigService) return;
    let active = true;
    void Promise.resolve()
      .then(() => clientConfigService.getSnapshot())
      .then(
        (snapshot) => {
          if (active) setMigrationRule({ incarnation, rule: snapshot.draftModelMigration ?? null });
        },
        (error: unknown) => {
          if (!active) return;
          logger.debug(
            "[draft-model-migration] Rule reading failed, no migration will be performed this time.",
            { error },
          );
          setMigrationRule({ incarnation, rule: "unknown" });
        },
      );
    return () => {
      active = false;
    };
  }, [clientConfigService, incarnation, sessionId]);
  // Bug root cause: The bubble was bound to the incarnation opened this time. After restarting the first screen migration, the user will immediately click "New" to
  // draftFocusVersion rebuilds the scope, the bubble is discarded before being displayed, and the migration marker is written, and is never prompted again.
  // The bubble only says "prompted" when it is displayed, so the pending display state is retained in the draft scope and will continue to be displayed when the scope is reopened.
  // Root cause of the bug: The status is still retained after it is displayed. The user uses the keyboard to send without closing the bubble. When returning to the same project to create a new one, the old bubble pops up again.
  // The displayed bubble ends after leaving the draft (first entering the session, switching to other scopes); reopening the same scope does not count as leaving.
  const migrationScopeKey = composerScopeKey(rootScope);
  const [migrationNotice, setMigrationNotice] = useState<{
    scopeKey: string;
    revision: number;
    /** Fixed according to the rules during migration; when displayed, the copy will be taken according to the language of the device. */
    notice: DraftModelMigrationNotice;
    shown?: boolean;
  } | null>(null);
  const migrationDecidedRef = useRef<symbol | null>(null);
  const migration = currentState.migration;
  useEffect(() => {
    if (sessionId !== null || !migration || migrationDecidedRef.current === incarnation) return;
    // After this render, the draft may have been handed over to the publisher (claim source is cleared simultaneously), whichever is latest.
    if (stateRef.current.migration !== migration) return;
    // The user changed the model first: it will not be migrated this time to avoid explicit selection being overwritten by rules when the model is changed back to the original model later.
    if (!isSameModelSelection(draft.modelSelection, migration.base)) {
      migrationDecidedRef.current = incarnation;
      logger.debug("[draft-model-migration] User has changed model selection, skip", {
        source: migration.source,
      });
      return;
    }
    if (
      !modelSelectionView ||
      !isSameModelSelection(modelSelectionInput, migration.base) ||
      migrationRule?.incarnation !== incarnation
    )
      return;
    migrationDecidedRef.current = incarnation;
    const { rule } = migrationRule;
    // If the rule is unknown or has not been issued, no mark will be written. It will be judged next time it is opened.
    if (rule === "unknown" || rule === null) return;
    const decision = decideDraftModelMigration({
      rule,
      marker: readDraftModelMigrationMarker(rootScope, migration.source),
      base: migration.base,
      view: modelSelectionView,
    });
    if (decision.kind !== "migrate") {
      if (decision.kind === "settle")
        writeDraftModelMigrationMarker(rootScope, migration.source, rule.revision);
      logger.debug("[draft-model-migration] Determination completed", {
        kind: decision.kind,
        reason: decision.reason,
        source: migration.source,
        revision: rule.revision,
      });
      return;
    }
    if (!isCurrentScope()) return;
    // The same path as selecting the model from the menu: Draft and preheat only consume the Renderer intent, and the model is submitted atomically with the initial release.
    updateDraftConfig((current) => applyDraftModelSelection(current, decision.selection));
    if (migration.source === "recent")
      replaceComposerRecentModelSelection(rootScope, migration.base, decision.selection);
    writeDraftModelMigrationMarker(rootScope, migration.source, rule.revision);
    // Each rule version can be used at most once in each scope. The production package also needs to check user feedback and run life cycle logs accordingly.
    logger.lifecycle.info(
      "[draft-model-migration] The draft model has been migrated according to server rules",
      {
        source: migration.source,
        revision: rule.revision,
        providerId: decision.selection.providerId,
        fromModelId: decision.from.modelId,
        toModelId: decision.selection.modelId,
      },
    );
    // The client does not have a default copy: when the rule does not have a copy, it will only be migrated and the bubble will not be suspended.
    if (rule.notice && shouldShowDraftModelMigrationNotice(rule.revision))
      setMigrationNotice({
        scopeKey: migrationScopeKey,
        revision: rule.revision,
        notice: rule.notice,
      });
  }, [
    draft.modelSelection,
    incarnation,
    isCurrentScope,
    migration,
    migrationRule,
    migrationScopeKey,
    modelSelectionInput,
    modelSelectionView,
    rootScope,
    sessionId,
    updateDraftConfig,
  ]);
  // After the initial release, the pane will be moved to the official session, and the draft bubble will end; it will not be displayed when switching to other scopes.
  const visibleMigrationNotice =
    sessionId === null && migrationNotice?.scopeKey === migrationScopeKey ? migrationNotice : null;
  const migrationNoticeLeft = migrationNotice?.shown === true && visibleMigrationNotice === null;
  useEffect(() => {
    if (migrationNoticeLeft) setMigrationNotice(null);
  }, [migrationNoticeLeft]);
  const markModelMigrationNoticeShown = useCallback(() => {
    if (!migrationNotice || migrationNotice.shown) return;
    markDraftModelMigrationNoticeShown(migrationNotice.revision);
    setMigrationNotice((current) =>
      current === migrationNotice ? { ...current, shown: true } : current,
    );
  }, [migrationNotice]);
  const dismissModelMigrationNotice = useCallback(() => setMigrationNotice(null), []);
  const observeDraftPermissionGrant = useCallback(
    (sourceSessionId: string, config: Partial<SessionConfigState>) => {
      if (sessionId !== null || !isCurrentScope() || stateRef.current.promotedSessionId) return;
      const previous = stateRef.current.observedConfig;
      const permissionGrantId = config.permissionGrant?.interactionId;
      if (
        previous?.sourceSessionId === sourceSessionId &&
        previous.permissionGrantId === permissionGrantId
      )
        return;
      const next = { ...stateRef.current, observedConfig: { sourceSessionId, permissionGrantId } };
      stateRef.current = next;
      setStoredState(next);
      // The draft has not observed authorization before, and the first release will carry the old mode to revoke full access; only new authorizations from the same source will be consumed.
      if (previous?.sourceSessionId !== sourceSessionId || !permissionGrantId) return;
      const mode = submissionModeSchema.safeParse(config.mode);
      if (!mode.success || mode.data === "plan") return;
      logger.info("[v4-composer] Draft synchronization full access authorization", {
        sourceSessionId,
        permissionGrantId,
        mode: mode.data,
      });
      updateComposerDraft((current) => ({ ...current, mode: mode.data }));
    },
    [sessionId, isCurrentScope, updateComposerDraft],
  );
  const captureAcceptedModelSelection = useCallback(
    (selection: ModelSelection, expectedSelection: ModelSelection = selection): (() => void) => {
      const original = stateRef.current.draft.modelSelection;
      const effective = draftConfigRef.current.modelSelection;
      // Object key order is not selection identity; the protocol cannot therefore throw away accepted writebacks when reconstructing the same selection.
      if (
        effective?.providerId !== expectedSelection.providerId ||
        effective.modelId !== expectedSelection.modelId ||
        effective.options?.reasoningLevel !== expectedSelection.options?.reasoningLevel
      )
        return () => {};
      return () => {
        // Automatic mapping is only fixed after this submission is accepted; old ACKs must not overwrite new intents or new scopes in the meantime.
        if (
          stateRef.current.scopeKey !== scopeKey ||
          stateRef.current.draft.modelSelection !== original
        )
          return;
        updateComposerDraft((current) => ({ ...current, modelSelection: selection }));
      };
    },
    [scopeKey, updateComposerDraft],
  );
  const resolveInitialDraftConfig = useCallback((): Partial<SessionConfigState> | undefined => {
    if (!draftConfigRef.current.mode) return undefined;
    const config = { ...draftConfigRef.current };
    if (appFollowupMode) {
      config.followupMode = appFollowupMode;
    }
    return config;
  }, [appFollowupMode]);

  const stageComposerContent = useCallback(
    (content: Pick<V4ComposerDraft, "text" | "editorStateJson" | "mention">) => {
      // scopeKey will be reused after A₁→B→A₂; the old input callback must also verify the identity of this mount.
      if (!isCurrentScope()) return;
      stagedContentRef.current = {
        scopeKey,
        incarnation,
        contentRevision: scopePersistenceTarget.contentRevision,
        content,
        baseDraft: stateRef.current.draft,
        persist: draftPersistenceRef.current,
      };
      bumpScopeContentRevision(scopePersistenceTarget);
      if (stateRef.current.promotedSessionId) {
        // It is still the same pane from initial admission to routing switching; this narrow window needs to update the owner synchronously to prevent render from reading the ref.
        const nextDraft = {
          ...stateRef.current.draft,
          editorStateJson: undefined,
          mention: undefined,
          ...content,
        };
        const nextState = { ...stateRef.current, draft: nextDraft };
        stateRef.current = nextState;
        scopePersistenceTarget.baseDraft = nextDraft;
        scopePersistenceTarget.persist = draftPersistenceRef.current;
        setStoredState(nextState);
      }
    },
    [incarnation, isCurrentScope, scopeKey, scopePersistenceTarget],
  );
  const captureComposerContentLifecycleCommit = useCallback(() => {
    const target = scopePersistenceTarget;
    let active = true;
    return (content: Pick<V4ComposerDraft, "text" | "editorStateJson" | "mention">) => {
      if (!active) return;
      active = false;
      const draft = {
        ...target.baseDraft,
        editorStateJson: undefined,
        mention: undefined,
        ...content,
      };
      target.baseDraft = draft;
      bumpScopeContentRevision(target);
      target.persist(draft);
      const pending = stagedContentRef.current;
      if (pending?.scopeKey === target.scopeKey) stagedContentRef.current = null;
    };
  }, [bumpScopeContentRevision, scopePersistenceTarget]);
  const captureComposerSubmissionDraftTransaction = useCallback(
    (content: ComposerDraftContent): ComposerSubmissionDraftTransaction => {
      const target = scopePersistenceTarget;
      const submittedContent = {
        text: content.text,
        editorStateJson: content.editorStateJson,
        mention: content.mention,
      };
      const capturedRevision = target.contentRevision.current;
      let state: "captured" | "claimed" | "restored" | "finalized" = "captured";
      let claimedRevision: number | null = null;
      let restoredRevision: number | null = null;
      const isCurrent = () =>
        mountedRef.current &&
        stateRef.current.incarnation === target.incarnation &&
        stateRef.current.draft.text === target.baseDraft.text;
      const clearPending = () => {
        const pending = stagedContentRef.current;
        if (pending?.scopeKey === target.scopeKey && pending.incarnation === target.incarnation) {
          stagedContentRef.current = null;
        }
      };
      return {
        matchesTarget: (candidateScopeToken) => candidateScopeToken === target.incarnation,
        claim: () => {
          if (
            state !== "captured" ||
            !isCurrent() ||
            target.contentRevision.current !== capturedRevision
          ) {
            return false;
          }
          const claimedDraft = {
            ...target.baseDraft,
            text: "",
            editorStateJson: undefined,
            mention: undefined,
          };
          target.baseDraft = claimedDraft;
          bumpScopeContentRevision(target);
          claimedRevision = target.contentRevision.current;
          state = "claimed";
          target.persist(claimedDraft);
          // Root cause of the bug: Migration determination only depends on whether the pane has been switched to the official session. Rules arrive when the first release is in transit, and drafts will still be migrated:
          // The first message uses the source model, but it is the target model that is handed over to the new session; Recent is written back to the source model by the receipt, and the mark has been written.
          // This scope will no longer be migrated in this version. When the draft is submitted for sending, the migration source opened this time will be cleared, and no judgment or mark will be written thereafter.
          const nextState = { ...stateRef.current, draft: claimedDraft, migration: undefined };
          stateRef.current = nextState;
          setStoredState(nextState);
          clearPending();
          return true;
        },
        restore: () => {
          if (state !== "claimed" || claimedRevision === null) {
            return { current: isCurrent(), applied: state === "restored" };
          }
          const current = isCurrent();
          const restored = target.contentRevision.current === claimedRevision;
          if (restored) {
            const restoredDraft = {
              ...target.baseDraft,
              ...submittedContent,
            };
            target.baseDraft = restoredDraft;
            bumpScopeContentRevision(target);
            restoredRevision = target.contentRevision.current;
            target.persist(restoredDraft);
            if (current) {
              const nextState = { ...stateRef.current, draft: restoredDraft };
              stateRef.current = nextState;
              setStoredState(nextState);
            }
            state = "restored";
          }
          clearPending();
          return { current, applied: restored };
        },
        release: () => {
          state = "finalized";
        },
        finalize: () => {
          // ACK, projection and sending Promise can arrive successively; the transaction only holds the settlement status, and the side effects are only executed once.
          if (state === "finalized") return null;
          const current = isCurrent();
          const pending = stagedContentRef.current;
          if (pending?.scopeKey === target.scopeKey && pending.incarnation === target.incarnation) {
            target.baseDraft = {
              ...pending.baseDraft,
              editorStateJson: undefined,
              mention: undefined,
              ...pending.content,
            };
            bumpScopeContentRevision(target);
            target.persist(target.baseDraft);
            stagedContentRef.current = null;
            if (current) {
              const nextState = { ...stateRef.current, draft: target.baseDraft };
              stateRef.current = nextState;
              setStoredState(nextState);
            }
          }
          const expectedRevision =
            state === "claimed" ? claimedRevision : state === "restored" ? restoredRevision : null;
          const finalized =
            expectedRevision !== null && target.contentRevision.current === expectedRevision;
          if (finalized) {
            const finalizedDraft = {
              ...target.baseDraft,
              text: "",
              editorStateJson: undefined,
              mention: undefined,
            };
            target.baseDraft = finalizedDraft;
            bumpScopeContentRevision(target);
            target.persist(finalizedDraft);
            if (current) {
              const nextState = { ...stateRef.current, draft: finalizedDraft };
              stateRef.current = nextState;
              setStoredState(nextState);
            }
          }
          state = "finalized";
          clearPending();
          return { current, applied: finalized };
        },
      };
    },
    [bumpScopeContentRevision, scopePersistenceTarget],
  );
  const persistComposerContent = useCallback(
    (content: ComposerDraftContent) => {
      if (!isCurrentScope()) return;
      // Root cause of the bug: The configuration setState is automatically saved in 350ms, causing the entire page, logo and timeline to be refreshed together.
      // The body continues to be held by the editor and the existing staged buffer; configuration change/send transactions will still merge or resolve it.
      stageComposerContent(content);
      persistDraft(mergeStagedContent(stateRef.current.draft));
    },
    [isCurrentScope, stageComposerContent, persistDraft, mergeStagedContent],
  );
  const updateComposerContent = useCallback(
    (content: Pick<V4ComposerDraft, "text" | "editorStateJson" | "mention">) => {
      updateComposerDraft((current) => ({
        ...current,
        editorStateJson: undefined,
        mention: undefined,
        ...content,
      }));
    },
    [updateComposerDraft],
  );
  const replaceComposerDraft = useCallback(
    (replacement: Omit<V4ComposerDraft, "updatedAt">) => {
      updateComposerDraft(() => ({ ...replacement, updatedAt: Date.now() }));
    },
    [updateComposerDraft],
  );

  const promoteComposerDraft = useCallback(
    (createdSessionId: string) => {
      if (!isCurrentScope() || scopeId !== V4_DRAFT_SCOPE_ROOT) return false;
      const targetSessionId = createdSessionId.trim();
      if (!targetSessionId) return false;
      // The first Snapshot may be late: empty text is only transferred and configured in the memory, and if there is new text, the target is written first and then the source is deleted.
      const draftForPromotion = mergeStagedContent(stateRef.current.draft);
      const written = persistV4ComposerDraft(
        workspacePath,
        workspaceIdentity,
        targetSessionId,
        draftForPromotion,
      );
      if (!written) return false;
      const staged = stagedContentRef.current;
      if (staged?.scopeKey === scopeKey) stagedContentRef.current = null;
      const next = {
        ...stateRef.current,
        draft: draftForPromotion,
        promotedSessionId: targetSessionId,
      };
      stateRef.current = next;
      const promotedPersistence = createDraftPersistence(targetSessionId);
      scopePersistenceTarget.baseDraft = draftForPromotion;
      scopePersistenceTarget.persist = promotedPersistence;
      draftPersistenceRef.current = promotedPersistence;
      setStoredState(next);
      clearV4ComposerDraft(workspacePath, workspaceIdentity, V4_DRAFT_SCOPE_ROOT, rootScope);
      return true;
    },
    [
      scopeId,
      isCurrentScope,
      mergeStagedContent,
      scopeKey,
      scopePersistenceTarget,
      workspaceIdentity,
      workspacePath,
      rootScope,
    ],
  );

  // ── workspace directory hydration (see file header description)──
  // If the directory is ready (reload/broadcast/last hydration written), it will be skipped; otherwise, the minimum workspace presentation will be read.
  useEffect(() => {
    const isDraft = sessionId === null;
    const store = usePixCodeSessionStore.getState();
    const workspaceState = store.getWorkspaceState(workspacePath, workspaceIdentity);
    if (!agentStartupAllowed) {
      // V4 directory hydration used to RPC directly without a model, although the Host would not launch the CLI,
      // The renderer will still record normal wait states as hydration errors. Remain idle when readiness fails;
      // After the registry is ready, dependency changes will automatically re-enter this effect.
      store.setConfigOptionsStatus(workspacePath, "idle", workspaceIdentity);
      return;
    }
    const configOptions = workspaceState.configOptions ?? [];
    const hasModePresentation = configOptions.some(
      (option) => option.category === "mode" && option.type === "select",
    );
    const hasSlashCommandCatalog = workspaceState.slashCommands.length > 0;
    const shouldHydrateCatalog = shouldHydrateWorkspaceCatalog({
      configOptions,
      sessionId,
      slashCommands: workspaceState.slashCommands,
    });
    logger.debug("[v4-workspace-catalog] hydration check", {
      catalogScope: isDraft ? "draft" : "known-session",
      hasModePresentation,
      hasSlashCommandCatalog,
      flightInProgress: workspaceCatalogHydrationFlights.has(workspaceKey),
      configOptionsStatus: workspaceState.configOptionsStatus,
      workspaceKey,
    });
    const existingFlight = workspaceCatalogHydrationFlights.get(workspaceKey);
    if (existingFlight) {
      return;
    }
    if (!shouldHydrateCatalog) {
      return;
    }

    store.setConfigOptionsStatus(workspacePath, "loading", workspaceIdentity);
    const flight = prepareWorkspaceWithPixCodeSessionService({
      workspacePath,
      workspaceIdentity,
      provider: displayProvider,
      pixcodeSessionService,
    })
      .then((prepareResult) => {
        const baseOptions = prepareResult.configOptions ?? [];
        logger.debug("[v4-workspace-catalog] hydration done", {
          catalogScope: isDraft ? "draft" : "known-session",
          optionCount: baseOptions.length,
          slashCommandCount: prepareResult.slashCommands?.length ?? 0,
          modeCurrentValue: String(
            baseOptions.find((option) => option.category === "mode" && option.type === "select")
              ?.currentValue ?? "",
          ),
          workspaceKey,
        });
        const latest = usePixCodeSessionStore.getState();
        latest.setConfigOptions(workspacePath, baseOptions, workspaceIdentity);
        latest.setConfigOptionsStatus(workspacePath, "ready", workspaceIdentity);
        latest.setSlashCommands(
          workspacePath,
          prepareResult.slashCommands ?? [],
          workspaceIdentity,
        );
      })
      .catch((error) => {
        usePixCodeSessionStore
          .getState()
          .setConfigOptionsStatus(workspacePath, "error", workspaceIdentity);
        logger.warn(`[v4-workspace-catalog] Workspace catalog hydration failed: ${String(error)}`);
      })
      .finally(() => {
        workspaceCatalogHydrationFlights.delete(workspaceKey);
      });
    workspaceCatalogHydrationFlights.set(workspaceKey, flight);
  }, [
    agentStartupAllowed,
    displayProvider,
    sessionId,
    workspaceIdentity,
    workspaceKey,
    workspacePath,
    pixcodeSessionService,
  ]);

  const handleDraftSelectModel = useCallback(
    (modelProvider: string, model: string, reasoningLevel?: string) => {
      const modelId = modelProvider ? `${modelProvider}/${model}` : model;
      const parsedSelection = parseModelPickerValue(modelId);
      // Reason: When parsing has not returned after file adjustment, the menu still uses the reserved directory of the same Host; read-only ready view
      // The subsequent automatic model selection will be written as no gear intention, and "-" will be permanently displayed. The catalog is only for model selection and will not be released for submission.
      const catalog =
        modelSelectionView ??
        (modelSelectionRead.state.status === "loading" ? modelSelectionRead.state.catalog : null);
      const modelSelection = reasoningLevel
        ? { ...parsedSelection, options: { reasoningLevel } }
        : catalog
          ? (completeNewModelSelection(catalog, parsedSelection) ?? parsedSelection)
          : parsedSelection;
      logger.debug("[v4-draft-config] select model", {
        modelProvider,
        model,
        modelId,
        modelSelectionProviderId: modelSelection.providerId,
        modelSelectionModelId: modelSelection.modelId,
        workspacePath,
        workspaceIdentity: workspaceIdentity ?? null,
      });
      updateDraftConfig((current) => applyDraftModelSelection(current, modelSelection));
    },
    [
      modelSelectionView,
      modelSelectionRead.state,
      updateDraftConfig,
      workspaceIdentity,
      workspacePath,
    ],
  );

  const handleDraftSelectThought = useCallback(
    (thought: string) => {
      updateDraftConfig((current) => {
        const providerId = current.modelSelection?.providerId ?? current.provider?.trim();
        const modelId = current.modelSelection?.modelId ?? current.model?.trim();
        if (!providerId || !modelId) return { ...current, thought };
        const reasoningLevel = thought.trim();
        return {
          ...current,
          modelSelection: {
            providerId,
            modelId,
            ...(reasoningLevel
              ? {
                  options: {
                    ...current.modelSelection?.options,
                    reasoningLevel,
                  },
                }
              : {}),
          },
          thought,
        };
      });
    },
    [updateDraftConfig],
  );

  const handleDraftSwitchMode = useCallback(
    (mode: string) => {
      if (mode === "plan" || mode === "plan-off") {
        updateComposerDraft((current) => ({
          ...current,
          mode: current.mode === "plan" ? "build" : (current.mode ?? "build"),
          planEnabled: mode === "plan",
        }));
        return;
      }
      // The mode and model belong to the current scope; global preferences are no longer written to avoid reverse overwriting by other tasks.
      const parsed = submissionModeSchema.safeParse(mode);
      if (parsed.success)
        updateComposerDraft((current) => ({
          ...current,
          mode: parsed.data,
        }));
    },
    [updateComposerDraft],
  );

  const keepEditConfigOnExit = useCallback(
    (editScopeId: string) => {
      // Only the current edit scope is recognized; when the ACK is late, the scope has been left and the original draft returned cannot be overwritten.
      if (editScopeId === scopeId && isComposerEditScopeId(scopeId))
        keptEditScopeKeyRef.current = scopeKey;
    },
    [scopeId, scopeKey],
  );

  return {
    modelSelectionRead,
    draftConfig,
    draftConfigRef,
    resolveInitialDraftConfig,
    composerDraft: draft,
    composerDraftScopeToken: incarnation,
    stageComposerContent,
    captureComposerContentLifecycleCommit,
    captureComposerSubmissionDraftTransaction,
    persistComposerContent,
    updateComposerContent,
    replaceComposerDraft,
    promoteComposerDraft,
    captureAcceptedModelSelection,
    handleDraftSelectModel,
    handleDraftSelectThought,
    handleDraftSwitchMode,
    keepEditConfigOnExit,
    observeDraftPermissionGrant,
    modelMigrationNotice: visibleMigrationNotice?.notice ?? null,
    markModelMigrationNoticeShown,
    dismissModelMigrationNotice,
  };
}

/** The original draft is switched to the model and mode submitted in the editing state; the plan and text are still the original draft. */
function withKeptEditConfig(draft: V4ComposerDraft, edit: V4ComposerDraft | null): V4ComposerDraft {
  if (!edit) return draft;
  return {
    ...draft,
    ...(edit.modelSelection ? { modelSelection: edit.modelSelection } : {}),
    ...(edit.mode ? { mode: edit.mode } : {}),
  };
}

/** Draft config fragment of createSession payload (returns an empty object when there is no selection, does not carry the config key). */
export function buildDraftCreateConfigPayload(
  draftConfig: Partial<SessionConfigState>,
  appFollowupMode?: SessionConfigState["followupMode"] | null,
): { config?: Partial<SessionConfigState> } {
  const config: Partial<SessionConfigState> = { ...draftConfig };
  if (appFollowupMode) {
    config.followupMode = appFollowupMode;
  }
  return Object.keys(config).length > 0 ? { config } : {};
}
