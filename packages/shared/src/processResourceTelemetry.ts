/**
 * Shared contract for full-process CPU/memory monitoring.
 *
 * Here are only the constants and pure verifications of "main and single test must use the same copy": process role enumeration, three event names,
 * Attribute key whitelist, attribute count and privacy check for each event. The real sampling and aggregation are on the desktop main side.
 */

/** First issue of 10 progression characters. */
export const PROCESS_RESOURCE_ROLES = [
  "main",
  "renderer_main",
  "renderer_guest",
  "gpu",
  "chromium_other",
  "host",
  "scheduler",
  "cli_chat",
  "cli_aux",
  "mcp",
] as const;

export type ProcessResourceRole = (typeof PROCESS_RESOURCE_ROLES)[number];

/**
 * The self-collection cycle of pixcode-cli is the rhythm contract between CLI and app:
 * The CLI side is the timer period, and the main side is both "how long to count a CLI sample" and the base of the expiration criterion (2 cycles).
 * Both sides must have the same source, otherwise changing the CLI beat will cause main's `sample_count` to silently deviate from the agreed value.
 */
export const PIXCODE_CLI_RESOURCE_SAMPLE_INTERVAL_MS = 60_000;

/**
 * Process lanes for pixcode-cli.
 *
 * lane is not a CLI protocol field - the CLI process does not know which process manager it was pulled up by, and is controlled by the app-side services layer
 * When parsing the sample, it is marked according to the process manager it belongs to (`chat` is the workspace level Agent, and the other two are control plane lanes).
 */
export const PROCESS_RESOURCE_CLI_LANES = ["chat", "plugin", "mcp-status"] as const;

export type ProcessResourceCliLane = (typeof PROCESS_RESOURCE_CLI_LANES)[number];

/**
 * lane → Role: `chat` belongs to `cli_chat` (one process per workspace), and the other two lanes are merged into `cli_aux`.
 *
 * The default (no lane) is `cli_chat`: the only possible source is a remote server with a backward version that has not yet assigned a lane to the sample.
 * The chat lane that survives for a long time and consumes resources on the remote workspace is the chat lane; relegating it to cli_chat is closer to the truth than discarding the entire sample.
 */
export function resolveCliProcessResourceRole(
  lane: ProcessResourceCliLane | undefined,
): Extract<ProcessResourceRole, "cli_chat" | "cli_aux"> {
  return lane === undefined || lane === "chat" ? "cli_chat" : "cli_aux";
}

/** The location where the process actually runs; the remote CLI/MCP sample comes with remote. */
export type ProcessResourceRuntimeSurface = "local" | "remote";

export const PROCESS_RESOURCE_EVENT_NAMES = {
  processWindow: "perf_process_window",
  systemWindow: "perf_system_window",
  toolExecResource: "perf_tool_exec_resource",
} as const;

export type ProcessResourceEventName =
  (typeof PROCESS_RESOURCE_EVENT_NAMES)[keyof typeof PROCESS_RESOURCE_EVENT_NAMES];

/** ARMS The upper limit of the number of attributes for a single custom event (calculated after combining global attributes and event attributes). */
export const ARMS_CUSTOM_EVENT_PROPERTY_LIMIT = 20;

/** Global properties common to all resource events. */
const PROCESS_RESOURCE_GLOBAL_PROPERTY_KEYS = [
  "platform",
  "app_version",
  "arms_env",
  "device_mid",
] as const;

/**
 * All possible attributes of `perf_process_window` (21).
 * Maximum of 20 single events: Node role and renderer_main 20 (including heap two items, no mcp_id),
 * mcp 19 (with mcp_id, no heap), gpu / renderer_guest / chromium_other 18.
 */
export const PERF_PROCESS_WINDOW_PROPERTY_KEYS = [
  ...PROCESS_RESOURCE_GLOBAL_PROPERTY_KEYS,
  "process_role",
  "runtime_surface",
  "arch",
  "logical_cpu_count",
  "total_memory_gb",
  "mcp_id",
  "background_ratio",
  "uptime_minutes",
  "cpu_percent_p95",
  "cpu_percent_peak",
  "rss_kb_total_mean",
  "rss_kb_total_peak",
  "rss_kb_max_process_peak",
  "heap_used_kb_mean",
  "heap_used_kb_peak",
  "process_count_peak",
  "sample_count",
] as const;

/** All properties of `perf_system_window` (17). */
export const PERF_SYSTEM_WINDOW_PROPERTY_KEYS = [
  ...PROCESS_RESOURCE_GLOBAL_PROPERTY_KEYS,
  "arch",
  "logical_cpu_count",
  "total_memory_gb",
  "background_ratio",
  "app_uptime_minutes",
  "system_cpu_percent_p95",
  "system_free_memory_kb_min",
  "app_cpu_percent_p95",
  "app_rss_kb_total_mean",
  "app_rss_kb_total_peak",
  "process_count_total_peak",
  "sample_count",
  "telemetry_self_ms",
] as const;

/** All attributes of `perf_tool_exec_resource` (12; Windows is missing tree_*, 10 in total). */
export const PERF_TOOL_EXEC_RESOURCE_PROPERTY_KEYS = [
  ...PROCESS_RESOURCE_GLOBAL_PROPERTY_KEYS,
  "runtime_surface",
  "tool_name",
  "exit_kind",
  "tree_rss_kb_peak",
  "tree_cpu_time_ms",
  "sample_count",
  "cli_rss_kb",
  "system_free_memory_kb",
] as const;

const PROPERTY_KEY_WHITELIST: Record<ProcessResourceEventName, readonly string[]> = {
  [PROCESS_RESOURCE_EVENT_NAMES.processWindow]: PERF_PROCESS_WINDOW_PROPERTY_KEYS,
  [PROCESS_RESOURCE_EVENT_NAMES.systemWindow]: PERF_SYSTEM_WINDOW_PROPERTY_KEYS,
  [PROCESS_RESOURCE_EVENT_NAMES.toolExecResource]: PERF_TOOL_EXEC_RESOURCE_PROPERTY_KEYS,
};

/**
 * Privacy red line: The attribute key must not appear in the pid/path/workspace/session/task/command semantics.
 * `device_mid` and `mcp_id` do not match this pattern (neither `mid` nor `p_id` is a `pid` substring).
 */
export const PROCESS_RESOURCE_FORBIDDEN_PROPERTY_KEY_PATTERN =
  /pid|path|workspace|session|task|command/i;

export interface ProcessResourceEventPropertyCheck {
  /** In the whitelist, the number does not exceed the upper limit and does not include privacy keys. */
  ok: boolean;
  /** The number of attributes that will actually be reported (those with undefined values ​​are not included). */
  count: number;
  overLimit: boolean;
  unknownKeys: string[];
  forbiddenKeys: string[];
}

/** Verify whether the attribute set of a resource event complies with the whitelist, the upper limit of the number of attributes, and the privacy red line. */
export function checkProcessResourceEventProperties(
  eventName: ProcessResourceEventName,
  properties: Record<string, string | number | boolean | undefined>,
): ProcessResourceEventPropertyCheck {
  const whitelist = new Set(PROPERTY_KEY_WHITELIST[eventName]);
  const presentKeys = Object.entries(properties)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key);
  const unknownKeys = presentKeys.filter((key) => !whitelist.has(key));
  const forbiddenKeys = presentKeys.filter((key) =>
    PROCESS_RESOURCE_FORBIDDEN_PROPERTY_KEY_PATTERN.test(key),
  );
  const count = presentKeys.length;
  const overLimit = count > ARMS_CUSTOM_EVENT_PROPERTY_LIMIT;

  return {
    ok: unknownKeys.length === 0 && forbiddenKeys.length === 0 && !overLimit,
    count,
    overLimit,
    unknownKeys,
    forbiddenKeys,
  };
}
