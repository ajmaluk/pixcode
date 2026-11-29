import { useCallback, useEffect, useRef } from "react";
import type { IFileService } from "@pixcode/services";
import {
  locateSourceCssVariable,
  locateSourceElement,
  rewriteSourceCssVariable,
  rewriteSourceElement,
  type DesignRuntimeCommand,
  type DesignSelectedElement,
} from "@pixcode/design-runtime";
import { fileUrlToLocalPath, liveReloadPathKey } from "@/browser-use/useBrowserFileLiveReload.js";
import { toast } from "@/components/ui/toast.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";

// Property panel writing back to source file and undo (docs/browser-use/2026-11-03-browser-design-mode-spec.md Section 5).
// The source file is the only fact: every time you write, you first read the current content, modify it, and write it back with "still the same copy you read"; undoing also requires that the file is still the result of that write.
// The page does not refresh: After writing, put the style/text/variable values ​​changed from the source code directly onto the page, and the page will be consistent with the source code.
// When the writing fails, the page will be withdrawn based on the source code actually read by the task; if the page is changed (navigation, refreshing to another address) during the task queuing, it will be invalidated and the new page will not be touched again.

/** The impact of one writeback on the page: Press it when undoing/redoing to restore the page to the way it was before/after writing. */
interface ElementChange {
  selector: string;
  styleBefore: string | null;
  styleAfter: string | null;
  textBefore?: string;
  textAfter?: string;
}

interface VariableChange {
  name: string;
  before: string;
  after: string;
}

interface WriteEntry {
  path: string;
  before: string;
  after: string;
  elements: ElementChange[];
  variables: VariableChange[];
}

type WritePlan = Omit<WriteEntry, "path" | "before">;

/** written: written into the source file; failed: not written (prompted, the page has been withdrawn); stale: the page was changed during the queue, and nothing is moved anymore */
export type DesignWriteResult = "written" | "failed" | "stale";

/** The situation of the selected element in the current source code: readable is false, which means the source file cannot be read (not UTF-8, too large, read and write errors) */
export interface DesignSourceCheck {
  readable: boolean;
  elements: Array<{ located: boolean; textWritable: boolean }>;
}

export interface DesignElementEdit {
  selection: DesignSelectedElement;
  /** CSS property name → value (null delete) */
  styles?: Record<string, string | null>;
  text?: string;
}

/** Regard it as "written by myself" and write back the contents of the last few times */
const OWN_WRITE_HISTORY = 4;

/** Only native HTML files can be written back (pixcode-html:// preview address is replaced by fileUrlToLocalPath to the source file); other pages are null */
export function designSourcePath(pageUrl: string): string | null {
  const path = fileUrlToLocalPath(pageUrl);
  return path && /\.html?$/iu.test(path) ? path : null;
}

export function useBrowserDesignSourceWriter({
  fileService,
  pageKey,
  pageUrl,
  run,
  setVariablePreview,
}: {
  fileService: IFileService | undefined;
  /** Undo stack and queued tasks when changing pages. */
  pageKey: string;
  pageUrl: string;
  run: (command: DesignRuntimeCommand) => Promise<unknown>;
  /** The preview value of CSS variables on the page is managed by useBrowserDesignMode; it is told here when writing /undo/undo */
  setVariablePreview: (name: string, value: string | null) => void;
}) {
  const { intl } = usePixCodeIntl();
  const path = designSourcePath(pageUrl);
  const undoRef = useRef<WriteEntry[]>([]);
  const redoRef = useRef<WriteEntry[]>([]);
  // Write serial: If you haven’t finished writing last time and read it, the old content will be modified, and the verification will inevitably fail.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  // Bugfix (!3450 Q-design-write-page-generation): Tasks that were previously queued/executed will still update the undo stack after changing the page.
  // Send commands to the current runtime (which is a new page). Now when a task is added to the queue, the page generation is recorded, and each await will be invalidated if it does not match.
  const generationRef = useRef(0);
  /**
   * The last written content of this tab: Automatic refresh will not refresh if the file content is the same as it (the page is already like this).
   * Bugfix (!3450 Q-design-own-writes-scope): It used to be a global table based on the path, which never expires. It can be written by other tabs or restored to the same content externally later.
   * It will be regarded as "written by myself" and not refreshed. Now it only belongs to this tab. If you read other content (external modification) or change the page, it will become invalid.
   */
  // File events will arrive late when writing back continuously: when the first write event comes, the file may already contain the contents of the second time. Before writing, write down what you want to write.
  // Also note that if the event has not been received in the last few times, any one of them will be counted as written by yourself. Otherwise, the two consecutive written backs will be regarded as external changes and the whole page will be refreshed;
  // After matching, it and the earlier ones are consumed.
  const ownWriteRef = useRef<{ key: string; contents: string[] } | null>(null);

  useEffect(() => {
    generationRef.current += 1;
    undoRef.current = [];
    redoRef.current = [];
    ownWriteRef.current = null;
  }, [pageKey]);

  const warn = useCallback(
    (id: string) =>
      toast(intl.formatMessage({ id }), {
        variant: "warning",
        position: "bottom-center",
        dedupeKey: `browser-design-${id}`,
      }),
    [intl],
  );

  /** Serial execution; task gets alive(), and it becomes false after the page is changed. */
  const enqueue = useCallback(<T>(task: (alive: () => boolean) => Promise<T>): Promise<T> => {
    const generation = generationRef.current;
    const next = queueRef.current.then(() => task(() => generationRef.current === generation));
    queueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const read = useCallback(async (): Promise<string | null> => {
    if (!path || !fileService) return null;
    try {
      return (await fileService.readDesignSourceFile({ path })).content;
    } catch (error) {
      logger.warn("[BrowserDesign] Failed to read source file", {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }, [fileService, path]);

  /** changed: the file is no longer the one read; error: read and write errors (permissions, disk, etc.), the two prompts are different */
  const write = useCallback(
    async (expected: string, content: string): Promise<"written" | "changed" | "error"> => {
      if (!path || !fileService) return "error";
      const key = liveReloadPathKey(path);
      const previous = ownWriteRef.current?.key === key ? ownWriteRef.current.contents : [];
      const own = { key, contents: [...previous.slice(-(OWN_WRITE_HISTORY - 1)), content] };
      ownWriteRef.current = own;
      // Not written in: Remove the content that was written down in advance this time
      const forget = () => {
        if (ownWriteRef.current === own) ownWriteRef.current = { key, contents: previous };
      };
      try {
        const { written } = await fileService.writeDesignSourceFile({
          path,
          expectedContent: expected,
          content,
        });
        if (!written) forget();
        return written ? "written" : "changed";
      } catch (error) {
        forget();
        logger.warn("[BrowserDesign] Failed to write source file", {
          error: error instanceof Error ? error.message : String(error),
        });
        return "error";
      }
    },
    [fileService, path],
  );

  /** Automatic refresh question: Is this change in the main HTML written by this tab itself? */
  const isOwnWrite = useCallback(
    async (changedPath: string): Promise<boolean> => {
      const own = ownWriteRef.current;
      if (!own || own.key !== liveReloadPathKey(changedPath) || !fileService) return false;
      try {
        const { content } = await fileService.readDesignSourceFile({ path: changedPath });
        if (own.contents.includes(content)) {
          // For the i-th time, consume it and the earlier ones, leaving only those that have not yet received events:
          // The confirmed version is no longer self-written, and will be refreshed as usual when externally changing it back (!3450 CR-01). Duplicate notifications written at the same time are automatically refreshed and deduplicated based on file fingerprints.
          const current = ownWriteRef.current;
          const index = current?.key === own.key ? current.contents.indexOf(content) : -1;
          if (current && index >= 0) {
            ownWriteRef.current = { key: current.key, contents: current.contents.slice(index + 1) };
          }
          return true;
        }
      } catch {
        // If it cannot be read, it will be processed according to other people's changes: Refresh
      }
      // The content has changed: If you change it back to this content later, it was also changed by someone else and you will no longer recognize it.
      if (ownWriteRef.current === own) ownWriteRef.current = null;
      return false;
    },
    [fileService],
  );

  /** Can these selected elements be written back (can be found by path in the source code), and can the words be changed (the source code only contains text) */
  const checkWritable = useCallback(
    async (selections: readonly DesignSelectedElement[]): Promise<DesignSourceCheck> => {
      const source = await read();
      return {
        readable: source !== null,
        elements: selections.map((selection) => {
          const location = source === null ? null : locateSourceElement(source, selection.source);
          return { located: location !== null, textWritable: location?.text != null };
        }),
      };
    },
    [read],
  );

  const applyToPage = useCallback(
    (entry: Pick<WriteEntry, "elements" | "variables">, direction: "before" | "after") => {
      for (const change of entry.elements) {
        const style = direction === "before" ? change.styleBefore : change.styleAfter;
        void run({ type: "set-element-style", selector: change.selector, style });
        const text = direction === "before" ? change.textBefore : change.textAfter;
        if (text !== undefined)
          void run({ type: "set-element-text", selector: change.selector, text });
      }
      for (const change of entry.variables) {
        setVariablePreview(change.name, direction === "before" ? change.before : change.after);
      }
    },
    [run, setVariablePreview],
  );

  /**
   * plan calculates the changes on the source code read in this task; revert withdraws the page to the source code read this time when no writing is done.
   * (It is null when the source code cannot be read, and revert decides where to return).
   */
  const commit = useCallback(
    (plan: (source: string) => WritePlan | null, revert: (source: string | null) => void) =>
      enqueue(async (alive): Promise<DesignWriteResult> => {
        if (!path) return "failed";
        const before = await read();
        if (!alive()) return "stale";
        const fail = (messageId: string): DesignWriteResult => {
          warn(messageId);
          revert(before);
          return "failed";
        };
        if (before === null) return fail("browser.design.source.writeFailed");
        const result = plan(before);
        if (!result) return fail("browser.design.source.notFound");
        if (result.after === before) return "written";
        const outcome = await write(before, result.after);
        // The file may have been written, but the page has changed: the new page will be loaded according to the source code, and it will not be touched again.
        if (!alive()) return "stale";
        if (outcome !== "written") {
          return fail(
            outcome === "changed"
              ? "browser.design.source.changed"
              : "browser.design.source.writeFailed",
          );
        }
        const entry = { path, before, ...result };
        undoRef.current.push(entry);
        redoRef.current = [];
        applyToPage(entry, "after");
        return "written";
      }),
    [applyToPage, enqueue, path, read, warn, write],
  );

  /** Modify elements: Each element is repositioned on the last modified source code (the previous changes will move the subsequent offset) */
  const commitElements = useCallback(
    (edits: readonly DesignElementEdit[]) =>
      commit(
        (source) => {
          let after = source;
          const elements: ElementChange[] = [];
          for (const edit of edits) {
            const location = locateSourceElement(after, edit.selection.source);
            if (!location) return null;
            const next = rewriteSourceElement(after, location, {
              ...(edit.styles ? { styles: edit.styles } : {}),
              ...(edit.text !== undefined ? { text: edit.text } : {}),
            });
            if (next === null) return null;
            const written = locateSourceElement(next, edit.selection.source);
            elements.push({
              selector: edit.selection.element.selector ?? "",
              styleBefore: location.style?.value ?? null,
              styleAfter: written?.style?.value ?? null,
              // The text before writing is taken from the source code read this time (!3450 Q-design-rollback-baseline), without the snapshot when selected.
              ...(edit.text !== undefined
                ? { textBefore: location.text?.value ?? "", textAfter: edit.text }
                : {}),
            });
            after = next;
          }
          return { after, elements, variables: [] };
        },
        (source) => {
          // Bugfix (!3450 Q-design-rollback-baseline): Retract according to the source code read in this task, rather than the selected snapshot when submitting:
          // When submitting continuously, the previous result has been written, but the snapshot is still earlier. Pressing the snapshot to undo will also erase the previous result.
          // Only when the source code cannot be read will it fall back to the selected snapshot.
          for (const edit of edits) {
            const selector = edit.selection.element.selector ?? "";
            const location =
              source === null ? null : locateSourceElement(source, edit.selection.source);
            const style = location
              ? (location.style?.value ?? null)
              : edit.selection.styleAttribute;
            void run({ type: "set-element-style", selector, style });
            const text = location?.text?.value ?? edit.selection.editable.text;
            if (edit.text !== undefined && text !== null) {
              void run({ type: "set-element-text", selector, text });
            }
          }
        },
      ),
    [commit, run],
  );

  const commitVariable = useCallback(
    (name: string, value: string) =>
      commit(
        (source) => {
          const range = locateSourceCssVariable(source, name);
          const after = range ? rewriteSourceCssVariable(source, name, value) : null;
          if (!range || after === null) return null;
          const before = source.slice(range.start, range.end);
          return { after, elements: [], variables: [{ name, before, after: value }] };
        },
        (source) => {
          // Undo the preview according to the value in the source code read this time; if it cannot be read, remove the preview and return to the value in the page style sheet
          const range = source === null ? null : locateSourceCssVariable(source, name);
          setVariablePreview(
            name,
            source !== null && range ? source.slice(range.start, range.end) : null,
          );
        },
      ),
    [commit, setVariablePreview],
  );

  const step = useCallback(
    (redo: boolean) =>
      enqueue(async (alive): Promise<DesignWriteResult> => {
        const from = redo ? redoRef.current : undoRef.current;
        const entry = from[from.length - 1];
        if (!entry) return "failed";
        const current = await read();
        if (!alive()) return "stale";
        const expected = redo ? entry.before : entry.after;
        const outcome =
          current === expected
            ? await write(expected, redo ? entry.after : entry.before)
            : "changed";
        if (!alive()) return "stale";
        // The file has been modified by the Agent or others after this: Restoration will erase those changes together, so if it is not restored, the undo stack will also be invalid.
        if (outcome !== "written") {
          undoRef.current = [];
          redoRef.current = [];
          warn("browser.design.source.undoUnavailable");
          return "failed";
        }
        from.pop();
        (redo ? undoRef : redoRef).current.push(entry);
        applyToPage(entry, redo ? "after" : "before");
        return "written";
      }),
    [applyToPage, enqueue, read, warn, write],
  );

  return {
    /** The page is a native HTML file and can be written back */
    canWrite: path !== null && fileService !== undefined,
    fileName: path?.split(/[\\/]/u).pop() ?? null,
    checkWritable,
    commitElements,
    commitVariable,
    isOwnWrite,
    undo: useCallback(() => step(false), [step]),
    redo: useCallback(() => step(true), [step]),
  };
}
