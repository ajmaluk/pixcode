import type { CSSProperties, ReactNode } from "react";
import { ArrowUpRightIcon } from "lucide-react";
import {
  ArtifactKindIcon,
  artifactDisplayTitle,
  artifactKindMessageId,
} from "@/app-shell/workflow-artifacts/artifactPresentation.js";
import { cn } from "@/components/lib/utils.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { ArtifactPillData } from "./WorkflowArtifactPill.js";

/**
 * Product tile: a product = preview area + description line.
 * The description line is the syntax of the product pill (square kind tile, title, monowidth details, version tail groove, hover ↗ replacement); the preview area is
 * An abbreviation of the product itself - a zoomed rendering at the beginning of the document, the first few rows of the CSV, the board itself - is passed in by the caller by kind,
 * If you can't hand it in (PDF/binary/bytes are not available), just draw a quiet glyph on the paper.
 *
 * Pills are what the product looks like in a row, tiles are what it looks like when it has space. There is only one place left to draw it today: when the run side panel **has no deliverables**
 * Gallery (130–180px in one column, legible). When there are deliverables, other products go to the index line (`WorkflowArtifactIndex`) - preview
 * Either you can read it clearly or you can't draw it; the previous "mini tiles" (small boxes with six columns) were removed because they were unclear.
 *
 * ⚠ Terminology: artifact = the output of a script published to users via `artifact.*`.
 *
 * The whole tile is always a `<button>`: it is a **disabled** button when the host does not give a callback ("what was delivered" is a fact, "can it be
 * "Open" is the ability), which is the same door as pills.
 *
 * The preview box used to be a child node of the button, and the markdown thumbnail might have its own controls (the table's
 * "Copy Markdown", file link), so `<button>` is embedded in `<button>` - React reports a DOM nesting error. Preview now
 * The box is the **sibling** node of the button and is marked `inert` (it is a thumbnail, cannot be interacted with, and cannot enter the accessibility tree). The button only contains a description line, using an
 * `::after` (`.wf-tile-hit`) covering the entire tile catches the click, hover and focus of the entire tile; when hovering, the frame is lifted by
 * `.wf-tile:has(.wf-tile-hit:hover)` driver.
 */
export interface WorkflowCompletionArtifact extends ArtifactPillData {
  contentType?: string;
  bytes?: number;
  sourcePath?: string;
  /** The number of items fed into the preset Kanban board; it is not available in the notification payload, it is only available after the live projection/journal has been added. */
  itemCount?: number;
  /** The spec of the preset kanban board (only the journal can be brought back); the preview area draws pictures according to it. */
  spec?: unknown;
  /** One or two sentences written by the author; only recite it after delivering the object (the tiles cannot be placed). */
  description?: string;
  /** run deliverables. */
  primary?: true;
}

/** Paper glyph when the content is not available: a small piece of paper + the extension emblem in the lower right corner. Honest, no decoration. */
export function ArtifactSheetGlyph({ badge }: { badge?: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center" data-testid="workflow-artifact-sheet">
      <div className="flex aspect-[3/4] w-[38%] max-w-[72px] flex-col gap-1.5 rounded-[4px] border border-border bg-card p-2.5 shadow-[0_1px_0_var(--color-workflow-rule)]">
        <i className="block h-[5px] w-[55%] rounded-sm bg-surface-hover" />
        <i className="block h-[3px] rounded-sm bg-surface-hover" />
        <i className="block h-[3px] rounded-sm bg-surface-hover" />
        <i className="block h-[3px] w-[70%] rounded-sm bg-surface-hover" />
      </div>
      {badge === undefined ? null : (
        <span
          className="absolute bottom-2 right-2 rounded-[4px] bg-surface-hover px-1.5 py-0.5 font-mono text-ui-xs text-foreground-subtle"
          data-testid="workflow-artifact-sheet-badge"
        >
          {badge}
        </span>
      )}
    </div>
  );
}

export function WorkflowArtifactTile({
  artifact,
  detail,
  enterDelayMs,
  onOpen,
  preview,
  testId = "workflow-artifact-tile",
  title: tooltip,
}: {
  artifact: WorkflowCompletionArtifact;
  /** The content of the preview area; the absence is the page glyph. */
  preview?: ReactNode;
  /** Equal-width ancillary information after the name and before the tail slot (`CSV · 6 KB` / `4 items`). */
  detail?: ReactNode;
  onOpen?: (artifactId: string) => void;
  enterDelayMs?: number;
  testId?: string;
  /** tooltip coverage (the side panel puts the source of the workspace in); when absent, it is "category word·title". */
  title?: string;
}) {
  const { intl } = usePixCodeIntl();
  const title = artifactDisplayTitle(artifact);
  const kindLabel = intl.formatMessage({ id: artifactKindMessageId(artifact.kind) });
  const openable = onOpen !== undefined;
  const version = artifact.version ?? 1;
  const showVersion = version >= 2;
  const style: CSSProperties | undefined =
    enterDelayMs === undefined || enterDelayMs <= 0
      ? undefined
      : { animationDelay: `${enterDelayMs}ms`, animationFillMode: "backwards" };

  return (
    <div className="wf-tile relative flex min-w-0 flex-col gap-1.5" data-variant="tile">
      {/* Preview box: The bottom fade-out is determined by the preview content (document thumbnails should have a "still" hint, billboards and pictures should not). */}
      <div
        aria-hidden
        className="wf-tile-frame wf-arrive relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-border bg-panel"
        data-testid="workflow-artifact-tile-frame"
        inert
        style={style}
      >
        {preview ?? <ArtifactSheetGlyph />}
      </div>
      <button
        aria-label={
          openable
            ? `${intl.formatMessage({ id: "chat.toolCall.workflow.run.artifacts.open" })}: ${title}`
            : undefined
        }
        className={cn(
          "wf-tile-hit wf-arrive flex min-w-0 items-center gap-1.5 rounded-lg bg-transparent p-0 px-0.5 text-left text-ui-sm outline-none",
          openable ? "wf-tile-open cursor-pointer" : "cursor-default",
        )}
        data-artifact-id={artifact.id}
        data-artifact-kind={artifact.kind}
        data-artifact-open={openable ? "true" : undefined}
        data-artifact-version={String(version)}
        data-testid={testId}
        data-variant="tile"
        disabled={!openable}
        onClick={openable ? () => onOpen(artifact.id) : undefined}
        style={style}
        title={tooltip ?? `${kindLabel} · ${title}`}
        type="button"
      >
        <ArtifactKindIcon className="size-4 shrink-0 text-foreground-subtle" kind={artifact.kind} />
        <span className="wf-pill-name min-w-0 flex-1 truncate text-foreground">{title}</span>
        {detail === undefined || detail === null ? null : (
          <span
            className="flex shrink-0 items-center gap-1 font-mono text-ui-xs tabular-nums text-foreground-subtlest"
            data-testid="workflow-artifact-tile-detail"
          >
            {detail}
          </span>
        )}
        {showVersion || openable ? (
          <span className="grid size-3 shrink-0 place-items-center [&>*]:col-start-1 [&>*]:row-start-1">
            {showVersion ? (
              // Rehang by version: When re-releasing with the same id, the tail slot will pop in once (the entry of wf-mark), and give way to ↗ when hovering.
              <span
                className="wf-mark font-mono text-ui-xs leading-none tabular-nums text-foreground-subtlest"
                data-testid="workflow-artifact-tile-version"
                key={version}
                title={intl.formatMessage(
                  { id: "chat.toolCall.workflow.run.artifacts.version" },
                  { version: String(version) },
                )}
              >
                {intl.formatMessage(
                  { id: "chat.toolCall.workflow.run.artifacts.versionTail" },
                  { version: String(version) },
                )}
              </span>
            ) : null}
            {openable ? (
              <span
                aria-hidden
                className="wf-pill-go flex items-center justify-center text-foreground-subtlest"
                data-testid="workflow-artifact-tile-open"
              >
                <ArrowUpRightIcon className="size-3" />
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
    </div>
  );
}
