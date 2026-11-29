import type { ReactNode } from "react";
import { ChartLineIcon, FileIcon, GaugeIcon, SquareKanbanIcon, TableIcon } from "lucide-react";
import type { WorkflowRunArtifactKind } from "@pixcode/shared/pixcode-protocol-v4";
import { FileDisplayIcon, resolveFileDisplayDescriptor } from "@/lib/fileDisplay.js";
import type {
  ArtifactPresetKind,
  PresetLabels,
} from "@/app-shell/workflow-artifacts/presets/index.js";

/**
 * User interface products are available in **several surfaces** (run side panel tiles, completion card tiles, `workflow-artifact` tab, notification row pill, hub)
 * Shared rendering rules.
 *
 * ⚠ Terminology: The artifact here is the output of the script published to the user through `artifact.*`, not the internal engine
 * Synonyms for "script top-level return value".
 *
 * There is only one reason for extracting it: **The same product must look the same everywhere**. Write the icon or kind word once,
 * Sooner or later, the chip in the notification bar and the tab it clicks will use two different icons to refer to the same thing.
 */

/** Four preset Kanban members. Content members (file/markdown) have bytes and versions, they don't. */
const PRESET_KINDS = new Set<WorkflowRunArtifactKind>(["chart", "table", "metrics", "board"]);

export function isArtifactPresetKind(kind: WorkflowRunArtifactKind): kind is ArtifactPresetKind {
  return PRESET_KINDS.has(kind);
}

/** The message id of the kind word. One word for each of the six members (File / Document / Chart / Table / Metric / Kanban Board). */
export function artifactKindMessageId(kind: WorkflowRunArtifactKind): string {
  return `chat.toolCall.workflow.run.artifacts.kind.${kind}`;
}

const MARKDOWN_ICON = resolveFileDisplayDescriptor("artifact.md").fileIconSrc;
const KIND_ICON: Record<Exclude<WorkflowRunArtifactKind, "markdown">, typeof FileIcon> = {
  file: FileIcon,
  chart: ChartLineIcon,
  table: TableIcon,
  metrics: GaugeIcon,
  board: SquareKanbanIcon,
};

/**
 * kind icon. `className` is given the size by the caller (card size-4, chip size-3.5, tab header size-4)——
 * The size is determined by the density of each surface, not the shape itself.
 */
export function ArtifactKindIcon({
  kind,
  className,
}: {
  kind: WorkflowRunArtifactKind;
  className?: string;
}): ReactNode {
  if (kind === "markdown") {
    return <FileDisplayIcon src={MARKDOWN_ICON} className={className} />;
  }
  const Icon = KIND_ICON[kind];
  return <Icon aria-hidden="true" className={className} />;
}

/**
 * How to display the number of bytes.
 *
 * Deliberately write another copy in this module instead of importing the function with the same name in `feedback/feedbackSubmissionJob.ts`:
 * That is the feedback upload job module. It is not cost-effective to drag the entire upload link into the dependency graph of app-shell for the five-element arithmetic.
 * And if the two drift, no one will be harmed (one tells how big the file is, and the other tells how many have been transmitted).
 */
export function formatArtifactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/**
 * Is the text of this contentType **human-readable text** - the door to the "copy" action.
 *
 * The reason why `application/json` is listed separately: It is classified under application/ according to IANA, but the script uses
 * `artifact.file("summary", "out/report.json")` What the user wants is to copy what is handed over.
 * There are two things with `textLanguageFor` used for text dispatch: the one determines which code viewer to use, and this one only determines
 * "Can you make a complete copy?"
 */
export function isTextArtifactContentType(contentType: string | undefined): boolean {
  if (contentType === undefined) return false;
  return contentType.startsWith("text/") || contentType === "application/json";
}

/** File type emblem: The extension of the original path in the workspace takes precedence (`out/book.pdf` → `PDF`), and the MIME subtype is returned if there is no path. */
export function artifactFileBadge(artifact: {
  sourcePath?: string;
  contentType?: string;
}): string | undefined {
  const extension = artifact.sourcePath?.match(/\.([a-z0-9]{1,5})$/iu)?.[1];
  if (extension !== undefined) return extension.toUpperCase();
  const subtype = artifact.contentType?.split("/")[1]?.split(";")[0]?.trim();
  if (subtype === undefined || subtype.length === 0) return undefined;
  const KNOWN: Record<string, string> = {
    "x-markdown": "MD",
    markdown: "MD",
    plain: "TXT",
    json: "JSON",
    csv: "CSV",
    html: "HTML",
    pdf: "PDF",
  };
  return KNOWN[subtype] ?? (subtype.length <= 5 ? subtype.toUpperCase() : undefined);
}

/**
 * Equal-width details in the pill/tile description line: File `PDF · 4.0 KB`, the document only has the size, the preset board is the number of items fed in
 * (Its "size" is the amount of data; it is absent when the number of items is not known). The side tiles are shared with the completion card - write one in each place, one in the morning and one in the morning.
 * The word "Hui" was mentioned but not mentioned in another place. Returning null means the caller does not draw the detail slot.
 */
export function ArtifactDetail({
  artifact,
  labels,
}: {
  artifact: {
    kind: WorkflowRunArtifactKind;
    bytes?: number;
    itemCount?: number;
    sourcePath?: string;
    contentType?: string;
  };
  labels: PresetLabels;
}): ReactNode {
  if (isArtifactPresetKind(artifact.kind)) {
    return artifact.itemCount === undefined ? null : (
      <span data-testid="workflow-run-artifact-items">{labels.itemsCount(artifact.itemCount)}</span>
    );
  }
  if (artifact.bytes === undefined) return null;
  const badge = artifact.kind === "file" ? artifactFileBadge(artifact) : undefined;
  return (
    <>
      {badge === undefined ? null : (
        <>
          <span data-testid="workflow-run-artifact-badge">{badge}</span>
          <span aria-hidden>·</span>
        </>
      )}
      <span data-testid="workflow-run-artifact-bytes">{formatArtifactBytes(artifact.bytes)}</span>
    </>
  );
}

/**
 * **Plain text** writing of description row details (`PDF · 4.0 KB` / `4 items`): Mini tiles move the details into the tooltip,
 * The deliverable line puts it in the `kind · size` line. Same set of rules as `ArtifactDetail`, just without testid.
 */
export function artifactDetailText(
  artifact: {
    kind: WorkflowRunArtifactKind;
    bytes?: number;
    itemCount?: number;
    sourcePath?: string;
    contentType?: string;
  },
  labels: PresetLabels,
): string | undefined {
  if (isArtifactPresetKind(artifact.kind)) {
    return artifact.itemCount === undefined ? undefined : labels.itemsCount(artifact.itemCount);
  }
  if (artifact.bytes === undefined) return undefined;
  const badge = artifact.kind === "file" ? artifactFileBadge(artifact) : undefined;
  const size = formatArtifactBytes(artifact.bytes);
  return badge === undefined ? size : `${badge} · ${size}`;
}

/**
 * Deliverable: The item with the `primary` flag; the list without the flag
 * When there is only one, that one is the deliverable - the one-piece rule is only true on the UI, the protocol and engine never infer flags. Other situations
 * No deliverables: The primary that failed to be released cannot be replaced by other products. If there are more than two items without flags, this is how it is done today.
 */
export function resolvePrimaryArtifact<T extends { primary?: true }>(
  artifacts: readonly T[],
): T | undefined {
  const flagged = artifacts.find((artifact) => artifact.primary === true);
  if (flagged !== undefined) return flagged;
  return artifacts.length === 1 ? artifacts[0] : undefined;
}

/**
 * Deliverables take the lead, and the rest remain in the original order. The three projections of the CLI (journal → port, notification list, GetWorkflowRun) have
 * Sorted like this; here is the only sorting point of the **live projection path** (`workflowRuns[].artifacts` upsert in release order).
 */
export function orderArtifactsPrimaryFirst<T extends { primary?: true }>(
  artifacts: readonly T[],
): T[] {
  const index = artifacts.findIndex((artifact) => artifact.primary === true);
  if (index <= 0) return [...artifacts];
  return [artifacts[index]!, ...artifacts.slice(0, index), ...artifacts.slice(index + 1)];
}

/** Card title: The title written by the author takes precedence, and the id is returned if absent (the default title of the facade is originally the id). */
export function artifactDisplayTitle(artifact: { id: string; title?: string }): string {
  return artifact.title?.trim() || artifact.id;
}

/** Title truncation length on chip. */
const ARTIFACT_CHIP_TITLE_MAX_LENGTH = 24;

/** A maximum of a few chips can be placed in the notification line/hub line at a time, and the rest are folded into "+N". */
export const ARTIFACT_CHIP_MAX_VISIBLE = 3;

export function truncateArtifactChipTitle(title: string): string {
  return title.length > ARTIFACT_CHIP_TITLE_MAX_LENGTH
    ? `${title.slice(0, ARTIFACT_CHIP_TITLE_MAX_LENGTH)}…`
    : title;
}

/**
 * Three translations fed to four preset renderers. The renderer does not check i18n itself (it needs to be reusable by the side panel / tab / hub),
 * So each surface creates a copy in its own intl context.
 */
export function buildPresetLabels(
  formatMessage: (descriptor: { id: string }, values?: Record<string, string>) => string,
): PresetLabels {
  return {
    otherColumn: formatMessage({
      id: "chat.toolCall.workflow.run.artifacts.preset.otherColumn",
    }),
    empty: formatMessage({ id: "chat.toolCall.workflow.run.artifacts.preset.empty" }),
    itemsCount: (count: number) =>
      formatMessage(
        { id: "chat.toolCall.workflow.run.artifacts.preset.items" },
        { count: String(count) },
      ),
  };
}

/**
 * Whether the product can be located on the **local file system** ("show in workspace" vs. html's "open in browser" door).
 *
 * Criteria have the same origin as `shouldOpenAssistantHtmlInBrowser`: remote workspace (SSH/WSL/Docker)
 * The path does not exist on the local machine, and there is no file tree to jump to in the mobile phone remote control. If `sourcePath` is absent, there is no path -
 * Markdown products and preset billboards are inherently sourceless.
 */
export function canRevealArtifactInWorkspace(params: {
  sourcePath?: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}): boolean {
  return (
    Boolean(params.sourcePath?.trim()) &&
    !params.workspaceIdentity?.trim() &&
    !params.remoteSessionId
  );
}

/**
 * "Open as file" file name of the copy. `markdown` is always `<id>.md` (id has been limited to `[A-Za-z0-9_.-]`);
 * `file` takes the `sourcePath` base name of **this version** - the extension determines which App the system uses to open, and the same id
 * Different versions can come from different paths. Return the ID if the source cannot be obtained.
 */
export function artifactOpenAsFileName(
  artifact: {
    id: string;
    kind: WorkflowRunArtifactKind;
    version: number;
    sourcePath?: string;
    versions?: readonly { version: number; sourcePath?: string }[];
  },
  version: number,
): string {
  if (artifact.kind === "markdown") return `${artifact.id}.md`;
  const sourcePath =
    artifact.versions?.find((entry) => entry.version === version)?.sourcePath ??
    (version === artifact.version ? artifact.sourcePath : undefined);
  const leaf = sourcePath?.split(/[\\/]/u).at(-1)?.trim();
  return leaf ? leaf : artifact.id;
}
