/**
 * Desensitization of telemetry text and model identity.
 *
 * Exception / api / click events automatically collected by ARMS, as well as fields with free text in custom events, may contain
 * Local path, email, full URL, and credentials. Pure function implementation is provided here for desktop main's `beforeReport` and
 * The renderer side buried points are shared to avoid writing a pattern for each buried point.
 *
 * The pattern is consistent with the CLI's `apps/pixcode-cli/packages/telemetry/src/error-sanitizer.ts`; the two are located in different
 * workspace and do not allow mutual dependence. When expanding either side, the other side must be synchronized.
 */

import { decodeCustomModelValue } from "./custom-model-value.js";
import { migrateLegacyModelProviderId } from "./legacy-model-provider-identity.js";
import { isBuiltinModelProviderId } from "./model-provider-types.js";
import { OFFICIAL_GLM_MODEL_IDS } from "./official-glm-model-id.js";

/** The default upper limit of a single field; ARMS if a single field is too long, it will be truncated or rejected. Active truncation ensures that the key header must be included. */
export const TELEMETRY_TEXT_MAX_LENGTH = 2_048;

/** Upper limit of input before desensitization: Errors may carry the entire response body, which must be truncated first and then cleaned regularly to avoid unbounded CPU costs. */
const TELEMETRY_TEXT_SCAN_LIMIT = 4_096;

/** The routing segment retains the maximum length of the original text; longer segments will be regarded as untrusted content. */
const TELEMETRY_ROUTE_SEGMENT_MAX_LENGTH = 128;

export interface RedactTelemetryTextOptions {
  /** Output upper limit, default {@link TELEMETRY_TEXT_MAX_LENGTH}. */
  maxLength?: number;
}

/**
 * Clean free text into a reportable form: URL query, path/email/credential are normalized into placeholders, and bounded truncated.
 *
 * Only affects the reported copy; error display, local logs, crash archives and classification logic must continue to use the original values.
 */
export function redactTelemetryText(
  value: string | undefined | null,
  options: RedactTelemetryTextOptions = {},
): string {
  if (typeof value !== "string" || !value) {
    return "";
  }

  const maxLength = options.maxLength ?? TELEMETRY_TEXT_MAX_LENGTH;
  const redacted = value
    .slice(0, TELEMETRY_TEXT_SCAN_LIMIT)
    .replace(/\bhttps?:\/\/[^\s"'<>]+/giu, (match) => redactTelemetryUrl(match))
    .replace(
      /(\bauthorization\b["']?\s*[:=])\s*(?:(?:Bearer|Basic)\s+)?[^\s,"'};]+/giu,
      "$1 {redacted}",
    )
    .replace(
      /([?&](?:api[_-]?key|token|access[_-]?token|authorization|password|passwd|secret|cookie|session)=)[^&\s]+/giu,
      "$1{redacted}",
    )
    .replace(
      /(["']?(?:api[_-]?key|token|access[_-]?token|password|passwd|secret|client[_-]?secret|cookie|set-cookie|session)["']?\s*[:=]\s*["']?)(?!\{redacted\})[^\s,"'};]+/giu,
      "$1{redacted}",
    )
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/giu, "$1 {redacted}")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{12,}\b/giu, "{secret}")
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/gu, "{secret}")
    .replace(/\bAKIA[A-Z0-9]{16}\b/gu, "{secret}")
    .replace(/\bAIza[0-9A-Za-z_-]{30,}\b/gu, "{secret}")
    .replace(/\b[^/@\s]+@[^/@\s]+\.[^/@\s]+\b/gu, "{email}")
    // Reason for repair: The absolute path in the crash/exception message will bring the local user name and workspace directory name, which must be normalized before leaving the local machine.
    .replace(/\/(?:private\/)?(?:var\/folders|tmp)\/[^\s:;,)\]}]+/gu, "{path}")
    .replace(
      /\/(?:Users|home|root|workspace|workspaces|Volumes)\/[^/\s]+(?:\/[^\s:;,)\]}]+)*/gu,
      "{path}",
    )
    .replace(/\b[A-Za-z]:\\[^\\\s]+(?:\\[^\s:;,)\]}]+)*/gu, "{path}")
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

  return redacted.slice(0, maxLength);
}

/**
 * Clean the URL into `protocol//host` and add normalized routing; discard query and fragment.
 *
 * `file://`, local absolute paths are normalized to `local_file`, `blob:` / `data:` only retain protocol tags,
 * Returns `unknown` when it cannot be parsed and does not fall back to the original value.
 */
export function redactTelemetryUrl(value: string | undefined | null): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    return "unknown";
  }
  if (/^blob:/iu.test(raw)) {
    return "blob";
  }
  if (/^data:/iu.test(raw)) {
    return "data";
  }
  // Root cause of the bug: Enumerating common root directories will miss legal POSIX absolute paths such as /opt, /root, /mnt, etc.
  if (/^file:/iu.test(raw) || /^[a-zA-Z]:[\\/]/u.test(raw) || raw.startsWith("/")) {
    return "local_file";
  }

  try {
    // Bug root cause: Unconditional complement of `https://` will cause ordinary text such as `!!!` to be parsed into host by the URL and then echoed as it is.
    // Only input that has a scheme or appears to be host[:port][/path] will be parsed.
    const candidate = raw.includes("://")
      ? raw
      : /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?(?:[/?#]|$)/iu.test(raw)
        ? `https://${raw}`
        : "";
    if (!candidate) {
      return "unknown";
    }
    const parsed = new URL(candidate);
    if (parsed.protocol === "file:" || !parsed.host) {
      return "local_file";
    }
    const route = parsed.pathname
      .split("/")
      .map((segment) => redactTelemetryRouteSegment(segment))
      .join("/");
    return `${parsed.protocol}//${parsed.host}${route}`;
  } catch {
    return "unknown";
  }
}

function redactTelemetryRouteSegment(segment: string): string {
  if (!segment) {
    return segment;
  }
  if (
    // Emails, long numeric IDs, hashes, and UUIDs are all high-radix identities and cannot be left as is in routing.
    /@/u.test(segment) ||
    /^\d{7,}$/u.test(segment) ||
    /^[0-9a-f]{16,}$/iu.test(segment) ||
    /^[0-9a-f]{8}-[0-9a-f-]{27,}$/iu.test(segment)
  ) {
    return "{segment}";
  }
  return segment.slice(0, TELEMETRY_ROUTE_SEGMENT_MAX_LENGTH);
}

/** Historical built-in models outside the official GLM list; still stable IDs issued by PixCode themselves, not user-named. */
const TELEMETRY_LEGACY_BUILTIN_MODEL_IDS: readonly string[] = ["charglm-4", "codegeex-4", "emohaa"];

/**
 * telemetry model whitelist: Only the built-in stable model IDs here are allowed to enter telemetry as-is.
 *
 * The whitelist is independent of the runtime catalog returned by the account, but uses the manually maintained official GLM list as the source:
 * Reason for repair: GLM-5.3 / GLM-5.3-Flash / GLM-5V-Turbo was omitted from a previously handwritten list, causing the flagship model to be
 * Plan_* / perf_ui_* is written as `custom` as a whole. After being derived from the official list, the two places will no longer drift separately.
 */
export const TELEMETRY_SAFE_BUILTIN_MODEL_IDS: ReadonlySet<string> = new Set([
  ...OFFICIAL_GLM_MODEL_IDS.map((id) => id.toLowerCase()),
  ...TELEMETRY_LEGACY_BUILTIN_MODEL_IDS,
]);

export type TelemetryProviderScope = "builtin" | "custom" | "unknown";

export interface TelemetryProviderIdentity {
  providerId: string;
  providerScope: TelemetryProviderScope;
}

/**
 * Legacy reporting identities (legacy builtin provider IDs, etc.) are PixCode's own fixed IDs.
 *
 * Reason for repair: V4 supervisor will use legacyTelemetryProviderId when projecting /report detail
 * `account:*` is mapped to these old identities, and plan_ttft / perf_ui_* reuses the same detail. Only recognizes `account:*`
 * Will cause all built-in users to be treated as custom providers and classified as `custom`. Reuse shared one-way migration table determination,
 * Unknown `builtin:` prefixes are still handled as customization and cannot be mixed in with prefixes.
 */
function isLegacyBuiltinTelemetryProviderId(providerId: string): boolean {
  const migrated = migrateLegacyModelProviderId(providerId);
  return migrated !== undefined && migrated !== providerId;
}

/** Built-in providers retain stable IDs; custom providers are named by users, and reporting them as they are will leak private names and create high cardinality. */
export function resolveTelemetryProviderScope(
  providerId: string | undefined | null,
): TelemetryProviderIdentity {
  const normalized = providerId?.trim();
  if (!normalized) {
    return { providerId: "", providerScope: "unknown" };
  }
  if (isBuiltinModelProviderId(normalized) || isLegacyBuiltinTelemetryProviderId(normalized)) {
    return { providerId: normalized, providerScope: "builtin" };
  }
  return { providerId: "custom", providerScope: "custom" };
}

/**
 * Strip the bare model ID from a `custom:<providerId>:<modelName>` encoded value or a `<providerId>/<modelId>` composite value.
 * The naked ID is only used for whitelisting, and no matter what the provider part is, it will not enter the telemetry as it is.
 */
function extractBareModelId(value: string): string {
  const decoded = decodeCustomModelValue(value);
  if (decoded) {
    return decoded.modelName ?? "";
  }
  const separator = value.indexOf("/");
  return separator > 0 ? value.slice(separator + 1) : value;
}

/**
 * Only keep built-in model IDs in the whitelist.
 *
 * Models of custom providers and models that are not whitelisted under built-in providers should be written as `custom`;
 * If the provider scope is unknown or the model is missing, write an empty string, which is consistent with the existing empty scope.
 */
export function resolveTelemetryModelId(
  providerScope: TelemetryProviderScope,
  modelId: string | undefined | null,
): string {
  const normalized = modelId?.trim();
  if (!normalized || providerScope === "unknown") {
    return "";
  }
  if (providerScope === "custom") {
    return "custom";
  }
  // Reason for repair: detail.model_name projected by supervisor is a `<providerId>/<modelId>` composite value or
  // `custom:` encoded value, direct whitelist search will inevitably fail; first peel off the bare model ID and then judge.
  const bareModelId = extractBareModelId(normalized).toLowerCase();
  return TELEMETRY_SAFE_BUILTIN_MODEL_IDS.has(bareModelId) ? bareModelId : "custom";
}

/**
 * Normalize the scenario of "only getting one model value and no independent provider field".
 *
 * Supports three forms: `custom:<providerId>[:<modelName>]` encoded value, `<providerId>/<modelId>` composite value and
 * Naked model ID. Naked IDs are directly judged according to the whitelist, and if they are not hit, they will be downgraded to `custom` - this is exactly the reason why "new built-in models are not included".
 * It must be downgraded by default when whitelisting, so the caller does not need to pass an additional provider.
 */
export function sanitizeTelemetryModelValue(value: string | undefined | null): string {
  const normalized = value?.trim();
  if (!normalized) {
    return "";
  }

  // The `custom:` prefix itself indicates a non-built-in provider, which can be determined without decoding the user name.
  const decoded = decodeCustomModelValue(normalized);
  if (decoded) {
    return resolveTelemetryModelId(
      resolveTelemetryProviderScope(decoded.providerId).providerScope,
      decoded.modelName,
    );
  }

  const separator = normalized.indexOf("/");
  if (separator > 0) {
    const { providerScope } = resolveTelemetryProviderScope(normalized.slice(0, separator));
    return resolveTelemetryModelId(providerScope, normalized.slice(separator + 1));
  }

  return resolveTelemetryModelId("builtin", normalized);
}
