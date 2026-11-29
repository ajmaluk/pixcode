import type { ComposerInitialConfig } from "@/store/pixcodeSessionStoreTypes.js";
import type { ModelSelection } from "@pixcode/shared/model-selection";
import type { ModelSelectionView } from "@pixcode/services";
import { readComposerRecent, resolveDraftInitialModelSelection } from "@/lib/composerRecent.js";
import {
  readV4ComposerDraft,
  V4_DRAFT_SCOPE_ROOT,
  type V4ComposerDraft,
  type ComposerScope,
  resolveComposerScope,
  readComposerWorkspaceScope,
} from "@/v4/composer/composerDraftStore.js";

/**
 * Ordinary new tasks share initialization with first-time sharing import; the original intention of Recent is retained and effectively selected by public View analysis.
 * recentModelSelection is only returned if the model is taken from Recent, for draft model migration to identify the source.
 */
export function initializeNewTaskDraft(
  draft: V4ComposerDraft,
  workspacePath: string,
  workspaceIdentity: string | undefined,
  view: ModelSelectionView,
  scope?: ComposerScope,
): { draft: V4ComposerDraft; recentModelSelection?: ModelSelection } {
  const recent = readComposerRecent(workspacePath, workspaceIdentity, undefined, scope);
  return {
    draft: {
      ...draft,
      mode: recent?.mode === "plan" ? "build" : (recent?.mode ?? "build"),
      planEnabled: false,
      modelSelection:
        recent?.modelSelection ??
        resolveDraftInitialModelSelection(view, null).selection ??
        undefined,
    },
    ...(recent?.modelSelection ? { recentModelSelection: recent.modelSelection } : {}),
  };
}

/** When imported for the first time, parameters are passed explicitly by the navigation action; reuse history or existing text drafts will not be overwritten. */
export function resolveImportedComposerConfig(
  result: {
    workspacePath: string;
    workspaceIdentity?: string;
    sessionId: string;
    reused: boolean;
  },
  clientNamespace = "desktop",
): ComposerInitialConfig | undefined {
  const { workspacePath, workspaceIdentity, sessionId, reused } = result;
  if (reused || readV4ComposerDraft(workspacePath, workspaceIdentity, sessionId)) return undefined;
  const scope =
    readComposerWorkspaceScope(workspacePath, workspaceIdentity, clientNamespace) ??
    resolveComposerScope(null, workspaceIdentity, clientNamespace);
  const root = readV4ComposerDraft(workspacePath, workspaceIdentity, V4_DRAFT_SCOPE_ROOT, scope);
  return root?.mode
    ? {
        mode: root.mode,
        planEnabled: root.planEnabled ?? false,
        modelSelection: root.modelSelection,
      }
    : {};
}
