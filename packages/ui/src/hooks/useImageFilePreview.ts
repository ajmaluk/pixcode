import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOptionalServices } from "@/hooks/useServices.js";
import { isImagePreviewPath } from "@/lib/codeViewer.js";
import { parseMarkdownFileLinkTarget, resolveMarkdownFileLink } from "@/lib/markdownFileLink.js";
import { isAbsoluteFilePath } from "@/lib/path.js";
import { logger } from "@/logger.js";

export interface ImageFilePreviewContext {
  workspacePath: string;
  workspaceHomePath?: string;
  workspaceIdentity?: string;
  workspaceRemoteSessionId?: string;
}

type PreviewState = { key: string; loading: boolean; error: boolean; src?: string };

/** Read the original target from the host of the current workspace, never guess the path based on the displayed file name or call the local file API. */
export function useImageFilePreview(href: string, context?: ImageFilePreviewContext) {
  const services = useOptionalServices();
  const path = useMemo(() => {
    if (!context) return undefined;
    // Explicit hrefs without directory segments are also workspace-relative targets; only the ./ of the target is complemented, and the display label is never used instead.
    const targetHref = !/[\\/:#]/.test(href) ? `./${href}` : href;
    // The original mention did not go through rehype: /data/a.png is an absolute path and cannot be applied.
    // The Markdown renderer treats /a.png as a heuristic for relative links to the workspace root, otherwise it will read the wrong file.
    const parsed = parseMarkdownFileLinkTarget(href);
    const target = isAbsoluteFilePath(parsed.path)
      ? parsed
      : resolveMarkdownFileLink(context.workspacePath, targetHref, {
          homePath: context.workspaceHomePath,
        });
    return target && isImagePreviewPath(target.path) ? target.path : undefined;
  }, [href, context?.workspacePath, context?.workspaceHomePath]);
  const workspaceKey = context?.workspaceIdentity?.trim() || context?.workspacePath || "";
  const key = JSON.stringify([workspaceKey, context?.workspaceRemoteSessionId ?? "", path]);
  const sequence = useRef(0);
  const pending = useRef(false);
  const [state, setState] = useState<PreviewState | null>(null);
  useEffect(() => {
    sequence.current += 1;
    pending.current = false;
    setState(null);
    return () => {
      sequence.current += 1;
      pending.current = false;
    };
  }, [key, services]);
  const open = useCallback(async () => {
    if (!path || !services || pending.current) return;
    const request = ++sequence.current;
    pending.current = true;
    setState({ key, loading: true, error: false });
    try {
      // ServiceProvider has been bound to Host by local/remote workspace; the same path does not represent the same workspace.
      const result = await services.fileService.readMediaPreview({ path });
      if (request !== sequence.current) return;
      if (!result.mediaType.startsWith("image/")) throw new Error("Not an image preview");
      setState({
        key,
        loading: false,
        error: false,
        src: `data:${result.mediaType};base64,${result.dataBase64}`,
      });
    } catch (error) {
      if (request !== sequence.current) return;
      logger.warn("[ImageFileMention] Image file reference preview failed", {
        path,
        workspaceKey,
        error: error instanceof Error ? error.message : String(error),
      });
      setState({ key, loading: false, error: true });
    } finally {
      if (request === sequence.current) pending.current = false;
    }
  }, [key, path, services, workspaceKey]);
  const close = useCallback(() => {
    sequence.current += 1;
    pending.current = false;
    setState(null);
  }, []);
  return {
    available: Boolean(path && services),
    state: state?.key === key ? state : null,
    open,
    close,
  };
}
