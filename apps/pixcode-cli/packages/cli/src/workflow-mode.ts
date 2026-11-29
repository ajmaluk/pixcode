// The standalone CLI's dynamic workflow mode (docs/dynamic-workflow/launch.md "The standalone CLI: `--workflow-mode`").
// TUI and headless do not have a grayscale mode delivered by the Host, which is determined by process parameters; it is disabled by default, that is, the workflow needs to be explicitly enabled in the independent CLI.
// Mode is only folded into two explicit fields of core here. Bootstrap / core follows the same set of effects of the protocol server.
import {
  DYNAMIC_WORKFLOW_MODES,
  normalizeDynamicWorkflowMode,
  type DynamicWorkflowMode,
} from "@pixcode/shared";

export const DEFAULT_CLI_WORKFLOW_MODE: DynamicWorkflowMode = "disabled";

export const WORKFLOW_MODE_SCOPE_ERROR =
  "--workflow-mode can only be used with --prompt, --target, or tui.";

export const WORKFLOW_DISABLED_NOTICE =
  "Dynamic workflows are disabled in this session. Restart with --workflow-mode onDemand or --workflow-mode alwaysOn to use them.";

export type CliWorkflowRuntimeConfig = {
  dynamicWorkflowEnabled: boolean;
  dynamicWorkflowToolsOnDemand: boolean;
};

/** An error is thrown for illegal values, which are formatted by the entry layer; the default value is not filled in here, and the entry layer distinguishes "untransmitted" based on this and does scope checking. */
export function normalizeWorkflowModeOption(
  value: string | undefined,
): DynamicWorkflowMode | undefined {
  if (value === undefined) return undefined;
  const mode = normalizeDynamicWorkflowMode(value);
  if (mode !== undefined) return mode;
  throw new Error(
    `Unsupported --workflow-mode value: ${value}. Supported modes: ${DYNAMIC_WORKFLOW_MODES.join(", ")}.`,
  );
}

/**
 * Both fields are written explicitly: core treats absence as on (subagents and in-process embeddings rely on this polarity),
 * Standalone CLI If left blank, the default disabled will be bypassed.
 */
export function resolveWorkflowModeRuntimeConfig(
  mode: DynamicWorkflowMode,
): CliWorkflowRuntimeConfig {
  return {
    dynamicWorkflowEnabled: mode !== "disabled",
    dynamicWorkflowToolsOnDemand: mode === "onDemand",
  };
}

export function isWorkflowModeEnabled(mode: DynamicWorkflowMode | undefined): boolean {
  // Absent = the caller is not connected to the mode (single test, embedded side) and does not set a gate on the command surface; the CLI entry will always pass in the parsed value.
  return mode !== "disabled";
}
