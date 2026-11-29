import type { HighlighterTypes } from "@pierre/diffs";
import type { WorkerInitializationRenderOptions } from "@pierre/diffs/react";
import type { BundledTheme } from "shiki";

/**
 * @pierre/diffs uses shiki's JavaScript regular engine (shiki-js) by default. This engine converts TextMate
 * The grammar is translated into a giant RegExp one by one and stored permanently in the engine-level cache. V8 will compile the executed regular code into native code and put it into
 * code space; double-byte text (Chinese comments, etc.) will be compiled again. The main window and 4 diff workers share the same
 * The 256MB code range will be filled up by these regular expressions after running for a long time, triggering the V8 OOM of the renderer.
 * (CALL_AND_RETRY_LAST, old-space still has a lot of free space, code cage "ran out of reservation").
 * The regular expressions of the oniguruma WASM engine live in the wasm linear memory, do not occupy the V8 code area, and are the reference implementation of TextMate syntax.
 */
export const DIFFS_PREFERRED_HIGHLIGHTER: HighlighterTypes = "shiki-wasm";

export interface DiffsHighlighterThemeSettings {
  lightTheme: BundledTheme;
  darkTheme: BundledTheme;
}

/** diff worker pool initialization parameters; main thread rendering and worker must use the same engine selection. */
export function createDiffsWorkerHighlighterOptions(
  settings: DiffsHighlighterThemeSettings,
): WorkerInitializationRenderOptions {
  return {
    theme: {
      light: settings.lightTheme,
      dark: settings.darkTheme,
    },
    // The word-by-word difference calculation of different patches will additionally occupy the main thread; the library default threshold will be used first.
    // Subsequent tightening can be done individually based on the slow log to avoid the regression of "sudden disappearance of highlighted information" caused by one change.
    lineDiffType: "word-alt",
    maxLineDiffLength: 1_000,
    tokenizeMaxLineLength: 1_000,
    useTokenTransformer: false,
    preferredHighlighter: DIFFS_PREFERRED_HIGHLIGHTER,
  };
}
