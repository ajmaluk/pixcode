import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";
import type { ISettingService } from "@pixcode/services";
import { USER_INSTRUCTIONS_MAX_BYTES } from "@pixcode/shared";
import {
  TID_SETTINGS_PERSONALIZATION_CANCEL,
  TID_SETTINGS_PERSONALIZATION_EDITOR,
  TID_SETTINGS_PERSONALIZATION_SAVE,
  TID_SETTINGS_PERSONALIZATION_SIZE_HINT,
} from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { toast } from "@/components/ui/toast.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { SettingsFormActions } from "@/settings/SettingsFormActions.js";
import { SettingsFormTextarea } from "@/settings/SettingsFormTextarea.js";
import { logger } from "@/logger.js";

type PersonalizationSettingService = Pick<
  ISettingService,
  "getUserInstructions" | "saveUserInstructions"
>;

function countUtf8Bytes(content: string): number {
  return new TextEncoder().encode(content).length;
}

function formatKb(bytes: number): string {
  return `${Math.ceil(bytes / 1024)} KB`;
}

/**
 * The personalized form status is closed in the module-level store outside the component (Review CR: The component is uninstalled when switching partitions during saving,
 * The draft in the state does not have a surviving owner, and it cannot be retried or copied after the write fails).
 * - Uninstall without deactivation: Re-enter the partition to restore the draft and failed status, fulfilling the promise of "saved failed drafts are still in the editor";
 * - Double-layer failure boundary: generation binding service instance (Host connection) identity, instance change (Web remote control
 *   When switching desktops/reconnecting), the entire system is reset, and the in-transit callback of the old connection becomes invalid to avoid bringing the draft of desktop A to
 *   B Desktop (file path not cross-machine identity); loadRequestId marks each read, late for old reads
 *   (Returned after a new read has started or a save has occurred) New drafts and baselines must not be overwritten - service connection versions and
 *   Read request versions are on different timing boundaries.
 */
interface PersonalizationDraftState {
  generation: number;
  loadRequestId: number;
  boundService: object | null;
  readState: "loading" | "ready" | "error";
  baseline: string;
  draft: string;
  saving: boolean;
  filePath: string | null;
  beginLoad: (service: object) => { generation: number; requestId: number };
  markLoadSuccess: (
    result: { content: string; filePath: string },
    generation: number,
    requestId: number,
  ) => void;
  markLoadError: (generation: number, requestId: number) => void;
  setDraft: (content: string) => void;
  beginSave: (generation: number) => void;
  endSaveSuccess: (content: string, generation: number) => void;
  endSaveFailure: (generation: number) => void;
}

const usePersonalizationDraftStore = create<PersonalizationDraftState>((set, get) => ({
  generation: 0,
  loadRequestId: 0,
  boundService: null,
  readState: "loading",
  baseline: "",
  draft: "",
  saving: false,
  filePath: null,
  beginLoad: (service) => {
    set((state) => ({
      ...(state.boundService === service
        ? state
        : {
            generation: state.generation + 1,
            boundService: service,
            readState: "loading" as const,
            baseline: "",
            draft: "",
            saving: false,
            filePath: null,
          }),
      loadRequestId: state.loadRequestId + 1,
    }));
    return { generation: get().generation, requestId: get().loadRequestId };
  },
  markLoadSuccess: (result, generation, requestId) =>
    set((state) => {
      if (state.generation !== generation || state.loadRequestId !== requestId) return state;
      // Continue using the draft when the file has not been externally modified (still equal to the baseline) and the draft needs to be saved for modification;
      // Files take precedence when they have been changed (written by external/other devices).
      const resumeDraft = state.draft !== state.baseline && result.content === state.baseline;
      return {
        readState: "ready",
        filePath: result.filePath,
        baseline: result.content,
        draft: resumeDraft ? state.draft : result.content,
        saving: state.saving,
      };
    }),
  markLoadError: (generation, requestId) =>
    set((state) =>
      state.generation !== generation || state.loadRequestId !== requestId
        ? state
        : { readState: "error", saving: false },
    ),
  setDraft: (content) => set({ draft: content }),
  // Saving also invalidates in-flight reads: the read response may be returned later than the save, and its content is an old snapshot.
  // Applying this will overwrite the new saved baselines and drafts with the old content.
  beginSave: (generation) =>
    set((state) =>
      state.generation !== generation
        ? state
        : { saving: true, loadRequestId: state.loadRequestId + 1 },
    ),
  endSaveSuccess: (content, generation) =>
    set((state) =>
      state.generation !== generation ? state : { saving: false, baseline: content },
    ),
  endSaveFailure: (generation) =>
    set((state) => (state.generation !== generation ? state : { saving: false })),
}));

/**
 * Personalized (user-defined instructions) editing page, single-layer direct access: title (frame rendering) → description → editor directly laid on the page.
 * The only source of truth is `~/.pixcode/AGENTS.md` (CLI user-level default directive, injected into all sessions).
 * Only the desktop local portal renders the editor (Web remote control gives guidance to the local end and does not initiate any reading or writing).
 * Explicit "Save/Cancel": Save only dirty state and not over limit, cancel, discard modifications and restore baseline; Ctrl/Cmd+S is equivalent to save.
 * The form status is stored in the module-level store. If the partition is removed during saving, the failed draft can still be restored and retried.
 * Editing is disabled until the read is successful (failure will be given to the retry entry); when the content exceeds the Agent's read limit (100KB), saving is blocked and prompts.
 * spec see docs/ui/settings-personalization.md.
 */
export function PersonalizationSection({
  settingService,
  isDesktop = false,
}: {
  settingService: PersonalizationSettingService;
  /**Only the desktop local entry can be edited: the base services of mobile phone remote control may belong to the remote Source
   *(remoteWorkspaceServiceCollection registers the settingService of the remote Source into the
   * The service collection of the workspace, the file path is not a cross-machine identity), the editor will write the wrong machine. */
  isDesktop?: boolean;
}) {
  // Web remote control does not initiate any personalized reading and writing, and only provides guidance to the local desktop (same as WorkspaceFileSearchSection
  // No workspace layering precedent: early return, no service resolution hook chain).
  if (!isDesktop) {
    return <LocalOnlyPersonalizationHint />;
  }
  return <DesktopPersonalizationEditor settingService={settingService} />;
}

function LocalOnlyPersonalizationHint() {
  const { intl } = usePixCodeIntl();
  return (
    <p className="text-ui-base leading-6 text-foreground-subtle">
      {intl.formatMessage({ id: "settings.personalization.localOnly" })}
    </p>
  );
}

function DesktopPersonalizationEditor({
  settingService,
}: {
  settingService: PersonalizationSettingService;
}) {
  const { intl } = usePixCodeIntl();
  const readState = usePersonalizationDraftStore((state) => state.readState);
  const baseline = usePersonalizationDraftStore((state) => state.baseline);
  const draft = usePersonalizationDraftStore((state) => state.draft);
  const saving = usePersonalizationDraftStore((state) => state.saving);
  const beginLoad = usePersonalizationDraftStore((state) => state.beginLoad);
  const markLoadSuccess = usePersonalizationDraftStore((state) => state.markLoadSuccess);
  const markLoadError = usePersonalizationDraftStore((state) => state.markLoadError);
  const setDraft = usePersonalizationDraftStore((state) => state.setDraft);
  const beginSave = usePersonalizationDraftStore((state) => state.beginSave);
  const endSaveSuccess = usePersonalizationDraftStore((state) => state.endSaveSuccess);
  const endSaveFailure = usePersonalizationDraftStore((state) => state.endSaveFailure);

  const load = useCallback(async () => {
    const { generation, requestId } = beginLoad(settingService);
    try {
      const result = await settingService.getUserInstructions();
      markLoadSuccess(result, generation, requestId);
    } catch (error) {
      // Read failure cannot be when empty file: baseline is missing to disable editing and provide retries, otherwise user input cannot be safely saved.
      logger.warn("[PersonalizationSection] Failed to read personalization instructions", {
        error: error instanceof Error ? error.message : String(error),
      });
      markLoadError(generation, requestId);
    }
  }, [beginLoad, markLoadError, markLoadSuccess, settingService]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = useCallback(async () => {
    const generation = usePersonalizationDraftStore.getState().generation;
    beginSave(generation);
    try {
      await settingService.saveUserInstructions(draft);
      endSaveSuccess(draft, generation);
      toast(intl.formatMessage({ id: "settings.personalization.saved" }));
    } catch (error) {
      // The draft remains in the module-level store when it fails: even if the partition is removed during saving (the component has been uninstalled), re-entry can still be tried again.
      endSaveFailure(generation);
      logger.warn("[PersonalizationSection] Failed to save personalization instructions", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast(intl.formatMessage({ id: "settings.personalization.saveFailed" }));
    }
  }, [beginSave, draft, endSaveFailure, endSaveSuccess, intl, settingService]);

  const draftBytes = useMemo(() => countUtf8Bytes(draft), [draft]);
  const overLimit = draftBytes > USER_INSTRUCTIONS_MAX_BYTES;
  const dirty = readState === "ready" && draft !== baseline;
  const canSave = dirty && !overLimit && !saving;

  return (
    // The editor is laid directly on the page background (same as the reference interface); the instructions are in natural language and do not use fixed-width fonts.
    <div className="space-y-4">
      <p className="text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "settings.personalization.description" })}
      </p>
      {readState === "error" ? (
        <div className="space-y-2">
          <p className="text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "settings.personalization.loadFailed" })}
          </p>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {intl.formatMessage({ id: "common.retry" })}
          </Button>
        </div>
      ) : null}
      {/* The border-input of basic Textarea is white in light theme (not visible on white background), use
          border-input-border of SettingsFormTextarea: clear gray border lines across all themes.
          Disable until read is successful: dirty status cannot be determined without a baseline, and save gating should not be allowed. */}
      <SettingsFormTextarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          // Ctrl/Cmd+S is equivalent to the Save button (also preventing the browser's "Save Page" dialog); the gate is the same as the button.
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            if (canSave) {
              void handleSave();
            }
          }
        }}
        spellCheck={false}
        disabled={readState !== "ready" || saving}
        className="min-h-64 w-full text-ui-base"
        placeholder={intl.formatMessage({ id: "settings.personalization.placeholder" })}
        aria-label={intl.formatMessage({ id: "settings.personalization.editorLabel" })}
        data-testid={TID_SETTINGS_PERSONALIZATION_EDITOR}
      />
      <div className="flex items-start justify-between gap-3">
        {overLimit ? (
          <p
            className="text-ui-base text-destructive"
            data-testid={TID_SETTINGS_PERSONALIZATION_SIZE_HINT}
          >
            {intl.formatMessage({ id: "settings.personalization.sizeOverLimit" })}
          </p>
        ) : (
          <span />
        )}
        <span
          className={`text-ui-sm ${overLimit ? "text-destructive" : "text-foreground-subtlest"}`}
        >
          {intl.formatMessage(
            { id: "settings.personalization.sizeCount" },
            {
              used: formatKb(draftBytes),
              limit: formatKb(USER_INSTRUCTIONS_MAX_BYTES),
            },
          )}
        </span>
      </div>
      <SettingsFormActions>
        <Button
          size="lg"
          disabled={!canSave}
          onClick={() => void handleSave()}
          data-testid={TID_SETTINGS_PERSONALIZATION_SAVE}
        >
          {intl.formatMessage({ id: "common.save" })}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={!dirty || saving}
          onClick={() => setDraft(baseline)}
          data-testid={TID_SETTINGS_PERSONALIZATION_CANCEL}
        >
          {intl.formatMessage({ id: "common.cancel" })}
        </Button>
        {dirty && !overLimit ? (
          <span className="self-center text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "settings.personalization.unsaved" })}
          </span>
        ) : null}
      </SettingsFormActions>
    </div>
  );
}
