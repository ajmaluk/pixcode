import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import {
  TID_WORKFLOW_DETAIL,
  TID_WORKFLOW_DETAIL_SCRIPT,
  TID_WORKFLOW_DETAIL_TAB,
  type PixCodeSavedWorkflowEntry,
  type PixCodeSavedWorkflowMeta,
  type PixCodeSavedWorkflowRun,
  type PixCodeWorkflowsGetResult,
} from "@pixcode/shared";
import type { IPixCodeAgentService, PixCodeAgentSavedWorkflowTarget } from "@pixcode/services";
import { CodeBlock } from "@/components/ai-elements/code-block.js";
import { Button } from "@/components/ui/button.js";
import { Spinner } from "@/components/ui/spinner.js";
import { toast } from "@/components/ui/toast.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsBreadcrumbReporter } from "@/settings/SettingsHeaderBreadcrumb.js";
import { SETTINGS_FRAME_CONTENT_CLASSNAME } from "@/settings/SettingsPageParts.js";
import { SettingsSegmentedTabs } from "@/settings/SettingsSegmentedTabs.js";
import {
  argsDeclarationToRows,
  rowsToArgsDeclaration,
  type SavedWorkflowArgRow,
  type SavedWorkflowArgRowError,
} from "@/settings/saved-workflows/savedWorkflowArgsForm.js";
import { SavedWorkflowArtifactChips } from "@/settings/saved-workflows/SavedWorkflowArtifactChips.js";
import { SavedWorkflowDetailHeader } from "@/settings/saved-workflows/SavedWorkflowDetailHeader.js";
import {
  SavedWorkflowMetaForm,
  type SavedWorkflowMetaDraft,
} from "@/settings/saved-workflows/SavedWorkflowMetaForm.js";
import {
  SavedWorkflowRunHistory,
  type SavedWorkflowRunProject,
} from "@/settings/saved-workflows/SavedWorkflowRunHistoryPanel.js";

type DetailTab = "definition" | "history";

type DetailLoad =
  | { status: "loading" }
  | { status: "ready"; detail: Extract<PixCodeWorkflowsGetResult, { ok: true }> }
  | { status: "failed"; reason: string };

type MetaDraft = SavedWorkflowMetaDraft;

function draftFromMeta(meta: PixCodeSavedWorkflowMeta): MetaDraft {
  return {
    description: meta.description,
    whenToUse: meta.whenToUse ?? "",
    rows: argsDeclarationToRows(meta.args),
  };
}

let rowKeySeq = 0;

interface SavedWorkflowDetailViewProps {
  /** The project file is transferred to the workspace target; the global file is transferred to `{ scope: "global" }` (get/updateMeta is directly passed through). */
  target: PixCodeAgentSavedWorkflowTarget;
  agentService: IPixCodeAgentService;
  name: string;
  /** Attribution tag next to the title: project name, global file is "Global". Breadcrumbs do not carry this level. */
  projectLabel: string;
  entry: PixCodeSavedWorkflowEntry | undefined;
  runs: readonly PixCodeSavedWorkflowRun[];
  now: number;
  busy: boolean;
  canOpenRun: boolean;
  onBack: () => void;
  onRun: () => void;
  onRevise: () => void;
  onCopyPath: () => void;
  /** Scope action: Project file "Promote to global" (AI summary) / Global file "Move to project..."; only appears when passed in. */
  onMove?: () => void;
  onDelete: () => void;
  onOpenRun: (run: PixCodeSavedWorkflowRun) => void;
  /** Product chip → `workflow-artifact` tab; if absent, chips are read-only. */
  onOpenArtifact?: (run: PixCodeSavedWorkflowRun, artifactId: string) => void;
  onMetaSaved: () => void;
  /** Pass in the project column to be rendered for each row in the run history (global workflow across project history). */
  resolveRunProject?: (run: PixCodeSavedWorkflowRun) => SavedWorkflowRunProject | null;
  /** The actual parameter window is held by the list layer (same state), and the details page is only responsible for hanging on the tree. */
  launchDialog: ReactNode;
}

/**
 * Workflow details page: Isomorphic to the scheduled task editing page——
 * Breadcrumbs, titles, top right actions, segment tags. "Definition" = metadata inline editing + read-only script; "Run History" = journal line.
 */
export function SavedWorkflowDetailView({
  target,
  agentService,
  name,
  projectLabel,
  entry,
  runs,
  now,
  busy,
  canOpenRun,
  onBack,
  onRun,
  onRevise,
  onCopyPath,
  onMove,
  onDelete,
  onOpenRun,
  onOpenArtifact,
  onMetaSaved,
  resolveRunProject,
  launchDialog,
}: SavedWorkflowDetailViewProps) {
  const { intl } = usePixCodeIntl();
  const [tab, setTab] = useState<DetailTab>("definition");
  const [loadState, setLoadState] = useState<DetailLoad>({ status: "loading" });
  const [draft, setDraft] = useState<MetaDraft | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, SavedWorkflowArgRowError>>({});
  const [descriptionError, setDescriptionError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadState({ status: "loading" });
    agentService
      .getSavedWorkflow({ ...target, name })
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoadState({ status: "failed", reason: result.reason });
          return;
        }
        setLoadState({ status: "ready", detail: result });
        setDraft(draftFromMeta(result.meta));
        setRowErrors({});
        setDescriptionError(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn("[SavedWorkflows] Failed to read workflow details", { name, error: message });
        setLoadState({ status: "failed", reason: message });
      });
    return () => {
      cancelled = true;
    };
  }, [agentService, name, reloadSeq, target]);

  const detail = loadState.status === "ready" ? loadState.detail : null;
  const baseline = useMemo(() => (detail ? draftFromMeta(detail.meta) : null), [detail]);
  const dirty = useMemo(() => {
    if (!draft || !baseline) return false;
    return JSON.stringify(draft) !== JSON.stringify(baseline);
  }, [baseline, draft]);

  const updateDraft = useCallback((patch: Partial<MetaDraft>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }, []);
  const updateRow = useCallback((key: string, patch: Partial<SavedWorkflowArgRow>) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
          }
        : current,
    );
    setRowErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);
  const addRow = useCallback(() => {
    rowKeySeq += 1;
    setDraft((current) =>
      current
        ? {
            ...current,
            rows: [
              ...current.rows,
              {
                key: `new:${rowKeySeq}`,
                name: "",
                type: "string",
                required: false,
                defaultText: "",
                description: "",
              },
            ],
          }
        : current,
    );
  }, []);
  const removeRow = useCallback((key: string) => {
    setDraft((current) =>
      current ? { ...current, rows: current.rows.filter((row) => row.key !== key) } : current,
    );
  }, []);
  const discard = useCallback(() => {
    if (baseline) setDraft(baseline);
    setRowErrors({});
    setDescriptionError(false);
  }, [baseline]);

  const save = useCallback(async () => {
    if (!draft) return;
    const description = draft.description.trim();
    const collected = rowsToArgsDeclaration(draft.rows);
    const descriptionMissing = description.length === 0;
    setDescriptionError(descriptionMissing);
    if (!collected.ok) setRowErrors(collected.errors);
    if (descriptionMissing || !collected.ok) return;
    const whenToUse = draft.whenToUse.trim();
    const meta: PixCodeSavedWorkflowMeta = {
      description,
      ...(whenToUse.length === 0 ? {} : { whenToUse }),
      ...(collected.args === undefined ? {} : { args: collected.args }),
    };
    setSaving(true);
    try {
      const result = await agentService.updateSavedWorkflowMeta({ ...target, name, meta });
      if (!result.ok) {
        toast(
          intl.formatMessage(
            { id: "workflows.hub.detail.meta.saveFailed" },
            { reason: intl.formatMessage({ id: `workflows.hub.reason.${result.reason}` }) },
          ),
        );
        return;
      }
      toast(intl.formatMessage({ id: "workflows.hub.detail.meta.saved" }));
      setReloadSeq((current) => current + 1);
      onMetaSaved();
    } catch (error) {
      toast(
        intl.formatMessage(
          { id: "workflows.hub.detail.meta.saveFailed" },
          { reason: error instanceof Error ? error.message : String(error) },
        ),
      );
    } finally {
      setSaving(false);
    }
  }, [agentService, draft, intl, name, onMetaSaved, target]);

  const copyScript = useCallback(() => {
    if (!detail) return;
    void navigator.clipboard?.writeText(detail.script).catch(() => undefined);
  }, [detail]);

  // "Latest product" bar: **Latest completed run**
  // product. Deliberately do not take the "most recent run" - a run that just failed often delivered nothing, using it will make this already existing
  // Deliverables disappear into thin air for a while. The runs are in reverse order of updatedAt (server time_updated desc), just take the first one.
  const latestArtifactRun = useMemo(
    () => runs.find((run) => run.status === "completed" && (run.artifacts?.length ?? 0) > 0),
    [runs],
  );

  const path = detail?.path ?? entry?.path ?? "";
  const description = detail?.meta.description ?? entry?.description ?? "";

  return (
    <div
      data-testid={TID_WORKFLOW_DETAIL}
      className={cn(SETTINGS_FRAME_CONTENT_CLASSNAME, "flex flex-col gap-6")}
    >
      <SettingsBreadcrumbReporter items={[{ label: name }]} onSectionSelect={onBack} />

      <SavedWorkflowDetailHeader
        name={name}
        projectLabel={projectLabel}
        description={description}
        entry={entry}
        busy={busy}
        onRun={onRun}
        onRevise={onRevise}
        onCopyPath={onCopyPath}
        onMove={onMove}
        onDelete={onDelete}
      />

      {/* ⚠ Terminology: The "product" here is the output delivered to the user by the script via `artifact.*`, not the top-level return value of the script. */}
      {latestArtifactRun?.artifacts === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2" data-testid="workflow-detail-artifacts">
          <span className="text-ui-sm text-foreground-subtle">
            {intl.formatMessage({ id: "workflows.hub.artifacts.latest" })}
          </span>
          <SavedWorkflowArtifactChips
            artifacts={latestArtifactRun.artifacts}
            size="md"
            {...(onOpenArtifact === undefined || !latestArtifactRun.parentSessionId
              ? {}
              : {
                  onOpenArtifact: (artifactId: string) =>
                    onOpenArtifact(latestArtifactRun, artifactId),
                })}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-testid={TID_WORKFLOW_DETAIL_TAB}>
          <SettingsSegmentedTabs
            value={tab}
            items={[
              {
                value: "definition",
                label: intl.formatMessage({ id: "workflows.hub.detail.tab.definition" }),
              },
              {
                value: "history",
                label:
                  `${intl.formatMessage({ id: "workflows.hub.detail.tab.history" })} ${runs.length > 0 ? runs.length : ""}`.trim(),
              },
            ]}
            onValueChange={setTab}
          />
        </div>
        {path ? (
          <div className="flex min-w-0 items-center gap-1 text-foreground-subtle">
            <span className="min-w-0 truncate font-mono text-ui-sm" title={path}>
              {path}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={intl.formatMessage({ id: "workflows.hub.detail.copyPath" })}
              onClick={onCopyPath}
            >
              <Copy className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>

      {tab === "history" ? (
        <SavedWorkflowRunHistory
          runs={runs}
          now={now}
          canOpenRun={canOpenRun}
          onOpenRun={onOpenRun}
          onOpenArtifact={onOpenArtifact}
          resolveRunProject={resolveRunProject}
        />
      ) : loadState.status === "loading" ? (
        <div className="flex h-40 items-center justify-center">
          <Spinner className="size-5" />
        </div>
      ) : loadState.status === "failed" ? (
        <p className="text-ui-base text-destructive">
          {loadState.reason === "not_found"
            ? intl.formatMessage({ id: "workflows.hub.detail.notFound" })
            : intl.formatMessage(
                { id: "workflows.hub.detail.loadError" },
                {
                  reason:
                    loadState.reason === "invalid_name" ||
                    loadState.reason === "parse_error" ||
                    loadState.reason === "read_error"
                      ? intl.formatMessage({ id: `workflows.hub.reason.${loadState.reason}` })
                      : loadState.reason,
                },
              )}
        </p>
      ) : detail && draft ? (
        <>
          <SavedWorkflowMetaForm
            draft={draft}
            rowErrors={rowErrors}
            descriptionError={descriptionError}
            dirty={dirty}
            saving={saving}
            onDescriptionChange={(value) => {
              setDescriptionError(false);
              updateDraft({ description: value });
            }}
            onWhenToUseChange={(value) => updateDraft({ whenToUse: value })}
            onRowChange={updateRow}
            onRowAdd={addRow}
            onRowRemove={removeRow}
            onDiscard={discard}
            onSave={() => void save()}
          />

          <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-ui-base font-medium leading-5 text-foreground-subtle">
                {intl.formatMessage({ id: "workflows.hub.detail.script" })}
              </h2>
              <p className="text-ui-sm text-foreground-subtle">
                {intl.formatMessage({ id: "workflows.hub.detail.script.note" })}
              </p>
            </div>
            <div
              data-testid={TID_WORKFLOW_DETAIL_SCRIPT}
              className="overflow-hidden rounded-lg border border-border bg-surface"
            >
              <div className="flex h-8 items-center justify-between border-b border-border px-3">
                <span className="font-mono text-ui-sm text-foreground-subtle">
                  {`${name}.dwf.ts · TypeScript`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage({ id: "workflows.hub.detail.script.copy" })}
                  onClick={copyScript}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
              <div className="max-h-[480px] overflow-auto">
                <CodeBlock code={detail.script} language="typescript" />
              </div>
            </div>
          </section>
        </>
      ) : null}
      {launchDialog}
    </div>
  );
}
