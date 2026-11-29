/*
 * Derived from vercel/ai-elements (packages/elements/src/message.tsx).
 * Copyright 2023 Vercel, Inc. Licensed under Apache-2.0.
 * Modified by PixCode: local integration, formatting and adaptations.
 * See THIRD-PARTY-NOTICES.md in the repository root for license and provenance.
 */
"use client";

import { Button } from "../ui/button.js";
import { ButtonGroup, ButtonGroupText } from "../ui/button-group.js";
import { cn } from "../lib/utils.js";
import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { createMathPlugin } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import type { EditorInfo, FileStat, OpenInEditorOptions } from "@pixcode/shared";
import type { UIMessage } from "ai";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  FolderOpenIcon,
  PanelRightIcon,
} from "lucide-react";
import remarkCjkFriendlyGfmStrikethrough from "remark-cjk-friendly-gfm-strikethrough";
import type {
  ComponentProps,
  ErrorInfo,
  HTMLAttributes,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode,
} from "react";
import {
  Component,
  createContext,
  forwardRef,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BundledTheme } from "shiki";
import { defaultRehypePlugins, defaultRemarkPlugins, Streamdown } from "streamdown";
import type { Pluggable, PluggableList } from "unified";
import { CodeBlock, CodeBlockHeader } from "@/components/ai-elements/code-block.js";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu.js";
import { MarkdownBlockquote } from "@/components/ai-elements/markdown-blockquote.js";
import {
  MarkdownListItem,
  MarkdownOrderedList,
  MarkdownUnorderedList,
} from "@/components/ai-elements/markdown-list.js";
import {
  MarkdownTable,
  MarkdownTableBody,
  MarkdownTableCell,
  MarkdownTableHead,
  MarkdownTableHeader,
  MarkdownTableRow,
} from "@/components/ai-elements/markdown-table.js";
import {
  MarkdownImage,
  MarkdownImageParagraph,
  normalizeConsecutiveMarkdownImageBlocks,
  type MarkdownImageProps,
} from "@/components/ai-elements/markdown-image.js";
import { STREAMDOWN_CONTROLS } from "@/components/ai-elements/streamdown-controls.js";
import { resolveMessageLinkOpenTarget } from "@/embeddedBrowserHelpers.js";
import { buildFileLinkLineFocus, type CodeViewerSource } from "@/lib/codeViewer.js";
import { persistLastSelectedEditorId } from "@/lib/editorPreference.js";
import {
  FileDisplayIcon,
  FOLDER_FILE_ICON_SRC,
  resolveFileDisplayDescriptor,
} from "@/lib/fileDisplay.js";
import {
  normalizeWorkspaceRelativeFilePath,
  parseMarkdownFileLinkTarget,
  resolveMarkdownFileLink,
  type MarkdownFileLinkLineRange,
} from "@/lib/markdownFileLink.js";
import { stripBalancedAssistantPathQuotes } from "@/lib/assistantPathQuotes.js";
import { normalizeMarkdownCjkBareUrls } from "@/lib/markdownCjkBareUrl.js";
import { getPathLeaf } from "@/lib/path.js";
import { getWorkspaceFileRelativePath } from "@/workspace-file-tree/model.js";
import { resolveWorkspaceEditorSelection } from "@/lib/workspaceEditorSelection.js";
import {
  getFileManagerLabel,
  sortInstalledEditorsForFileTree,
} from "@/workspace-file-tree/helpers.js";
import type { CodePreviewSettings } from "@/lib/codePreviewSettings.js";
import { DEFAULT_CODE_PREVIEW_SETTINGS } from "@/lib/codePreviewSettings.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { useOptionalPlatform, usePlatform } from "@/hooks/usePlatform.js";
import { FileApplicationChoices, FileSaveAsMenuItem } from "@/file-menu/index.js";
import { useFileApplications } from "@/file-menu/index.js";
import { useWorkspaceServices } from "@/hooks/useWorkspaceServices.js";
import { useFileContextActions } from "@/hooks/useFileContextActions.js";
import { useWorkspaceOpenInEditorTarget } from "@/hooks/useWorkspaceOpenInEditorTarget.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import type { Theme } from "@/useTheme.js";
import { createPixCodeFileCitationRemarkPlugin } from "@/lib/pixcodeFileCitationRemarkPlugin.js";
import { windowsFileLinkEscapeRemarkPlugin } from "@/lib/windowsFileLinkEscapeRemarkPlugin.js";
import { projectPixCodeFileCitations } from "@/lib/pixcodeFileCitation.js";
import { rewriteMarkdownArtifactImageSources } from "@pixcode/shared";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full flex-col gap-2",
      from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
      className,
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageContent = ({ children, className, ...props }: MessageContentProps) => (
  <div
    className={cn(
      "is-user:dark flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-ui-base",
      "group-[.is-user]:ml-auto group-[.is-user]:rounded-lg group-[.is-user]:bg-secondary group-[.is-user]:px-4 group-[.is-user]:py-3 group-[.is-user]:text-foreground",
      "group-[.is-assistant]:text-foreground",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageActionsProps = ComponentProps<"div">;

export const MessageActions = ({ className, children, ...props }: MessageActionsProps) => (
  <div className={cn("flex items-center gap-1", className)} {...props}>
    {children}
  </div>
);

export type MessageActionProps = ComponentProps<typeof Button> & {
  tooltip?: string;
  label?: string;
};

export const MessageAction = ({
  tooltip,
  children,
  label,
  variant = "ghost",
  size = "icon-sm",
  ...props
}: MessageActionProps) => {
  const button = (
    <Button size={size} type="button" variant={variant} {...props}>
      {children}
      <span className="sr-only">{label || tooltip}</span>
    </Button>
  );

  if (tooltip) {
    return (
      <ControlHintTooltip title={tooltip} side="bottom">
        {button}
      </ControlHintTooltip>
    );
  }

  return button;
};

interface MessageBranchContextType {
  currentBranch: number;
  totalBranches: number;
  goToPrevious: () => void;
  goToNext: () => void;
  branches: ReactElement[];
  setBranches: (branches: ReactElement[]) => void;
}

const MessageBranchContext = createContext<MessageBranchContextType | null>(null);

const useMessageBranch = () => {
  const context = useContext(MessageBranchContext);

  if (!context) {
    throw new Error("MessageBranch components must be used within MessageBranch");
  }

  return context;
};

export type MessageBranchProps = HTMLAttributes<HTMLDivElement> & {
  defaultBranch?: number;
  onBranchChange?: (branchIndex: number) => void;
};

export const MessageBranch = ({
  defaultBranch = 0,
  onBranchChange,
  className,
  ...props
}: MessageBranchProps) => {
  const [currentBranch, setCurrentBranch] = useState(defaultBranch);
  const [branches, setBranches] = useState<ReactElement[]>([]);

  const handleBranchChange = useCallback(
    (newBranch: number) => {
      setCurrentBranch(newBranch);
      onBranchChange?.(newBranch);
    },
    [onBranchChange],
  );

  const goToPrevious = useCallback(() => {
    const newBranch = currentBranch > 0 ? currentBranch - 1 : branches.length - 1;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const goToNext = useCallback(() => {
    const newBranch = currentBranch < branches.length - 1 ? currentBranch + 1 : 0;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const contextValue = useMemo<MessageBranchContextType>(
    () => ({
      branches,
      currentBranch,
      goToNext,
      goToPrevious,
      setBranches,
      totalBranches: branches.length,
    }),
    [branches, currentBranch, goToNext, goToPrevious],
  );

  return (
    <MessageBranchContext.Provider value={contextValue}>
      <div className={cn("grid w-full gap-2 [&>div]:pb-0", className)} {...props} />
    </MessageBranchContext.Provider>
  );
};

export type MessageBranchContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageBranchContent = ({ children, ...props }: MessageBranchContentProps) => {
  const { currentBranch, setBranches, branches } = useMessageBranch();
  const childrenArray = useMemo(
    () => (Array.isArray(children) ? children : [children]),
    [children],
  );

  // Use useEffect to update branches when they change
  useEffect(() => {
    if (branches.length !== childrenArray.length) {
      setBranches(childrenArray);
    }
  }, [childrenArray, branches, setBranches]);

  return childrenArray.map((branch, index) => (
    <div
      className={cn(
        "grid gap-2 overflow-hidden [&>div]:pb-0",
        index === currentBranch ? "block" : "hidden",
      )}
      key={branch.key}
      {...props}
    >
      {branch}
    </div>
  ));
};

export type MessageBranchSelectorProps = ComponentProps<typeof ButtonGroup>;

export const MessageBranchSelector = ({ className, ...props }: MessageBranchSelectorProps) => {
  const { totalBranches } = useMessageBranch();

  // Don't render if there's only one branch
  if (totalBranches <= 1) {
    return null;
  }

  return (
    <ButtonGroup
      className={cn(
        "[&>*:not(:first-child)]:rounded-l-md [&>*:not(:last-child)]:rounded-r-md",
        className,
      )}
      orientation="horizontal"
      {...props}
    />
  );
};

export type MessageBranchPreviousProps = ComponentProps<typeof Button>;

export const MessageBranchPrevious = ({ children, ...props }: MessageBranchPreviousProps) => {
  const { goToPrevious, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Previous branch"
      disabled={totalBranches <= 1}
      onClick={goToPrevious}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronLeftIcon size={14} />}
    </Button>
  );
};

export type MessageBranchNextProps = ComponentProps<typeof Button>;

export const MessageBranchNext = ({ children, ...props }: MessageBranchNextProps) => {
  const { goToNext, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Next branch"
      disabled={totalBranches <= 1}
      onClick={goToNext}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronRightIcon size={14} />}
    </Button>
  );
};

export type MessageBranchPageProps = HTMLAttributes<HTMLSpanElement>;

export const MessageBranchPage = ({ className, ...props }: MessageBranchPageProps) => {
  const { currentBranch, totalBranches } = useMessageBranch();

  return (
    <ButtonGroupText
      className={cn("border-none bg-transparent text-muted-foreground shadow-none", className)}
      {...props}
    >
      {currentBranch + 1} of {totalBranches}
    </ButtonGroupText>
  );
};

export type MessageResponseProps = {
  /** Formal answers in office mode have fixed line breaks and do not overwrite user-saved code preview settings. */
  forceCodeWrap?: boolean;
  className?: string;
  children?: ReactNode;
  dir?: "auto" | "ltr" | "rtl";
  streaming?: boolean;
  workspacePath?: string;
  workspaceHomePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  sessionId?: string;
  readAttachment?: (params: {
    sessionId: string;
    ref: string;
  }) => Promise<{ bytes: Uint8Array; mediaType: string } | { url: string; mediaType: string }>;
  /**
   * Apply theme (store coupling stripping): Determine the light/dark theme for code block highlighting.
   * It is passed in from the upper state by the caller; the default "system" follows the operating system to provide coverage for old call points to be deleted.
   */
  theme?: Theme;
  /**
   * Code preview settings (store coupling stripping): passed in by the caller, the reference must be kept stable.
   * Default DEFAULT_CODE_PREVIEW_SETTINGS.
   */
  codePreviewSettings?: CodePreviewSettings;
  onOpenCodeViewer?: (source: CodeViewerSource) => void;
  onOpenFileLink?: (target: MessageFileLinkTarget) => void;
  onOpenExternalUrl?: (url: string) => void;
  /** Assistant text only on: Project the full pixcode-file-citation as an existing file link. */
  renderPixCodeFileCitations?: boolean;
};

export interface MessageFileLinkTarget {
  path: string;
  label: string;
  /** Only used for directory display hints with explicit trailing slashes; must re-stat before opening third-party applications. */
  pathKind?: NonNullable<OpenInEditorOptions["pathKind"]>;
  relativePath?: string;
  workspacePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  /**
   * The line number segment in the link (`a.ts:42`, `a.ts#L30-L35`, `a.ts:30-35,40-42`); locate and highlight when opening the preview.
   * The parsing results are retained as they are, and verification and truncation are performed when opening the preview (docs/ui/preview-pane.md "File link with line number").
   */
  lineRanges?: readonly MarkdownFileLinkLineRange[];
}

// @streamdown/math does not parse `$...$` inline formulas by default, resulting in block-level `$$...$$` in customer messages
// can be rendered while `$c(\mathbf{r})$` will be displayed as-is; chat messages need to be compatible with common Markdown/LaTeX output.
const messageMathPlugin = createMathPlugin({ singleDollarTextMath: true });

function disableSingleTilde(plugin: Pluggable): Pluggable {
  if (!Array.isArray(plugin)) {
    return typeof plugin === "function" ? [plugin, { singleTilde: false }] : plugin;
  }

  const [attacher, existingOptions] = plugin;
  return [
    attacher,
    {
      ...(typeof existingOptions === "object" && existingOptions !== null ? existingOptions : {}),
      singleTilde: false,
    },
  ];
}

const messageCjkRemarkPluginsAfter = cjk.remarkPluginsAfter.map((plugin) => {
  const attacher = Array.isArray(plugin) ? plugin[0] : plugin;
  return attacher === remarkCjkFriendlyGfmStrikethrough ? disableSingleTilde(plugin) : plugin;
});
const messageCjkPlugin: typeof cjk = {
  ...cjk,
  remarkPlugins: [...cjk.remarkPluginsBefore, ...messageCjkRemarkPluginsAfter],
  remarkPluginsAfter: messageCjkRemarkPluginsAfter,
};
const streamdownPlugins = { cjk: messageCjkPlugin, code, math: messageMathPlugin, mermaid };
const messageLinkSafety = { enabled: false } as const;
// `decoration-dashed` will draw the original thin dot underline into a short line segment; here only the underline is changed
// When the opportunity arises, continue to use `dotted` to retain the original visual form.
const messageLinkClassName =
  "wrap-anywhere text-ui-base font-medium text-icon-blue no-underline decoration-dotted underline-offset-4 hover:underline";
// `items-center` makes inline-flex use the browser's synthesized baseline, fix the top offset and drift with the platform font.
// Instead, the text subitem provides the true baseline; the icon is only centered within the link's own line box, and desktop and mobile web share the same semantics.
const messageFileLinkClassName =
  "inline-flex max-w-full items-baseline gap-1 align-baseline text-icon-blue text-ui-base no-underline decoration-dotted underline-offset-4 hover:underline";
// Markdown previously inherited compact UI font sizes, and lacked independent reading levels for text, titles, links, and tables.
// Here, the font size level is explicitly defined and the title scales with the UI font size Token to ensure consistency when chat, preview and tool panel reuse MessageResponse.
const messageMarkdownHeadingClassNames = {
  h1: "mt-6 mb-4 text-ui-xl font-semibold",
  h2: "mt-6 mb-4 text-ui-lg font-semibold",
  h3: "mt-6 mb-4 text-ui-base font-semibold",
  h4: "mt-6 mb-4 text-ui-base font-semibold",
  h5: "mt-6 mb-4 text-ui-base font-medium",
  h6: "mt-6 mb-4 text-ui-base font-normal",
} as const;
const languageClassNamePattern = /(?:^|\s)language-([^\s]+)/;
const fileUrlProtocolPattern = /^file:\/\//i;
const windowsDriveAbsolutePathPattern = /^[a-zA-Z]:[\\/]/;
const knownExtensionlessFileNames = new Set([
  "dockerfile",
  "gemfile",
  "license",
  "makefile",
  "readme",
]);
const markdownFencePattern = /^(?: {0,3})(`{3,}|~{3,})/;
const likelyMathSyntaxPattern = /[\\{}^_=+\-*/<>|()[\]∇∂∫∑√∞≈≠≤≥±×÷πΠα-ωΑ-Ω]/u;
const texCommandPattern = /\\[A-Za-z]+/;
const simpleMathIdentifierPattern = /^(?:[A-Za-z]|[a-z][A-Za-z0-9]{1,2}|\d+(?:\.\d+)?)$/;
const compactCurrencyRangePrefixPattern = /^(?:\d[\d,]*(?:\.\d+)?|\.\d+)[+\-*/]$/;
const compactCurrencyAmountStartPattern = /^(?:\d|\.\d)/;

type MarkdownCodeProps = ComponentProps<"code"> & {
  node?: unknown;
  "data-block"?: unknown;
};
type MarkdownHeadingProps = ComponentProps<"h1"> & {
  node?: unknown;
};
type MarkdownStrongProps = ComponentProps<"strong"> & {
  node?: unknown;
};
type MessageStreamdownMode = "static" | "streaming";
type HastElementNode = {
  type?: string;
  tagName?: string;
  /** The content of the text node; word-by-word display requires re-cutting the text nodes by word. */
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastElementNode[];
};
type MessageResponseBoundaryScope = {
  markdownLength: number;
  mode: MessageStreamdownMode;
  renderStreaming: boolean;
};

interface MessageResponseMarkdownBoundaryProps {
  children: ReactNode;
  className?: string;
  fallbackText: string;
  resetKey: string;
  scope: MessageResponseBoundaryScope;
}

interface MessageResponseMarkdownBoundaryState {
  error: Error | null;
}

function hashMarkdownCacheKey(markdown: string): string {
  let hash = 2166136261;
  for (let index = 0; index < markdown.length; index += 1) {
    hash ^= markdown.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return `${markdown.length}:${hash >>> 0}`;
}

function normalizeMarkdownRenderError(error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error(typeof error === "string" ? error : "Unknown markdown render error");
}

function getMarkdownFence(line: string): { marker: string; length: number } | null {
  const match = markdownFencePattern.exec(line);

  if (!match) {
    return null;
  }

  const sequence = match[1] ?? "";
  return {
    marker: sequence[0] ?? "",
    length: sequence.length,
  };
}

function isEscapedMarkdownCharacter(text: string, index: number): boolean {
  let slashCount = 0;

  for (let cursor = index - 1; cursor >= 0 && text[cursor] === "\\"; cursor--) {
    slashCount++;
  }

  return slashCount % 2 === 1;
}

function isSingleDollarDelimiter(text: string, index: number): boolean {
  return (
    text[index] === "$" &&
    text[index - 1] !== "$" &&
    text[index + 1] !== "$" &&
    !isEscapedMarkdownCharacter(text, index)
  );
}

function findClosingSingleDollarDelimiter(text: string, startIndex: number): number {
  for (let index = startIndex; index < text.length; index++) {
    if (isSingleDollarDelimiter(text, index)) {
      return index;
    }
  }

  return -1;
}

function isLikelySingleDollarMath(content: string): boolean {
  if (!content || content !== content.trim() || /[\r\n]/.test(content)) {
    return false;
  }

  if (texCommandPattern.test(content) || likelyMathSyntaxPattern.test(content)) {
    return true;
  }

  if (!/\s/.test(content) && simpleMathIdentifierPattern.test(content)) {
    return true;
  }

  return false;
}

function isLikelyCompactCurrencyRangeText(
  text: string,
  closingIndex: number,
  content: string,
): boolean {
  if (!compactCurrencyRangePrefixPattern.test(content)) {
    return false;
  }

  return compactCurrencyAmountStartPattern.test(text.slice(closingIndex + 1));
}

function normalizeSingleDollarMathInText(text: string): string {
  if (!text.includes("$")) {
    return text;
  }

  let output = "";

  for (let index = 0; index < text.length; index++) {
    if (!isSingleDollarDelimiter(text, index)) {
      output += text[index];
      continue;
    }

    const closingIndex = findClosingSingleDollarDelimiter(text, index + 1);

    if (closingIndex === -1) {
      output += text[index];
      continue;
    }

    const content = text.slice(index + 1, closingIndex);

    if (isLikelyCompactCurrencyRangeText(text, closingIndex, content)) {
      // The second `$` in tight price ranges such as `$5-$10` can be mistaken for a formula closure.
      // Escape only the current `$`, leaving the entire paragraph to continue rendering as normal text and retaining the dollar sign.
      output += "\\$";
      continue;
    }

    if (isLikelySingleDollarMath(content)) {
      output += text.slice(index, closingIndex + 1);
      index = closingIndex;
      continue;
    }

    // After turning on singleDollarTextMath, `$5 ... $10` / `$HOME ... $PATH`
    // This type of plain text can be mistaken for formulas. Only escape the current `$`, allowing subsequent `$` to continue scanning as the original text.
    output += "\\$";
  }

  return output;
}

function normalizeSingleDollarMathOutsideInlineCode(line: string): string {
  let output = "";
  let cursor = 0;

  while (cursor < line.length) {
    const codeStart = line.indexOf("`", cursor);

    if (codeStart === -1) {
      output += normalizeSingleDollarMathInText(line.slice(cursor));
      break;
    }

    output += normalizeSingleDollarMathInText(line.slice(cursor, codeStart));

    let codeFenceEnd = codeStart + 1;
    while (line[codeFenceEnd] === "`") {
      codeFenceEnd++;
    }

    const codeMarker = line.slice(codeStart, codeFenceEnd);
    const codeEnd = line.indexOf(codeMarker, codeFenceEnd);

    if (codeEnd === -1) {
      output += normalizeSingleDollarMathInText(line.slice(codeStart));
      break;
    }

    output += line.slice(codeStart, codeEnd + codeMarker.length);
    cursor = codeEnd + codeMarker.length;
  }

  return output;
}

function normalizeMessageSingleDollarMath(markdown: string): string {
  if (!markdown.includes("$")) {
    return markdown;
  }

  let output = "";
  let cursor = 0;
  let activeFence: { marker: string; length: number } | null = null;

  while (cursor < markdown.length) {
    const newlineIndex = markdown.indexOf("\n", cursor);
    const lineEnd = newlineIndex === -1 ? markdown.length : newlineIndex;
    const line = markdown.slice(cursor, lineEnd);
    const newline = newlineIndex === -1 ? "" : "\n";
    const fence = getMarkdownFence(line);

    if (activeFence) {
      output += line + newline;

      if (fence && fence.marker === activeFence.marker && fence.length >= activeFence.length) {
        activeFence = null;
      }
    } else {
      output += normalizeSingleDollarMathOutsideInlineCode(line) + newline;

      if (fence) {
        activeFence = fence;
      }
    }

    cursor = lineEnd + newline.length;
  }

  return output;
}

export function resolveMessageStreamdownMode(renderStreaming: boolean): MessageStreamdownMode {
  // There is a user hit React #185 in the production package, and the stack falls in MessageResponse -> Streamdown.
  // In the past, long messages in the completion state would also go to streaming mode for block caching, and Streamdown internal block state
  // State will be synchronized repeatedly on some historical markdown. Now only the real streaming output goes into streaming,
  // The history/completion state content is fixed to be static to avoid participating in the update cycle again when remounting.
  return renderStreaming ? "streaming" : "static";
}

class MessageResponseMarkdownBoundary extends Component<
  MessageResponseMarkdownBoundaryProps,
  MessageResponseMarkdownBoundaryState
> {
  state: MessageResponseMarkdownBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): MessageResponseMarkdownBoundaryState {
    return { error: normalizeMarkdownRenderError(error) };
  }

  override componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    const normalizedError = normalizeMarkdownRenderError(error);
    logger.warn(
      "[MessageResponse] markdown rendering failed and has been downgraded to plain text",
      {
        errorName: normalizedError.name,
        errorMessage: normalizedError.message,
        componentStack: errorInfo.componentStack,
        markdownLength: this.props.scope.markdownLength,
        mode: this.props.scope.mode,
        renderStreaming: this.props.scope.renderStreaming,
      },
    );
  }

  override componentDidUpdate(previousProps: MessageResponseMarkdownBoundaryProps) {
    if (this.state.error && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  override render() {
    if (this.state.error) {
      return (
        <div className={this.props.className}>
          {/* When a single markdown rendering exception occurs, it is downgraded to plain text to prevent errors from bubbling up to the boundary of the session area.*/}
          {this.props.fallbackText}
        </div>
      );
    }

    return this.props.children;
  }
}

function formatMarkdownFileLinkTargetHref(href: string): string {
  const parsedTarget = parseMarkdownFileLinkTarget(href);
  // `C:` in the Windows drive letter will be treated as an unknown URI scheme by rehype-harden.
  // Directly replace it with `[blocked]` before the custom file link renderer is run. Temporary patch `/C:/...`
  // Let the security layer pass the normal path; resolveMarkdownFileLink will be restored symmetrically on the Windows Host.
  const path = windowsDriveAbsolutePathPattern.test(parsedTarget.path)
    ? `/${parsedTarget.path.replaceAll("\\", "/")}`
    : fileUrlProtocolPattern.test(href)
      ? parsedTarget.path
      : parsedTarget.path.startsWith("./") ||
          parsedTarget.path.startsWith("/") ||
          parsedTarget.path.startsWith("#") ||
          parsedTarget.path.startsWith("../") ||
          /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(parsedTarget.path)
        ? parsedTarget.path
        : `./${parsedTarget.path}`;
  if (parsedTarget.lineRanges.length === 0) {
    return path;
  }

  if (parsedTarget.columnNumber !== null) {
    return `${path}:${parsedTarget.lineNumber}:${parsedTarget.columnNumber}`;
  }

  // Intervals and multiple paragraphs are uniformly rewritten into colon writing (`#L30-L35` → `:30-35`); writing only the starting line will lose the ending line and the remaining paragraphs here.
  return `${path}:${formatMarkdownFileLinkLineRanges(parsedTarget.lineRanges)}`;
}

function formatMarkdownFileLinkLineRanges(lineRanges: readonly MarkdownFileLinkLineRange[]) {
  return lineRanges
    .map(({ startLine, endLine }) =>
      startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`,
    )
    .join(",");
}

function shouldRewriteMarkdownFileLinkHref(href: string): boolean {
  if (resolveMarkdownFileLink(undefined, href)) {
    return true;
  }

  const parsedTarget = parseMarkdownFileLinkTarget(href);
  return (
    Boolean(parsedTarget.path) &&
    !parsedTarget.path.startsWith("/") &&
    !parsedTarget.path.startsWith("#") &&
    !parsedTarget.path.startsWith("../") &&
    !/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(parsedTarget.path) &&
    // If the out-of-bounds path passes through rehype rewrite/harden first, `..` may be lost after normalization by the URL.
    // The original escape intent cannot be restored by clicking on the layer; relative path lexical boundary checks must be reused before overwriting.
    normalizeWorkspaceRelativeFilePath(parsedTarget.path) !== null &&
    // `[README.md](README.md)` Such naked file name links were not rewritten before harden.
    // Streamdown will treat it as an unsafe link and render it as `[blocked]`. Naked paths with extensions are treated as workspace files.
    // First organize it into `./README.md`, and then give it to a unified file link to open logical analysis.
    (parsedTarget.path.includes("/") ||
      parsedTarget.path.includes("\\") ||
      hasFileExtension(getPathLeaf(parsedTarget.path)))
  );
}

function rewriteLocalFileMarkdownTargetsRehypePlugin() {
  return (tree: HastElementNode) => {
    const visitNode = (node: HastElementNode) => {
      const targetProperty = node.tagName === "a" ? "href" : node.tagName === "img" ? "src" : null;
      if (
        node.type === "element" &&
        targetProperty &&
        typeof node.properties?.[targetProperty] === "string" &&
        shouldRewriteMarkdownFileLinkHref(node.properties[targetProperty])
      ) {
        // Markdown images and links will go through rehype-harden first. `file://` will be blocked by the security layer.
        // The naked file name will be treated as an unknown URL; here it is unified into a local path/relative path before harden.
        node.properties[targetProperty] = formatMarkdownFileLinkTargetHref(
          node.properties[targetProperty],
        );
      }

      node.children?.forEach(visitNode);
    };

    visitNode(tree);
  };
}

const messageRehypePlugins: PluggableList = [
  rewriteLocalFileMarkdownTargetsRehypePlugin,
  ...Object.values(defaultRehypePlugins),
];

/* Emerge word by word/word by word. Design and history lessons see docs/streaming-markdown-reveal.md.
   Core constraint: Do not generate a second text - the text in the DOM is complete from the first frame, only the transparency is changing.
   Historically, three generations of implementations have maintained visibleText that grows longer over time, and the element height increases frame by frame.
   Continue to hit the virtual rolling height measurement and bottom following, and finally withdraw everything. */

/** The highlighting of code blocks is asynchronous, and each word will conflict with the highlighting result; the same applies to svg and formulas.
    Only the code block under pre is skipped, and the inline code fades in as a whole unit (see instructions in the plugin). */
const REVEAL_SKIP_TAGS = new Set(["pre", "svg", "math"]);
/** The maximum interval between two adjacent units starting to fade in: when spitting slowly, it will appear word by word according to this rhythm. */
const REVEAL_MAX_INTERVAL_MS = 40;
/** Max Hysteresis: The latest this long after arrival for any unit to start fading in. It also seals the cumulative delay of large batches of single frames——
    Streamdown’s built-in animation is stuck because there is no cap: stagger 40ms × 1000 words = the last word will not be visible until 40 seconds. */
const REVEAL_MAX_LAG_MS = 250;
/** The target lag lower limit of the fast model: no matter how small it is, there will be no buffering and bursts will be squeezed together. */
const REVEAL_MIN_LAG_MS = 80;
/** Target lag ≈ the arrival time of so many units; at the same time, it is not less than so many times the arrival interval between two adjacent batches,
    The mobile phone replayable 150ms can also cover the gap between batches in one frame, and will not stop after one batch is released before the next batch is started. */
const REVEAL_LAG_UNITS = 6;
const REVEAL_LAG_GAP_FACTOR = 1.5;
/** When the queue has exceeded the target lag, each batch should be spread out for at least this long, gradually falling back, and not jumping at the same time. */
const REVEAL_MIN_SPREAD_MS = 15;
/** If the arrival interval between two batches exceeds it, it is regarded as a pause and the arrival speed is not updated. */
const REVEAL_PAUSE_MS = 300;
const REVEAL_RATE_ALPHA = 0.3;
/** When two rounds of submissions are too close together, estimate the speed based on this interval to avoid falsely high instantaneous speeds. */
const REVEAL_MIN_GAP_MS = 10;
/** When there is no speed reference, the arrival interval of this batch of units is estimated based on one frame (desktop flushWindowMs). */
const REVEAL_FIRST_WINDOW_MS = 30;
/** If the source text increment of a single frame exceeds it, it will not be a live delta, but will be mounted/backfilled/switched, and the entire message will not be animated.
    Guardrails are placed at the message level: after progress is recorded by block, the upper limit of the number of words in a single block cannot stop "multiple paragraphs do not exceed the limit"
    Replay of the entire episode. The desktop has a frame of 30ms, and the normal increment is on the order of a dozen characters. */
const REVEAL_MAX_DELTA_CHARS = 600;
/** Only the tail block will continue to change. The previous block is frozen by Streamdown's memo and no longer runs plug-ins.
    So just remembering the most recent blocks is enough. */
const REVEAL_COMMITTED_BLOCK_CAP = 16;
/** The next version of the same block may rewrite a few characters at the end of the old text (trailing whitespace is trimmed, remend punctuation is completed),
    This many trailing forks are allowed; only whitespace and punctuation can be included in the forks, see revealPredecessorLength. */
const REVEAL_TAIL_SLACK_CHARS = 8;
/** Word character: If it appears in the forked tail of the old version, it means it is another piece of content. */
const REVEAL_WORD_CHAR_RE = /[\p{L}\p{N}]/u;
const REVEAL_FALLBACK_WORD_RE = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
const REVEAL_CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

let cachedWordSegmenter: Intl.Segmenter | null | undefined;

function getWordSegmenter(): Intl.Segmenter | null {
  if (cachedWordSegmenter !== undefined) return cachedWordSegmenter;
  cachedWordSegmenter =
    typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "word" })
      : null;
  return cachedWordSegmenter;
}

/**Latin by word, Chinese and Japanese by word. Segmenters are cached per module: the construction cost of one new per frame is not acceptable in streaming.
    Bugfix: Initially, Chinese also directly used word granularity, and the ICU dictionary word segmentation cut "decision" and "decision" into one piece.
    If the two words appear together, there is no effect of typing word for word; therefore, the fragments containing Chinese and Japanese characters are separated according to code points. */
function segmentRevealUnits(text: string): string[] {
  const segmenter = getWordSegmenter();
  const words = segmenter
    ? Array.from(segmenter.segment(text), ({ segment }) => segment)
    : (text.match(REVEAL_FALLBACK_WORD_RE) ?? [text]);
  const units: string[] = [];
  for (const word of words) {
    if (REVEAL_CJK_RE.test(word)) units.push(...Array.from(word));
    else units.push(word);
  }
  return units;
}

/*
 * Bugfix: The progress is initially recorded as the revealed length of the entire message, but Streamdown is in streaming mode
 * Render by block. Each block uses its own content to run rehype (J.map(Block) in chunk) separately.
 * The tree obtained by the plug-in is just a block, and the offset is the offset within the block. The two numbers are not in the same coordinate system:
 * The first paragraph is revealed=500, and the offset of the second paragraph starts from 0. The first 500 characters are all regarded as "stable" and appear directly.
 * Therefore, the progress is changed to be recorded by block text: the current block and the recently submitted block text take the longest common prefix.
 * It is added after the prefix. New paragraphs have a common prefix of approximately 0, emerging from the first word;
 * Remend's completion of unclosed markdown only changes the tail, and only allows the partial animation after the fork, and will not replay the entire section.
 */
type StreamingRevealState = {
  /** The most recently submitted block rendered text; the plugin only reads it during render. */
  committed: string[];
  /** The rendering text of each block in this round of rendering is submitted to committed by the effect of MessageResponse. */
  pending: string[];
  /** Emerging Clock: The start time of the last scheduled unit (performance.now timeline), continuing the tempo across frames. */
  clock: number;
  /** EWMA of arrival velocity (units/ms); undefined if no reference is available. Update after commit. */
  rate: number | undefined;
  /** EWMA of the arrival interval (ms) of new units in two adjacent rounds. */
  gap: number | undefined;
  /** The time when new units arrived in the last round. */
  arrival: number;
  /** The scheduling of each block in this round of rendering is based on the block rendering text index; after commit, it is merged into the clock and arrival speed. */
  pendingSchedules: Map<string, RevealPlan>;
  /** Whether this frame is purely appended live delta; if it is not appended or the increment is too large, the entire message will not animate. */
  incremental: boolean;
};

type RevealPlan = {
  /** Scheduling time, which is the arrival time of this batch of units. */
  now: number;
  start: number;
  interval: number;
  end: number;
  count: number;
};

function createStreamingRevealState(): StreamingRevealState {
  return {
    committed: [],
    pending: [],
    clock: Number.NEGATIVE_INFINITY,
    rate: undefined,
    gap: undefined,
    arrival: Number.NEGATIVE_INFINITY,
    pendingSchedules: new Map(),
    incremental: false,
  };
}

/** Non-prefixed changes mean snapshot backfill, session cut, or model rewrite. At this point, the entire section has been stabilized.
    The text must not be trimmed according to the old schedule - this is how "cutting back to the beginning and being swallowed" happened in history. */
function isIncrementalRevealSource(previous: string, next: string): boolean {
  return (
    next.length > previous.length &&
    next.length - previous.length <= REVEAL_MAX_DELTA_CHARS &&
    next.startsWith(previous)
  );
}

function commonPrefixLength(left: string, right: string): number {
  const limit = Math.min(left.length, right.length);
  let index = 0;
  while (index < limit && left.charCodeAt(index) === right.charCodeAt(index)) index += 1;
  return index;
}

/**
 * Whether entry is an old version of the text block: if so, the floated length is returned, otherwise 0 is returned.
 * Only entries that are "almost entirely prefixed by the current text" are considered old versions; when another paragraph happens to begin with the same word,
 * The public prefix only accounts for a small part of it and cannot be regarded as progress.
 *
 * Bugfix: Initially it is only required that "the old text is the prefix of the current text except for the last 8 characters". Old text shorter than 8 characters
 * This holds true for any public prefix: the first frame of the ordered list "\nList item three\n" is treated as the old entry of the unordered list "\nList item one\n"
 * In the new version (public prefix "\nlist item"), "column", "table", "item" and serial number are all marked as settled and appear directly without fading in;
 * The same applies to the adjacent short titles "Step 1" and "Step 2". The next version of the same block will only rewrite the trailing whitespace and punctuation.
 * (The trailing white space is trimmed and remed is completed), so if a word appears in the forked tail, it is another piece of content.
 * Trade-off: When it is misjudged as "not an old version", the mounted unit key will remain unchanged, will not be replayed and faded in, and will only occupy a few more scheduling positions;
 * If it is misjudged as "it is an old version", the new unit will appear directly. The cost of the former is small, so the rules are strict rather than lenient.
 */
function revealPredecessorLength(text: string, entry: string): number {
  const prefix = commonPrefixLength(text, entry);
  if (prefix === 0) return 0;
  const tail = entry.slice(prefix);
  return tail.length <= REVEAL_TAIL_SLACK_CHARS && !REVEAL_WORD_CHAR_RE.test(tail) ? prefix : 0;
}

function resolveRevealedLength(blockText: string, committed: readonly string[]): number {
  let revealed = 0;
  for (const entry of committed) {
    revealed = Math.max(revealed, revealPredecessorLength(blockText, entry));
  }
  return revealed;
}

/**
 * Called after the commit of MessageResponse. Timing basis: Streamdown block list in streaming mode
 * Updated with startTransition in its own useEffect, Block rendering of new content occurs in MessageResponse
 * In the transition after commit. So what is submitted here is the pending recorded in the last transition.
 * What the next transition reads is exactly the progress that has appeared in the previous frame.
 */
function commitStreamingReveal(state: StreamingRevealState) {
  if (state.pendingSchedules.size > 0) {
    let count = 0;
    let arrival = Number.NEGATIVE_INFINITY;
    for (const planned of state.pendingSchedules.values()) {
      state.clock = Math.max(state.clock, planned.end);
      count += planned.count;
      arrival = Math.max(arrival, planned.now);
    }
    state.pendingSchedules.clear();
    // The arrival speed is only updated during continuous output: the first batch after the pause uses the speed before the pause, otherwise the pause will estimate the speed as extremely slow.
    // The sudden whole sentence is filled up in a slow rhythm.
    const gap = arrival - state.arrival;
    if (gap <= REVEAL_PAUSE_MS) {
      const instant = count / Math.max(gap, REVEAL_MIN_GAP_MS);
      state.rate =
        state.rate === undefined
          ? instant
          : state.rate + (instant - state.rate) * REVEAL_RATE_ALPHA;
      state.gap = state.gap === undefined ? gap : state.gap + (gap - state.gap) * REVEAL_RATE_ALPHA;
    }
    state.arrival = arrival;
  }
  if (state.pending.length === 0) return;
  let committed = state.committed;
  for (const text of state.pending) {
    if (text.length === 0) continue;
    // The new text of the same block overwrites its old version: the old entries are removed to avoid crowding out the quota and to avoid being mistaken for the same block in the future.
    // Older versions of other blocks. Determination uses the same rules as resolveRevealedLength.
    // Bugfix: It turns out that only strict prefix deletion is required here. The next version of "\nList item one\n" is "\nList item one revealClock\n"
    // (the trailing newline was rewritten, not strictly prefixed), the old entry remained, and was later mistaken for an older version by the ordered list.
    // The same text pushed repeatedly by StrictMode dual rendering is also deduplicated here.
    committed = committed.filter((entry) => revealPredecessorLength(text, entry) === 0);
    committed.push(text);
  }
  state.committed = committed.slice(-REVEAL_COMMITTED_BLOCK_CAP);
  state.pending = [];
}

type RevealSlot =
  | { kind: "text"; parent: HastElementNode; index: number; start: number; units: string[] }
  | { kind: "element"; node: HastElementNode; start: number }
  | { kind: "marker"; node: HastElementNode; start: number };

/** Add a floating attribute to the existing hast element; if the style already exists, it will be spliced ​​and not overwritten. */
function mergeRevealProperties(node: HastElementNode, extra: Record<string, string>) {
  const existingStyle = node.properties?.style;
  node.properties = {
    ...node.properties,
    ...extra,
    ...(typeof existingStyle === "string" && existingStyle && extra.style
      ? { style: `${existingStyle};${extra.style}` }
      : {}),
  };
}

function collectHastText(node: HastElementNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(collectHastText).join("");
}

function isMathCodeElement(node: HastElementNode): boolean {
  const className = node.properties?.className;
  return (
    Array.isArray(className) &&
    className.some((name) => name === "language-math" || name === "math-inline")
  );
}

type RevealSchedule = { now: number; start: number; interval: number };

function clampRevealMs(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Schedule the newly arrived units in this frame and return the start time of the first unit and the interval between adjacent units.
 *
 * Bugfix: Initially, all units in each batch will take off within 30ms (step = 30ms/batch, staggered up to 8 units), between batches
 * Not continued. The model and network themselves are bursty, and after the upstream 30ms are merged, they become more chunky: a batch of 8 words fade in almost at the same time,
 * Then there's a pause and what appears to be one piece after another. Now continue with a cross-frame display clock: the new batch is last in line with the previous batch
 * After the unit, and the whole batch is spread before "now + target lag".
 *   - Slow vomiting: plenty of time available, the upper limit is REVEAL_MAX_INTERVAL_MS, and the interval can be distinguished word by word;
 *   - The backlog increases: the available time becomes less and the interval is automatically shortened; when the queue exceeds the target lag, each batch is still spread out at least
 *     REVEAL_MIN_SPREAD_MS, gradually falling back, not jumping at the same time.
 * The speed cannot be estimated based only on "how long it was between the last batch and this batch": when a pause is followed by a sudden burst, the previous batch will be filled at a slow pace.
 * The latter batch has no available time, can only appear at the same time, and will form blocks again. When scheduling with lag, the previous batch only occupies the time before the upper limit.
 *
 * Bugfix: Target lag initially fixed at 250ms. A unit is a Chinese character or an English word, and common models operate at 30–60 units per second,
 * The fast model exceeds 100; as long as there are more than 25 units per second, the queue will always be at 250ms, plus 300ms to fade in,
 * It takes about 460ms to add characters to the fast model to reach 90% opacity. It seems that the rendering cannot keep up. Target lag now scales by arrival velocity,
 * Buffers approximately REVEAL_LAG_UNITS units.
 *
 * Bugfix: The first version of hysteresis adaptation also shortened the fade-in duration according to the speed (clamp(8 × unit interval, 120, 300)).
 * The real model has about 150 units per second, and the entire duration is reduced to 120ms: under ease-out, it reaches 38% in 30ms and 91% in 90ms.
 * There are only 2–3 frames of each word in the gradient, and all the models look unanimated. Whether you can see the fade-in only depends on how many frames of a single word are fading.
 * It has nothing to do with the speed of enunciation, so the duration is fixed to --pixcode-reveal-duration of styles.css. Only delay is included here.
 * The schedule is only written into transition-delay, and the DOM text is still complete at once, without rAF or timer.
 */
function planRevealSchedule(
  state: StreamingRevealState,
  blockText: string,
  count: number,
): RevealSchedule {
  const now = performance.now();
  // The content of the same block is rendered again before submission (restart after the transition is interrupted), and the scheduled period is used;
  // Otherwise, it will queue up again after itself, doubling the delay.
  const planned = state.pendingSchedules.get(blockText);
  if (planned) return { now, start: planned.start, interval: planned.interval };
  // Later blocks in the same rendering round follow the previous blocks.
  // The prefixed version of the current text is the rendering of the same block that was interrupted and discarded, and its cells never came to the screen:
  // It cannot be queued behind it (an extra delay is added out of thin air), and its number of units cannot be included in the arrival speed when submitting.
  let clock = state.clock;
  for (const [key, entry] of state.pendingSchedules) {
    if (blockText.startsWith(key)) state.pendingSchedules.delete(key);
    else clock = Math.max(clock, entry.end);
  }
  // The arrival interval of each unit; when there is no speed reference, this batch is regarded as arriving within one frame.
  const perUnit = state.rate !== undefined ? 1 / state.rate : REVEAL_FIRST_WINDOW_MS / count;
  const lag = clampRevealMs(
    Math.max(REVEAL_LAG_UNITS * perUnit, REVEAL_LAG_GAP_FACTOR * (state.gap ?? 0)),
    REVEAL_MIN_LAG_MS,
    REVEAL_MAX_LAG_MS,
  );
  // End of queue: The start time of the last scheduled unit, no earlier than now.
  const tail = Math.max(clock, now);
  const ceiling = Math.max(0, now + REVEAL_MAX_LAG_MS - tail);
  const available = Math.min(ceiling, Math.max(now + lag - tail, REVEAL_MIN_SPREAD_MS));
  const interval = Math.min(REVEAL_MAX_INTERVAL_MS, available / count);
  const start = Math.max(now, clock + interval);
  state.pendingSchedules.set(blockText, {
    now,
    start,
    interval,
    end: start + (count - 1) * interval,
    count,
  });
  return { now, start, interval };
}

/**
 * Plugin instances must be reference-stable by message: Streamdown's Block comparator is by-reference the rehypePlugins array,
 * Swapping references will invalidate and reparse all blocks.
 *
 * Bugfix: Function names of plug-in instances must be unique. Streamdown's unified processor cache is module-level (one copy for the entire App,
 * LRU 100 entries), the key is spelled out by the name of the plug-in function, and the function reference is not looked at. The instances were originally called streamingRevealRehypePlugin.
 * After the processor is built for the first streaming message, each subsequent message hits it and the plug-in instance of the first message is obtained. The reading and writing are
 * The state of the first message: sometimes all words are regarded as settled and there is no animation at all. Sometimes the progress does not advance and the scheduling is completely messed up.
 * The performance is that the second round and new sessions come and go. Create a processor for each message after naming it according to the increasing serial number.
 * This is consistent with Streamdown’s own animation plug-in (rehypeAnimate$N).
 */
let streamingRevealPluginSeq = 0;

function createStreamingRevealPlugin(state: StreamingRevealState) {
  const plugin = function streamingRevealRehypePlugin() {
    return (tree: HastElementNode) => {
      const slots: RevealSlot[] = [];
      const blockTexts: string[] = [];
      let offset = 0;

      const walk = (node: HastElementNode, skip: boolean) => {
        const children = node.children;
        if (!children) return;
        for (let index = 0; index < children.length; index += 1) {
          const child = children[index];
          if (child === undefined) continue;
          if (child.type === "text") {
            const value = child.value ?? "";
            if (value.length === 0) continue;
            if (!skip) {
              slots.push({
                kind: "text",
                parent: node,
                index,
                start: offset,
                units: segmentRevealUnits(value),
              });
            }
            // Skipped text is also included in the block text: they also occupy offsets, and the prefix comparison must be consistent with the rendering order.
            blockTexts.push(value);
            offset += value.length;
            continue;
          }
          const tagName = child.tagName;
          const childSkip = skip || (tagName !== undefined && REVEAL_SKIP_TAGS.has(tagName));
          /* Bugfix: List dots and serial numbers are li::marker pseudo-elements, not text nodes, and cannot include span.
             It always appears directly with li mounting. The 2026-06 keyframes version was removed along with the typewriter rewrite.
             Here, the markers of li are arranged into the rhythm as a unit, before the first character of li;
             The style changes the color of ::marker (opacity is invalid on ::marker), see styles.css. */
          if (!childSkip && tagName === "li") {
            slots.push({ kind: "marker", node: child, start: offset });
          }
          /* Bugfix: Initially, code and pre are skipped together, inline code does not fade in, and it is fully lit as soon as it is mounted;
             The words on the left are still fading in, and it looks like the inline code comes out first. The code block is pre > code, skipped by pre,
             The code up to this point is all inline code, and the entire element flows into the rhythm as a unit.
             The inline formula is still code.math-inline at this time, and will be completely replaced by rehype-katex later, only the offset is not counted, and the schedule is not calculated. */
          if (!childSkip && tagName === "code") {
            const text = collectHastText(child);
            if (text.length === 0) continue;
            if (!isMathCodeElement(child))
              slots.push({ kind: "element", node: child, start: offset });
            blockTexts.push(text);
            offset += text.length;
            continue;
          }
          walk(child, childSkip);
        }
      };
      walk(tree, false);

      const blockText = blockTexts.join("");
      // Even if there is no animation in this frame, the progress must be recorded, otherwise the next frame will regard this entire section as a new addition.
      state.pending.push(blockText);
      if (slots.length === 0) return;
      // The entire segment of non-incremental frames (mount, backfill, session cut) is considered to have emerged; use infinity instead of text length,
      // Otherwise, an empty li with no text at the end will be treated as a new unit, and the dots will fade in when backfilled.
      const revealed = state.incremental
        ? resolveRevealedLength(blockText, state.committed)
        : Number.POSITIVE_INFINITY;

      /* The unit is judged whether it is new or old based on whether it has exceeded the progress at the beginning. The unit that crosses the progress is the same element that was mounted in the previous frame and is extended.
         (Latin tokens often split a word into several segments and send them, and the key remains unchanged according to the sequence number of the same level). @starting-style will not replay it.
         Marking new again will only occupy a scheduling position in vain. After Chinese and Japanese are segmented by characters, there is no problem of word segmentation boundaries moving. */
      let fresh = 0;
      for (const slot of slots) {
        if (slot.kind !== "text") {
          if (slot.start >= revealed) fresh += 1;
          continue;
        }
        let cursor = slot.start;
        for (const unit of slot.units) {
          if (cursor >= revealed && unit.trim().length > 0) fresh += 1;
          cursor += unit.length;
        }
      }
      const schedule = fresh > 0 ? planRevealSchedule(state, blockText, fresh) : undefined;
      let revealIndex = 0;
      const nextRevealDelay = () => {
        const delay = schedule
          ? schedule.start + revealIndex * schedule.interval - schedule.now
          : 0;
        revealIndex += 1;
        return `${delay.toFixed(1)}ms`;
      };
      // Only write delay; the duration is uniformly determined by --pixcode-reveal-duration of styles.css.
      const nextRevealProperties = () => ({
        "data-pixcode-reveal": "new",
        style: `--pixcode-reveal-delay:${nextRevealDelay()}`,
      });

      /*
       * Bugfix: Initially, only the new word package span is added to this frame, and the stabilized words are returned to plain text. hast-util-to-jsx-runtime
       * Generate key (span-0, span-1...) according to "tag name + sibling serial number", so the new word in the next frame will get span-0
       * It is the DOM element of the old word in the previous frame: React only changes the text, and the new word will not restart the animation.
       * The animation of the old words only played for one frame (30ms) and was interrupted when the span was removed.
       * Now during streaming, each unit in the block contains span: the text is purely appended, the span position of the old unit remains unchanged, and the DOM is always retained;
       * The new unit appears at the end and gets the new key, which must be a newly mounted element. new / settled only determines whether to fade in when mounting,
       * See @starting-style in styles.css; new on mounted elements is not replayed.
       */
      const replacements = new Map<HastElementNode, Map<number, HastElementNode[]>>();
      for (const slot of slots) {
        if (slot.kind === "marker") {
          // The dot occupies a scheduling position, immediately before the first character of this li. Use separate variable names for delays,
          // Cannot be reused --pixcode-reveal-delay: The value on li will be inherited by the settled words inside.
          mergeRevealProperties(
            slot.node,
            slot.start >= revealed
              ? {
                  "data-pixcode-reveal-marker": "new",
                  style: `--pixcode-reveal-marker-delay:${nextRevealDelay()}`,
                }
              : { "data-pixcode-reveal-marker": "settled" },
          );
          continue;
        }
        if (slot.kind === "element") {
          // The inline code renderer will transparently pass attributes to <code>, and the background color and text will fade in according to the schedule.
          mergeRevealProperties(
            slot.node,
            slot.start >= revealed ? nextRevealProperties() : { "data-pixcode-reveal": "settled" },
          );
          continue;
        }
        let cursor = slot.start;
        const out: HastElementNode[] = [];
        for (const unit of slot.units) {
          if (unit.trim().length === 0) {
            out.push({ type: "text", value: unit });
          } else {
            out.push({
              type: "element",
              tagName: "span",
              properties:
                cursor >= revealed ? nextRevealProperties() : { "data-pixcode-reveal": "settled" },
              children: [{ type: "text", value: unit }],
            });
          }
          cursor += unit.length;
        }
        if (out.length === 0) continue;
        let perParent = replacements.get(slot.parent);
        if (!perParent) {
          perParent = new Map();
          replacements.set(slot.parent, perParent);
        }
        perParent.set(slot.index, out);
      }

      // The same parent may have multiple text nodes replaced, and splice one by one will invalidate subsequent subscripts;
      // Here, children are rebuilt at once by parent.
      for (const [parent, perParent] of replacements) {
        const children = parent.children;
        if (!children) continue;
        const next: HastElementNode[] = [];
        for (let index = 0; index < children.length; index += 1) {
          const replacement = perParent.get(index);
          const child = children[index];
          if (replacement) next.push(...replacement);
          else if (child !== undefined) next.push(child);
        }
        parent.children = next;
      }
    };
  };
  streamingRevealPluginSeq += 1;
  Object.defineProperty(plugin, "name", {
    value: `streamingRevealRehypePlugin$${streamingRevealPluginSeq}`,
  });
  return plugin;
}

const messageDefaultRemarkPlugins: PluggableList = Object.entries(defaultRemarkPlugins).map(
  ([name, plugin]) => {
    if (name !== "gfm") {
      return plugin;
    }

    // Both remark-gfm and Streamdown CJK strikethrough extensions enable singleTilde by default.
    // The latter will also overwrite the parsing results of the former; both must be closed at the same time in order for `~text~` to retain the original text according to GFM specifications.
    return disableSingleTilde(plugin);
  },
);

function resolveMessageCodeTheme(
  theme: Theme,
  codePreviewSettings: { lightTheme: BundledTheme; darkTheme: BundledTheme },
): BundledTheme {
  if (theme === "system" && typeof window !== "undefined") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? codePreviewSettings.darkTheme
      : codePreviewSettings.lightTheme;
  }

  return theme === "dark" || theme === "pixcode-dark"
    ? codePreviewSettings.darkTheme
    : codePreviewSettings.lightTheme;
}

export function buildMessageStreamdownRenderKey(params: {
  attachmentReaderEpoch?: number;
  codeBlockTheme: BundledTheme;
  fontSizePx: number;
  renderPixCodeFileCitations?: boolean;
  sessionId?: string;
  workspacePath?: string;
  workspaceHomePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
  wrapLongLines: boolean;
}): string {
  // streaming/static is only parsing mode and should not participate in React key; otherwise the streaming status jitter will be uninstalled
  // The entire markdown subtree allows the displayed text to re-trigger the fade-in animation.
  return [
    params.sessionId ?? "",
    params.attachmentReaderEpoch ?? 0,
    params.codeBlockTheme,
    params.fontSizePx,
    params.wrapLongLines ? "wrap" : "scroll",
    params.renderPixCodeFileCitations ? "citations" : "plain",
    params.workspacePath ?? "",
    params.workspaceHomePath ?? "",
    params.workspaceIdentity ?? "",
    params.workspaceRemoteSessionId ?? "",
  ].join(":");
}

const attachmentReaderEpochs = new WeakMap<
  NonNullable<MessageResponseProps["readAttachment"]>,
  number
>();
let nextAttachmentReaderEpoch = 1;

function getAttachmentReaderEpoch(readAttachment: MessageResponseProps["readAttachment"]): number {
  if (!readAttachment) return 0;
  const existing = attachmentReaderEpochs.get(readAttachment);
  if (existing !== undefined) return existing;
  const epoch = nextAttachmentReaderEpoch++;
  attachmentReaderEpochs.set(readAttachment, epoch);
  return epoch;
}

function getCodeLanguage(className?: string): string {
  return className?.match(languageClassNamePattern)?.[1] ?? "text";
}

function extractCodeText(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }

  if (Array.isArray(children)) {
    return children.map(extractCodeText).join("");
  }

  if (isValidElement<{ children?: ReactNode }>(children)) {
    return extractCodeText(children.props.children);
  }

  return "";
}

function extractLinkLabelText(children: ReactNode): string {
  return extractCodeText(children).trim();
}

function hasFileExtension(pathLeaf: string): boolean {
  return /\.[^./\\]+$/.test(pathLeaf);
}

function isExplicitDirectoryMarkdownLink(path: string, href: string): boolean {
  const trimmedHref = href.trim();
  return /[\\/]$/.test(trimmedHref) || /[\\/]$/.test(path);
}

export function buildMessageFileLinkTarget(input: {
  href: string;
  label: string;
  path: string;
  lineRanges?: readonly MarkdownFileLinkLineRange[];
  workspacePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
}): MessageFileLinkTarget {
  // Whether the file name has an extension cannot represent the file system type; files without extensions such as env, hosts, config, etc.
  // In the past, it would be misjudged as a directory. Only explicit trailing slashes are retained here as icon prompts, and the opening method must be stat.
  const pathKind = isExplicitDirectoryMarkdownLink(input.path, input.href)
    ? ("directory" as const)
    : undefined;
  return {
    path: input.path,
    label: input.label,
    pathKind,
    relativePath: input.workspacePath
      ? getWorkspaceFileRelativePath(input.workspacePath, input.path)
      : input.label,
    workspacePath: input.workspacePath,
    workspaceIdentity: input.workspaceIdentity,
    workspaceRemoteSessionId: input.workspaceRemoteSessionId,
    // Bugfix: resolveMarkdownFileLink has resolved the line number, but here only the path was retained,
    // When opening the preview, the line number is lost and always stops at line 1. Keep all the line number segments and give them to the entrance to open the preview for positioning.
    lineRanges: input.lineRanges?.length ? input.lineRanges : undefined,
  };
}

export async function openMessageFileLinkInEditor({
  editorId,
  fileLink,
  openInEditor,
  remoteTarget,
  statFile,
}: {
  editorId: string;
  fileLink: MessageFileLinkTarget;
  openInEditor: (
    editorId: string,
    path: string,
    options: OpenInEditorOptions,
  ) => Promise<{ success: boolean; error?: string }>;
  remoteTarget?: OpenInEditorOptions["remoteTarget"];
  statFile: (params: { path: string }) => Promise<Pick<FileStat, "type">>;
}) {
  // The Markdown rendering layer cannot reliably determine files/directories from their names. Here passed when the action occurs
  // The file service of the current workspace scope takes the real type, and the native application will not be called when stat fails.
  const fileStat = await statFile({ path: fileLink.path });
  return openInEditor(editorId, fileLink.path, {
    pathKind: fileStat.type,
    remoteTarget,
    workspaceIdentity: fileLink.workspaceIdentity,
  });
}

function trimCodeFenceTrailingNewlines(codeText: string): string {
  return codeText.replace(/\n+$/, "");
}

function isExternalWebHref(href: string): boolean {
  try {
    const protocol = new URL(href).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

interface MessageExternalLinkProps extends ComponentProps<"button"> {
  href: string;
  onOpenExternalUrl: (url: string) => void;
}

function MessageExternalLink({
  children,
  className,
  href,
  onClick,
  onOpenExternalUrl,
  ...props
}: MessageExternalLinkProps) {
  const { intl } = usePixCodeIntl();
  const platform = useOptionalPlatform();
  const handleOpen = useCallback(
    (options: { forceExternal?: boolean; forceInApp?: boolean } = {}) => {
      // Interaction semantics: The local/private network whitelist only determines the default target of the left-click; the two open actions of the right-click each force a target.
      // The "Open" menu reuses the default left-click behavior in the past, and public network links (such as Feishu documents) will jump to the system browser.
      const target = resolveMessageLinkOpenTarget({ href, ...options });
      logger.debug("[MessageExternalLink] Open Markdown external link", {
        forceExternal: Boolean(options.forceExternal),
        forceInApp: Boolean(options.forceInApp),
        href,
        target,
      });

      if (target === "app-browser" || !platform) {
        // Share/Normal Web does not have a Desktop PlatformProvider; still leaves it to the caller's secure URL handler,
        // Prevent MessageResponse from being downgraded to plain text due to lack of host context.
        onOpenExternalUrl(href);
        return;
      }

      platform.openExternal(href);
    },
    [href, onOpenExternalUrl, platform],
  );
  const handleClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) {
        return;
      }

      handleOpen({ forceExternal: event.metaKey || event.ctrlKey });
    },
    [handleOpen, onClick],
  );
  const handleCopyLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard-unavailable");
      }
      await navigator.clipboard.writeText(href);
    } catch (error) {
      logger.warn("[MessageExternalLink] Failed to copy link", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            messageLinkClassName,
            "cursor-pointer bg-transparent p-0 text-left",
            className,
          )}
          title={href}
          {...props}
          // Markdown external links were previously downgraded to spans. Users could see the links but could not click on them.
          // Here, native a tag jumps are still blocked, but all http/https are no longer sent to the built-in browser by default.
          onClick={handleClick}
        >
          {children}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        {/* The general "open" cannot describe the target; the two open actions are in the same group, and the text and icon are used to distinguish the built-in and external browsers. */}
        <ContextMenuItem onSelect={() => handleOpen({ forceInApp: true })}>
          <PanelRightIcon className="size-4" />
          <span>{intl.formatMessage({ id: "chat.message.link.openInPixCode" })}</span>
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => handleOpen({ forceExternal: true })}>
          <ExternalLinkIcon className="size-4" />
          <span>{intl.formatMessage({ id: "chat.previewCards.openExternal" })}</span>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => void handleCopyLink()}>
          <CopyIcon className="size-4" />
          <span>{intl.formatMessage({ id: "chat.previewCards.copyLink" })}</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

interface MessageFileLinkButtonProps extends ComponentProps<"button"> {
  fileIconSrc: string;
  fileLink: MessageFileLinkTarget;
  onOpen: () => void;
}

const MessageFileLinkButton = forwardRef<HTMLButtonElement, MessageFileLinkButtonProps>(
  function MessageFileLinkButton(
    { children, className, fileIconSrc, fileLink, onOpen, ...props },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        className={cn(messageFileLinkClassName, "cursor-pointer", className)}
        title={fileLink.path}
        onClick={onOpen}
        {...props}
      >
        <FileDisplayIcon src={fileIconSrc} size={16} className="ml-0.5 shrink-0 self-center" />
        <span className="min-w-0 self-baseline truncate">{children}</span>
      </button>
    );
  },
);

interface MessageFileLinkProps {
  className?: string;
  fileIconSrc: string;
  fileLink: MessageFileLinkTarget;
  onOpen: () => void;
}

function MessageFileLink(props: MessageFileLinkProps) {
  const services = useOptionalServices();
  if (!services)
    return <MessageFileLinkButton {...props}>{props.fileLink.label}</MessageFileLinkButton>;
  return <ScopedMessageFileLink {...props} />;
}

function ScopedMessageFileLink({ className, fileIconSrc, fileLink, onOpen }: MessageFileLinkProps) {
  const { intl } = usePixCodeIntl();
  const platform = usePlatform();
  const services = useWorkspaceServices(
    fileLink.workspacePath,
    fileLink.workspaceRemoteSessionId,
    fileLink.workspaceIdentity,
  );
  const [pathKind, setPathKind] = useState<"file" | "directory" | null>(null);
  const openInEditorContext = useWorkspaceOpenInEditorTarget({
    workspacePath: fileLink.workspacePath,
    workspaceIdentity: fileLink.workspaceIdentity,
    workspaceRemoteSessionId: fileLink.workspaceRemoteSessionId,
  });
  const isRemote = Boolean(
    fileLink.workspaceIdentity ||
    fileLink.workspaceRemoteSessionId ||
    openInEditorContext.isRemoteWorkspace,
  );
  // It has the same origin as OpenSplitButton's "Open in Finder/Explorer": it can only be located on the local machine or WSL, and it will not be displayed remotely such as SSH.
  const fileActions = useFileContextActions({
    canOpenLocalFileManager: Boolean(platform.canOpenLocalFiles),
    isRemoteWorkspace: isRemote,
    remoteTarget: openInEditorContext.remoteTarget,
    workspaceIdentity: fileLink.workspaceIdentity,
  });
  const canReveal = fileActions.canRevealInFileManager({ path: fileLink.path });
  const fileApplications = useFileApplications(
    { path: fileLink.path, pathKind: "file", workspaceIdentity: fileLink.workspaceIdentity },
    isRemote,
  );
  const [editors, setEditors] = useState<EditorInfo[]>([]);
  const [loadingEditors, setLoadingEditors] = useState(false);
  const sortedEditors: Array<EditorInfo & { isDefault?: boolean }> = useMemo(
    () =>
      pathKind === "file" && !isRemote
        ? fileApplications.apps.map((app) => ({ ...app, iconDataUrl: app.iconDataUrl ?? "" }))
        : isRemote && !openInEditorContext.remoteTarget
          ? []
          : resolveWorkspaceEditorSelection({
              installedEditors: editors,
              selectedEditorId: null,
              remoteTarget: openInEditorContext.remoteTarget,
            }).availableEditors,
    [editors, openInEditorContext, pathKind, isRemote, fileApplications.apps],
  );
  const query = useRef(0);
  const queryKey = `${fileLink.path}\u0000${fileLink.workspaceIdentity ?? ""}\u0000${fileLink.workspaceRemoteSessionId ?? ""}`;
  const currentQueryKey = useRef(queryKey);
  currentQueryKey.current = queryKey;
  useEffect(() => {
    setPathKind(null);
    setEditors([]);
    setLoadingEditors(false);
    query.current += 1;
    return () => {
      query.current += 1;
    };
  }, [queryKey]);

  const loadEditors = useCallback(async () => {
    if (loadingEditors) return;
    const request = ++query.current;
    setLoadingEditors(true);
    try {
      const stat = await services.fileService.stat({ path: fileLink.path });
      if (request !== query.current || currentQueryKey.current !== queryKey) return;
      setPathKind(stat.type);
      if (stat.type === "file" && !isRemote) {
        await fileApplications.load();
        return;
      }
      const installedEditors = await platform.getInstalledEditors();
      if (request === query.current && currentQueryKey.current === queryKey)
        setEditors(installedEditors);
    } catch (error) {
      logger.warn("[MessageResponse] Failed to obtain markdown link opening method", {
        path: fileLink.path,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (request === query.current) setLoadingEditors(false);
    }
  }, [
    fileLink.path,
    loadingEditors,
    platform,
    services,
    isRemote,
    fileApplications.load,
    queryKey,
  ]);

  const hasDefaultShortcut =
    pathKind === "file" &&
    !isRemote &&
    Boolean(platform.canOpenLocalFiles && platform.openExternalFile);

  const handleOpenInEditor = (editor: EditorInfo) => {
    if (pathKind === "file" && !isRemote) {
      void fileApplications.open({ ...editor, isDefault: false });
      return;
    }
    if (!services) {
      logger.warn("[MessageResponse] Unable to confirm markdown link file type", {
        editorId: editor.id,
        path: fileLink.path,
        error: "workspace-file-service-unavailable",
      });
      return;
    }

    persistLastSelectedEditorId(editor.id);
    void openMessageFileLinkInEditor({
      editorId: editor.id,
      fileLink,
      openInEditor: (editorId, path, options) => platform.openInEditor(editorId, path, options),
      remoteTarget: openInEditorContext.remoteTarget,
      statFile: (params) => services.fileService.stat(params),
    })
      .then((result) => {
        if (result.success) {
          return;
        }

        logger.warn("[MessageResponse] Third-party App fails to open markdown file link", {
          editorId: editor.id,
          path: fileLink.path,
          error: result.error ?? "unknown-error",
        });
      })
      .catch((error) => {
        logger.warn("[MessageResponse] Unable to confirm markdown link file type", {
          editorId: editor.id,
          path: fileLink.path,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  };

  return (
    <ContextMenu onOpenChange={(open) => open && void loadEditors()}>
      <ContextMenuTrigger asChild>
        <MessageFileLinkButton
          className={className}
          fileIconSrc={fileIconSrc}
          fileLink={fileLink}
          onOpen={onOpen}
        >
          {fileLink.label}
        </MessageFileLinkButton>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-64 max-w-[calc(100vw-1rem)]">
        <ContextMenuItem onSelect={onOpen}>
          <PanelRightIcon aria-hidden="true" className="size-4" />
          {intl.formatMessage({ id: "common.open" })}
        </ContextMenuItem>
        {platform.canOpenLocalFiles && (!isRemote || openInEditorContext.remoteTarget) && (
          <FileApplicationChoices
            variant="context"
            applications={sortedEditors}
            loading={loadingEditors}
            onOpenDefault={
              hasDefaultShortcut ? () => void fileApplications.openDefault() : undefined
            }
            onSelect={handleOpenInEditor}
          />
        )}
        <ContextMenuSeparator />
        {canReveal && (
          <ContextMenuItem
            onSelect={() =>
              // File: Open the directory and select it; Directory: Open the directory directly. Before stat returns, judge according to the link prompt.
              void fileActions.revealFileInFileManager({
                path: fileLink.path,
                kind: (pathKind ?? fileLink.pathKind) === "directory" ? "directory" : "file",
              })
            }
          >
            <FolderOpenIcon className="size-4" />
            {getFileManagerLabel(intl)}
          </ContextMenuItem>
        )}
        {pathKind === "file" && (
          <FileSaveAsMenuItem
            variant="context"
            path={fileLink.path}
            workspacePath={fileLink.workspacePath}
            workspaceIdentity={fileLink.workspaceIdentity}
            workspaceRemoteSessionId={fileLink.workspaceRemoteSessionId}
          />
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={() => void fileActions.copyAbsolutePath({ path: fileLink.path })}
        >
          <CopyIcon className="size-4" />
          {intl.formatMessage({ id: "fileActions.copyAbsolutePath" })}
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={() =>
            void fileActions.copyRelativePath({
              path: fileLink.path,
              relativePath: fileLink.relativePath ?? fileLink.label,
            })
          }
        >
          <CopyIcon className="size-4" />
          {intl.formatMessage({ id: "fileActions.copyRelativePath" })}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function MessageMarkdownHeading({
  className,
  headingLevel,
  node: _node,
  ...props
}: MarkdownHeadingProps & {
  headingLevel: keyof typeof messageMarkdownHeadingClassNames;
}) {
  const headingClassName = cn(messageMarkdownHeadingClassNames[headingLevel], className);
  const dataStreamdown = `heading-${headingLevel.slice(1)}`;

  if (headingLevel === "h1") {
    return <h1 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
  }

  if (headingLevel === "h2") {
    return <h2 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
  }

  if (headingLevel === "h3") {
    return <h3 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
  }

  if (headingLevel === "h4") {
    return <h4 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
  }

  if (headingLevel === "h5") {
    return <h5 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
  }

  return <h6 className={headingClassName} data-streamdown={dataStreamdown} {...props} />;
}

export const messageResponsePropsAreEqual = (
  prevProps: Readonly<MessageResponseProps>,
  nextProps: Readonly<MessageResponseProps>,
): boolean =>
  prevProps.children === nextProps.children &&
  prevProps.forceCodeWrap === nextProps.forceCodeWrap &&
  nextProps.streaming === prevProps.streaming &&
  nextProps.workspacePath === prevProps.workspacePath &&
  nextProps.workspaceHomePath === prevProps.workspaceHomePath &&
  nextProps.workspaceIdentity === prevProps.workspaceIdentity &&
  nextProps.workspaceRemoteSessionId === prevProps.workspaceRemoteSessionId &&
  nextProps.sessionId === prevProps.sessionId &&
  nextProps.readAttachment === prevProps.readAttachment &&
  nextProps.renderPixCodeFileCitations === prevProps.renderPixCodeFileCitations &&
  nextProps.theme === prevProps.theme &&
  nextProps.codePreviewSettings === prevProps.codePreviewSettings &&
  nextProps.onOpenCodeViewer === prevProps.onOpenCodeViewer &&
  nextProps.onOpenFileLink === prevProps.onOpenFileLink &&
  nextProps.onOpenExternalUrl === prevProps.onOpenExternalUrl;

export const MessageResponse = memo(
  ({
    className,
    streaming = false,
    forceCodeWrap = false,
    onOpenCodeViewer,
    onOpenFileLink,
    onOpenExternalUrl,
    renderPixCodeFileCitations = false,
    workspacePath,
    workspaceHomePath,
    workspaceIdentity,
    workspaceRemoteSessionId,
    sessionId,
    readAttachment,
    theme = "system",
    codePreviewSettings = DEFAULT_CODE_PREVIEW_SETTINGS,
    children,
  }: MessageResponseProps) => {
    const wrapLongLines = forceCodeWrap || codePreviewSettings.wrapLongLines;
    const rawMarkdown = useMemo(() => extractCodeText(children), [children]);
    const renderStreaming = streaming;
    const projectedCitationMarkdown = useMemo(
      () =>
        renderPixCodeFileCitations
          ? projectPixCodeFileCitations(rawMarkdown, { streaming: renderStreaming }).visibleText
          : rawMarkdown,
      [rawMarkdown, renderStreaming, renderPixCodeFileCitations],
    );
    const targetMarkdown = useMemo(
      () =>
        rewriteMarkdownArtifactImageSources(
          normalizeMessageSingleDollarMath(
            normalizeMarkdownCjkBareUrls(
              normalizeConsecutiveMarkdownImageBlocks(projectedCitationMarkdown),
            ),
          ),
        ),
      [projectedCitationMarkdown],
    );
    const streamdownMode = resolveMessageStreamdownMode(renderStreaming);
    // Emerging word by word: The plug-in instance is hung once per message, and the reference must be stable - Streamdown's Block comparator
    // According to the reference ratio of the rehypePlugins array, changing references will invalidate and reparse all blocks.
    const revealStateRef = useRef(createStreamingRevealState());
    const revealPreviousSourceRef = useRef("");
    const revealPlugin = useMemo(() => createStreamingRevealPlugin(revealStateRef.current), []);
    // During render, only progress is determined and read; submission is placed after commit (see commitStreamingReveal for timing).
    // StrictMode double rendering and discarded rendering read at the same progress, and the words will not be animated again.
    // Re-rendering with unchanged text (theme and other prop changes) retains the last determination: the transition of the previous frame at this time
    // Maybe it hasn't been run yet, and if you re-judge it, it will be misjudged as non-incremental because "there is no new addition".
    if (targetMarkdown !== revealPreviousSourceRef.current) {
      revealStateRef.current.incremental =
        renderStreaming &&
        isIncrementalRevealSource(revealPreviousSourceRef.current, targetMarkdown);
    }
    useEffect(() => {
      commitStreamingReveal(revealStateRef.current);
      revealPreviousSourceRef.current = targetMarkdown;
    });
    const messageRehypePluginsWithReveal = useMemo<PluggableList>(
      () => (renderStreaming ? [...messageRehypePlugins, revealPlugin] : messageRehypePlugins),
      [renderStreaming, revealPlugin],
    );
    const messageRemarkPlugins = useMemo<PluggableList>(
      () => [
        // Explicitly passing remarkPlugins will override the Streamdown default plug-in;
        // The citation must be passed in with the default GFM plug-in, otherwise the table will degenerate into ordinary paragraphs.
        ...messageDefaultRemarkPlugins,
        // `\.` in Windows absolute path links will be eaten as punctuation escapes during remark parsing.
        // The original text is no longer visible during the rehype stage. This restoration must take effect unconditionally and cannot be hung under the citation switch.
        windowsFileLinkEscapeRemarkPlugin,
        ...(renderPixCodeFileCitations && workspacePath
          ? [createPixCodeFileCitationRemarkPlugin(workspacePath, workspaceHomePath)]
          : []),
      ],
      [renderPixCodeFileCitations, workspaceHomePath, workspacePath],
    );
    const responseClassName = cn(
      "size-full text-ui-base leading-[1.75] tracking-wide [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
      className,
    );
    const fallbackClassName = cn(responseClassName, "whitespace-pre-wrap break-words");
    const boundaryResetKey = useMemo(
      () =>
        renderStreaming
          ? `streaming:${streamdownMode}`
          : `${streamdownMode}:${renderPixCodeFileCitations ? "citations" : "plain"}:${hashMarkdownCacheKey(targetMarkdown)}`,
      [renderStreaming, renderPixCodeFileCitations, streamdownMode, targetMarkdown],
    );
    const boundaryScope = useMemo<MessageResponseBoundaryScope>(
      () => ({
        markdownLength: targetMarkdown.length,
        mode: streamdownMode,
        renderStreaming,
      }),
      [renderStreaming, streamdownMode, targetMarkdown.length],
    );
    const codeBlockTheme = useMemo(
      () => resolveMessageCodeTheme(theme, codePreviewSettings),
      [codePreviewSettings, theme],
    );
    const shikiTheme = useMemo(
      () =>
        [codePreviewSettings.lightTheme, codePreviewSettings.darkTheme] as [
          BundledTheme,
          BundledTheme,
        ],
      [codePreviewSettings.lightTheme, codePreviewSettings.darkTheme],
    );
    const streamdownRenderKey = useMemo(() => {
      return (
        buildMessageStreamdownRenderKey({
          attachmentReaderEpoch: getAttachmentReaderEpoch(readAttachment),
          codeBlockTheme,
          fontSizePx: codePreviewSettings.fontSizePx,
          renderPixCodeFileCitations,
          sessionId,
          workspacePath,
          workspaceHomePath,
          workspaceIdentity,
          workspaceRemoteSessionId,
          wrapLongLines,
        }) + (forceCodeWrap ? ":wrap-locked" : "")
      );
    }, [
      codeBlockTheme,
      codePreviewSettings.fontSizePx,
      wrapLongLines,
      forceCodeWrap,
      renderPixCodeFileCitations,
      readAttachment,
      sessionId,
      workspaceHomePath,
      workspacePath,
      workspaceIdentity,
      workspaceRemoteSessionId,
    ]);
    const messageComponents = useMemo(
      () => ({
        a: ({
          children,
          className: linkClassName,
          href,
          node: _node,
        }: ComponentProps<"a"> & { node?: unknown }) => {
          const resolvedHref =
            typeof href === "string" ? stripBalancedAssistantPathQuotes(href) : "";
          const fileLink = resolveMarkdownFileLink(workspacePath, resolvedHref, {
            homePath: workspaceHomePath,
          });

          if (fileLink && (onOpenFileLink || onOpenCodeViewer)) {
            const descriptor = resolveFileDisplayDescriptor(fileLink.path);
            const fileName = descriptor.fileName || getPathLeaf(fileLink.path);
            const labelText = extractLinkLabelText(children) || fileName;
            const fileLinkTarget = buildMessageFileLinkTarget({
              href: resolvedHref,
              path: fileLink.path,
              lineRanges: fileLink.lineRanges,
              label: labelText,
              workspacePath,
              workspaceIdentity,
              workspaceRemoteSessionId,
            });
            const fileIconSrc =
              fileLinkTarget.pathKind === "directory"
                ? FOLDER_FILE_ICON_SRC
                : descriptor.fileIconSrc;
            return (
              <MessageFileLink
                className={linkClassName}
                fileIconSrc={fileIconSrc}
                fileLink={fileLinkTarget}
                onOpen={() => {
                  if (onOpenFileLink) {
                    onOpenFileLink(fileLinkTarget);
                    return;
                  }
                  onOpenCodeViewer?.({
                    type: "file",
                    title: getPathLeaf(fileLink.path),
                    path: fileLink.path,
                    ...buildFileLinkLineFocus(fileLink.lineRanges),
                    workspacePath,
                    workspaceIdentity,
                    workspaceRemoteSessionId,
                  });
                }}
              />
            );
          }

          if (isExternalWebHref(resolvedHref) && onOpenExternalUrl) {
            return (
              <MessageExternalLink
                className={linkClassName}
                href={resolvedHref}
                onOpenExternalUrl={onOpenExternalUrl}
              >
                {children}
              </MessageExternalLink>
            );
          }

          return (
            <span
              className={cn(messageLinkClassName, linkClassName)}
              title={resolvedHref || undefined}
            >
              {children}
            </span>
          );
        },
        img: (imageProps: MarkdownImageProps) => (
          <MarkdownImage
            {...imageProps}
            workspacePath={workspacePath}
            workspaceHomePath={workspaceHomePath}
            sessionId={sessionId}
            readAttachment={readAttachment}
          />
        ),
        p: MarkdownImageParagraph,
        h1: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h1" />
        ),
        h2: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h2" />
        ),
        h3: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h3" />
        ),
        h4: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h4" />
        ),
        h5: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h5" />
        ),
        h6: (headingProps: MarkdownHeadingProps) => (
          <MessageMarkdownHeading {...headingProps} headingLevel="h6" />
        ),
        strong: ({
          className: strongClassName,
          node: _node,
          ...strongProps
        }: MarkdownStrongProps) => (
          <strong className={cn("font-medium", strongClassName)} {...strongProps} />
        ),
        code: ({
          children,
          className: codeClassName,
          node: _node,
          ...codeProps
        }: MarkdownCodeProps) => {
          const isBlockCode = "data-block" in codeProps;

          if (!isBlockCode) {
            return (
              <code
                className={cn(
                  "rounded-md bg-markdown-inline-code/50 mx-0.5 px-1.5 py-0.5 font-mono text-ui-sm",
                  codeClassName,
                )}
                {...codeProps}
              >
                {children}
              </code>
            );
          }

          const codeText = trimCodeFenceTrailingNewlines(extractCodeText(children));
          const language = getCodeLanguage(codeClassName);

          return (
            <CodeBlock
              className="my-4 border border-border bg-card"
              code={codeText}
              // Code fences in streaming messages will be repeatedly split/remounted by Streamdown.
              // Highlighting waits for the message to be completed before starting it to avoid overlapping of async highlighter and message flow updates to trigger React #185.
              enableSyntaxHighlighting={!renderStreaming}
              fontSizePx={codePreviewSettings.fontSizePx}
              language={language}
              renderMermaid={!renderStreaming}
              theme={codeBlockTheme}
              appTheme={theme}
              wrapLongLines={wrapLongLines}
            >
              <CodeBlockHeader
                className="pl-3 pr-2 pt-2"
                language={language}
                showWrapButton={!forceCodeWrap}
              />
            </CodeBlock>
          );
        },
        blockquote: MarkdownBlockquote,
        li: MarkdownListItem,
        ol: MarkdownOrderedList,
        table: MarkdownTable,
        tbody: MarkdownTableBody,
        td: MarkdownTableCell,
        th: MarkdownTableHead,
        thead: MarkdownTableHeader,
        tr: MarkdownTableRow,
        ul: MarkdownUnorderedList,
      }),
      [
        codeBlockTheme,
        codePreviewSettings.fontSizePx,
        wrapLongLines,
        forceCodeWrap,
        onOpenFileLink,
        onOpenCodeViewer,
        onOpenExternalUrl,
        readAttachment,
        renderStreaming,
        sessionId,
        theme,
        workspaceHomePath,
        workspacePath,
        workspaceIdentity,
        workspaceRemoteSessionId,
      ],
    );

    return (
      <MessageResponseMarkdownBoundary
        className={fallbackClassName}
        fallbackText={targetMarkdown}
        resetKey={boundaryResetKey}
        scope={boundaryScope}
      >
        <Streamdown
          key={streamdownRenderKey}
          className={responseClassName}
          // Streamdown itself is memo, and the comparison function does not look at components. When switching app light/dark
          // codeBlockTheme only exists in the custom code renderer closure. If the key is not changed, the current task will be mounted.
          // The markdown code block will not re-execute the renderer; the correct theme will be restored only after switching tasks triggers a rebuild.
          // Artifact reader/session also only exists in the img renderer closure. Must be remounted when permission context changes
          // markdown subtree, freeing the old blob URL and ensuring that subsequent reads only use the current session's reader.
          // The streaming mode has been running until the message has ended, which will trigger Remend to perform "unclosed markdown completion" on the text.
          // When encountering code fragments such as `./src/**/*`, remend will misjudge it as unclosed bold and add `**` at the end.
          // Performance optimization has enabled block streaming mode to reuse block cache for long history messages; virtual scrolling/lazy rendering will
          // Frequently reloading historical messages, and encountering some markdown in production will trigger React #185 inside Streamdown.
          // The re-convergence here is: only the real streaming output is parsed by streaming, and the completion state is always static.
          mode={streamdownMode}
          components={messageComponents}
          parseIncompleteMarkdown={streaming}
          // The highlighted-body of Streamdown's built-in code renderer will display the code highlight results and raw fallback
          // setState is repeated, React #185 will be triggered when some historical messages are restored. Markdown parsing capabilities are retained here,
          // But CodeBlock uses the project's own stable CodeBlock renderer instead.
          // Note: Here we continue to turn off the default link behavior of Streamdown, and let the custom a renderer above take over.
          // In this way, both workspace file links and http/https external links can go through our own secure diversion, and other protocols remain unclickable.
          linkSafety={messageLinkSafety}
          plugins={streamdownPlugins}
          controls={STREAMDOWN_CONTROLS}
          // Streamdown's harden plug-in will mark file:// as [blocked] before customizing a renderer.
          // Here, the file URI is first adjusted to the local path href, and the subsequent resolveMarkdownFileLink uses the preview/file tree opening logic in a unified manner.
          rehypePlugins={messageRehypePluginsWithReveal}
          remarkPlugins={messageRemarkPlugins}
          shikiTheme={shikiTheme}
          // Markdown text streaming fade-in will cause the entire historical text to re-flash when re-rendering.
          // The streaming parsing mode is retained here, but the Streamdown built-in animation is turned off (its style sheet has never been introduced, and there is no cap,
          // Cannot adjust speed adaptively). The messageRehypePluginsWithReveal above is responsible for the word-by-word rendering of the text.
          animated={false}
          isAnimating={false}
        >
          {targetMarkdown}
        </Streamdown>
      </MessageResponseMarkdownBoundary>
    );
  },
  messageResponsePropsAreEqual,
);

MessageResponse.displayName = "MessageResponse";

export type MessageToolbarProps = ComponentProps<"div">;

export const MessageToolbar = ({ className, children, ...props }: MessageToolbarProps) => (
  <div className={cn("mt-4 flex w-full items-center justify-between gap-4", className)} {...props}>
    {children}
  </div>
);
