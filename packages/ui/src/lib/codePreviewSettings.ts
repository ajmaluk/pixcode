/**
 * Type and default value of code preview settings.
 *
 * Independent neutral module: if defined in zustand store (@/store/index.ts),
 * Pure display components (ai-elements/ToolCallBlocks) rely on the store in order to obtain types and default values.
 * The store only does re-export, and the display component is changed to props passed in + the default value of this module is guaranteed.
 */
import type { BundledTheme } from "shiki";

export interface CodePreviewSettings {
  lightTheme: BundledTheme;
  darkTheme: BundledTheme;
  showLineNumbers: boolean;
  wrapLongLines: boolean;
  fontSizePx: number;
}

export const DEFAULT_CODE_PREVIEW_SETTINGS: CodePreviewSettings = {
  lightTheme: "github-light",
  darkTheme: "github-dark",
  showLineNumbers: true,
  wrapLongLines: false,
  fontSizePx: 12,
};
