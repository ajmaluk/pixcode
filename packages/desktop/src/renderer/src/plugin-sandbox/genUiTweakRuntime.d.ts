import type { GenUiTweakMessage, GenUiTweakResult } from "@pixcode/shared/gen-ui";

/** Type boundaries are verified by Gen UI message schema; function body retains upstream JavaScript. */
export function installGenUiTweakRuntime(
  callTool: (
    name: "__pixcode_visualization_annotations__",
    message: GenUiTweakMessage,
  ) => Promise<GenUiTweakResult>,
): void;
